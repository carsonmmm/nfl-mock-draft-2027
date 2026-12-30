import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { drafted, isMine, makePick, nextMine, onClock, pickSeconds, slides, undoMyPick } from '../engine/draft.js';
import { advance, choose } from '../engine/ai.js';
import { findOffers, incomingOffers, step, trade } from '../engine/trades.js';
import { teamsNow } from '../engine/roster.js';
import { TradeDialog } from './TradeDialog.jsx';
import { assetText, TradeLog } from './TradeLog.jsx';
import { compareBy, POSITIONS } from '../engine/board.js';
import { search } from '../engine/names.js';
import { gradePick } from '../engine/grades.js';
import { blocked, complete } from '../engine/fantasy.js';
import { gradeFantasyPick } from '../engine/fantasy-grades.js';
import { PlayerProfile } from './PlayerProfile.jsx';
import { RosterPanel } from './RosterPanel.jsx';
import { newId, SPEEDS } from './DraftSetup.jsx';
import { CompareDialog } from './CompareDialog.jsx';
import { DraftBoard } from './DraftBoard.jsx';
import { ProspectProfile } from './ProspectProfile.jsx';
import { RankList } from './RankList.jsx';
import { TeamPanel } from './TeamPanel.jsx';
import { Segmented, TeamMark } from './parts.jsx';
import { useRows } from './useRows.js';
import { feet, ordinal, plural, roundText } from './format.js';

const DELAY = { slow: 4000, normal: 1500, fast: 350 };
const ROW = 44;
const COLUMNS = [
  ['rank', 'Rank', 'd-rank', 1], ['mine', 'Mine', 'd-mine', 1], ['name', 'Prospect', 'd-name', 1], ['position', 'Pos', 'd-pos', 1], ['school', 'School', 'd-school', 1],
  ['height', 'Height', 'd-ht', -1], ['weight', 'Weight', 'd-wt', -1], ['forty', '40', 'd-forty', 1],
];
const FANTASY_COLUMNS = [
  ['rank', 'Rank', 'd-rank', 1, (p) => p.rank], ['mine', 'Mine', 'd-mine', 1], ['name', 'Player', 'd-name', 1, (p) => p.name], ['position', 'Pos', 'd-pos', 1, (p) => POSITIONS.indexOf(p.position)], ['school', 'Now with', 'd-school', 1, (p) => p.school],
  ['rating', 'Rating', 'd-ht', -1, (p) => p.rating], ['age', 'Age', 'd-wt', 1, (p) => p.age], ['cap', 'Cap', 'd-forty', -1, (p) => p.contract?.cap2026],
];
const byColumn = (key, dir) => { const f = FANTASY_COLUMNS.find(([k]) => k === key)[4]; return (a, b) => { const x = f(a), y = f(b); return x == null || y == null ? (x == null) - (y == null) || a.rank - b.rank : dir * (typeof x === 'string' ? x.localeCompare(y) : x - y) || a.rank - b.rank; }; };
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Seconds left on my pick. Calls onEnd once when it reaches zero. */
function useCountdown(key, seconds, running, onEnd) {
  const [left, setLeft] = useState(seconds);
  const ms = useRef(0), end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => { ms.current = (seconds ?? 0) * 1000; setLeft(seconds); }, [key, seconds]);
  useEffect(() => {
    if (!running || seconds == null) return;
    let last = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      ms.current -= now - last; last = now;
      setLeft(Math.max(0, Math.ceil(ms.current / 1000)));
      if (ms.current <= 0) { clearInterval(t); end.current(); }
    }, 250);
    return () => clearInterval(t);
  }, [key, seconds, running]);
  return left;
}

export function DraftRoom({ app, onResults }) {
  const { startPaused, draft, setDraft, options, setOptions } = app, fantasy = draft.mode === 'fantasy';
  const base = app.ctxFor(draft), { board, playerById } = base;
  const [queue, setQueue, ranks, setRanks] = fantasy ? [app.fQueue, app.setFQueue, app.fRanks, app.setFRanks] : [app.queue, app.setQueue, app.ranks, app.setRanks];
  const [notice, setNotice] = useState(null);
  const [paused, setPaused] = useState(startPaused);
  const [view, setView] = useState('players');
  const [tab, setTab] = useState('team');
  const [team, setTeam] = useState(draft.config.teams[0] ?? draft.slots[0].owner);
  const [openId, setOpenId] = useState(null);
  const [picked, setPicked] = useState([]);
  const [comparing, setComparing] = useState(false);
  const [hidden, setHidden] = useState([]);

  const slot = onClock(draft), mine = isMine(draft, slot), next = nextMine(draft);
  const byId = useMemo(() => new Map(board.map((p) => [p.id, p])), [board]);
  const gone = useMemo(() => drafted(draft), [draft]);
  // Teams with this draft's player trades applied, for the panel. The engine works from the original teams.
  const teamById = useMemo(() => (fantasy ? app.teamById : teamsNow(base, draft)), [base, draft.trades]);
  const ctx = base, trading = draft.config.trades !== 'off';
  const [dealing, setDealing] = useState(null);
  const [asked, setAsked] = useState(null);
  const [declined, setDeclined] = useState([]);
  const [busy, setBusy] = useState(false), [myPicks, setMyPicks] = useState(0);
  const settle = (d) => (options.speed === 'instant' && !(dealing ? dealing.wasPaused : paused) ? advance(d, ctx) : d);
  const draftPlayer = (id) => {
    const why = fantasy && mine && !drafted(draft).has(id) && blocked(draft, byId.get(id), ctx);
    setNotice(why ? { text: `${byId.get(id).name}: ${why}`, at: slot.id } : null);
    if (why) return setOpenId(null);
    setMyPicks((n) => n + 1);
    setDraft((d) => (isMine(d, onClock(d)) && !drafted(d).has(id) ? settle(makePick(d, id)) : d)); setOpenId(null);
  };

  // Drawn first, so the message is on screen while the picks are worked out.
  const finishAll = () => { setBusy(true); requestAnimationFrame(() => setTimeout(() => { setDraft((d) => complete(d, ctx)); setBusy(false); })); };

  // AI teams
  useEffect(() => {
    if (paused || busy || !slot || mine) return;
    if (options.speed === 'instant') { setDraft((d) => advance(d, ctx)); return; }
    const t = setTimeout(() => setDraft((d) => (onClock(d)?.id === slot.id ? step(d, ctx) : d)), DELAY[options.speed]);
    return () => clearTimeout(t);
  }, [slot?.id, draft.trades.length, mine, paused, busy, options.speed, base]);
  useEffect(() => { if (mine) setTeam(slot.owner); }, [slot?.id, mine]);
  useEffect(() => { if (!slot) setView('board'); }, [!slot]);

  const left = useCountdown(slot?.id, mine ? pickSeconds(options.timer, slot.round) : null, !paused && !busy, () =>
    draftPlayer(queue.find((id) => byId.has(id) && !gone.has(id) && !(fantasy && blocked(draft, byId.get(id), ctx))) ?? choose(draft, { ...ctx, teamById }).id));
  // Offers for my current pick: ones teams bring themselves, plus every interested team once I ask.
  const offers = useMemo(() => {
    if (!mine || !trading) return [];
    const list = asked === slot.id ? findOffers(draft, ctx) : incomingOffers(draft, ctx);
    return list.filter((o) => !declined.includes(slot.id + o.a));
  }, [draft, mine, asked, declined, base]);
  const finish = (offer) => { setDealing(null); setDraft((d) => settle(trade(d, offer, ctx))); };
  const openTrade = (offer) => { setDealing({ offer, wasPaused: paused }); setPaused(true); };
  const closeTrade = () => { if (dealing) setPaused(dealing.wasPaused); setDealing(null); };
  const alerts = options.alerts ? slides(draft, board).filter((p) => !hidden.includes(p.id)).slice(0, 2) : [];
  const last = draft.picks.length ? { s: draft.slots[draft.picks.length - 1], p: byId.get(draft.picks.at(-1).prospect) } : null;
  const back = undoMyPick(draft);
  const queued = queue.filter((id) => byId.has(id) && !gone.has(id));
  const compareSet = picked.filter((id) => byId.has(id));
  const open = openId && byId.get(openId);
  const toggle = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const leave = () => {
    // Nothing to keep if no pick or trade was made.
    if ((draft.picks.length || draft.trades.length) && !app.saved.save({ ...draft, id: draft.id ?? newId() })
      && !confirm('Browser storage is full or unavailable, so this draft will be lost when you close the page. Leave anyway?')) return;
    setDraft(null);
  };
  const mineAt = draft.picks.length - 1 - [...draft.picks.keys()].reverse().findIndex((i) => isMine(draft, draft.slots[i]));
  const graded = useMemo(() => (options.analysis === 'each' && mineAt < draft.picks.length && mineAt >= 0 ? { ...(fantasy ? gradeFantasyPick : gradePick)(draft, mineAt, base), p: byId.get(draft.picks[mineAt].prospect), s: draft.slots[mineAt] } : null), [draft.picks.length, mineAt, options.analysis, base]);
  const [read, setRead] = useState(null);

  const Profile = fantasy && !open?.prospect ? PlayerProfile : ProspectProfile;

  return (
    <div class="room">
      <p class="sr" role="status">{!slot ? 'Draft complete' : mine ? `Your pick: number ${slot.overall}, ${teamById.get(slot.owner).name}` : ''}</p>
      <section class="dr-top" aria-label="On the clock">
        <div class={`on-clock${mine ? ' mine' : ''}`}>
          {slot ? (
            <>
              <TeamMark team={teamById.get(slot.owner)} />
              <div><p class="sub">Pick {slot.overall} · Round {slot.round}, pick {slot.pickInRound}{slot.owner !== slot.original && ` · from ${teamById.get(slot.original).nickname}`}</p>
                <h1>{teamById.get(slot.owner).name}</h1></div>
              <p class="timer" role="timer">{busy ? 'Finishing the draft…' : paused ? 'Paused' : mine ? (left == null ? 'Your pick' : mmss(left)) : 'Picking'}</p>
            </>
          ) : <div><h1>Draft complete</h1><p class="sub">{plural(draft.picks.length, 'pick')} made.</p></div>}
        </div>
        <ol class="upcoming" aria-label="Next picks">
          {draft.slots.slice(draft.picks.length + 1, draft.picks.length + 9).map((s) => (
            <li key={s.id} class={isMine(draft, s) ? 'mine' : ''}><TeamMark team={teamById.get(s.owner)} /><span class="num">{s.overall}</span><span>{s.owner}</span>{isMine(draft, s) && <small>You</small>}</li>
          ))}
        </ol>
        <div class="dr-controls">
          <button class="btn" disabled={!slot} onClick={() => setPaused(!paused)}>{paused ? 'Resume' : 'Pause'}</button>
          <button class="btn" disabled={!back} onClick={() => setDraft(back)}>Undo my last pick</button>
          <button class="btn" disabled={!slot || mine} onClick={() => setDraft((d) => advance(d, ctx))}>{next || !slot ? 'Skip to my next pick' : 'Finish draft'}</button>
          {fantasy && <button class="btn" disabled={!slot || busy} onClick={() => confirm('Let the computer make every remaining pick, including yours?') && finishAll()}>Auto-complete</button>}
          {trading && <button class="btn" disabled={!slot} onClick={() => openTrade({ a: mine ? slot.owner : draft.config.teams.includes(team) ? team : draft.config.teams[0], b: null, gives: [], gets: [] })}>Propose a trade</button>}
          {trading && <button class="btn" disabled={!mine} onClick={() => setAsked(slot.id)}>Find trade-down offers</button>}
          <label class="field-row">AI speed <select value={options.speed} onChange={(e) => { const v = e.currentTarget.value; setOptions((o) => ({ ...o, speed: v })); }}>{Object.entries(SPEEDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label class="check"><input type="checkbox" checked={options.alerts} onChange={(e) => { const v = e.currentTarget.checked; setOptions((o) => ({ ...o, alerts: v })); }} />Slide alerts</label>
          {onResults && <button class="btn primary leave" onClick={onResults}>See results</button>}
          <button class={onResults ? 'btn' : 'btn leave'} onClick={leave}>Save and exit</button>
        </div>
        <div class="dr-notes">
        {notice && notice.at === slot?.id && <p class="slide" role="alert"><span>{notice.text}</span><button class="btn small" onClick={() => setNotice(null)}>Dismiss</button></p>}
        {graded && read !== graded.p.id && (
          <div class="analysis" role="status">
            <strong class="grade" aria-label={`Grade ${graded.grade}`}><small>Grade </small>{graded.grade}</strong>
            <div><p>{graded.text.join(' ')}</p><p class="sub">Still available: {graded.available.map((x) => `${x.name} (${x.position}, ${x.rank})`).join(', ')}</p></div>
            <button class="btn small" onClick={() => setRead(graded.p.id)}>Dismiss</button>
          </div>
        )}
        {(offers.length > 0 || (mine && asked === slot.id)) && (
          <div class="offers" role="status">
            <p><strong>{offers.length ? `${plural(offers.length, 'offer')} to move up to pick ${slot.overall}` : 'No team wants to move up to this pick.'}</strong></p>
            {offers.map((o) => (
              <div class="offer" key={o.a}><TeamMark team={teamById.get(o.a)} /><span><strong>{teamById.get(o.a).nickname}</strong> offer {o.gives.map((a) => assetText(a, draft, playerById, teamById)).join(' and ')}.</span>
                <button class="btn small primary" onClick={() => finish(o)}>Accept</button>
                <button class="btn small" onClick={() => openTrade({ a: slot.owner, b: o.a, gives: o.gets, gets: o.gives })}>Review or counter</button>
                <button class="btn small" onClick={() => setDeclined((x) => [...x, slot.id + o.a])}>Decline</button></div>
            ))}
          </div>
        )}
        {alerts.map((p) => (
          <p class="slide" key={p.id}><span><button class="link" onClick={() => setOpenId(p.id)}>{p.name}</button>, {p.position}: ranked {ordinal(p.rank)}, still available at {slot.overall}.</span>
            <button class="btn small" onClick={() => setHidden((h) => [...h, p.id])}>Dismiss</button></p>
        ))}
        </div>
      </section>

      <section class="dr-main" aria-label={{ players: 'Best available', board: 'Draft board', trades: 'Trades' }[view]}>
        <div class="dr-tabs"><Segmented label="View" options={[['players', 'Best available'], ['board', 'Draft board'], ...(trading ? [['trades', `Trades (${draft.trades.length})`]] : [])]} value={view} onChange={setView} /><p class="last" aria-live={['slow', 'normal'].includes(options.speed) ? 'polite' : 'off'}>{last && <>Last pick: <strong>{last.p.name}</strong>, {last.p.position}, to {teamById.get(last.s.owner).nickname} at {last.s.overall}</>}</p></div>
        {view === 'trades' ? <TradeLog draft={draft} ctx={ctx} teamById={teamById} byId={byId} /> : view === 'board' ? <DraftBoard draft={draft} byId={byId} teamById={teamById} onOpen={setOpenId} />
          : <Players {...{ board, gone, ranks, queue, picked, mine, fantasy, myPicks }} onOpen={setOpenId} onDraft={draftPlayer} onQueue={(id) => setQueue((q) => toggle(q, id))} onPick={(id) => setPicked((c) => toggle(c, id))} />}
        {compareSet.length > 0 && (
          <div class="compare-bar"><span>{compareSet.map((id) => byId.get(id).name).join(', ')}</span>
            <button class="btn" onClick={() => setPicked([])}>Clear</button>
            <button class="btn primary" disabled={compareSet.length < 2} onClick={() => setComparing(true)}>Compare {plural(compareSet.length, 'player')}</button></div>
        )}
      </section>

      <aside class="dr-side" aria-label="Team, queue and rankings">
        <div class="dr-tabs"><Segmented label="Panel" options={[['team', 'Team'], ['queue', `Queue (${queued.length})`], ['ranks', 'My rankings']]} value={tab} onChange={setTab} /></div>
        <div class="dr-scroll" key={tab}>
          {tab === 'team' && (fantasy ? <RosterPanel draft={draft} ctx={ctx} id={team} onTeam={setTeam} onOpen={setOpenId} /> : <TeamPanel app={{ ...app, teamById }} id={team} onTeam={setTeam} byId={byId} onOpen={setOpenId} />)}
          {tab === 'queue' && (
            <RankList ids={queued} byId={byId} onChange={setQueue} onOpen={setOpenId} onDraft={mine ? draftPlayer : null}
              empty="Your queue is empty. Use Queue next to any player. If your timer runs out, the top player here is drafted." />
          )}
          {tab === 'ranks' && (
            <>
              <div class="rank-tools">
                {!ranks.length && <button class="btn" onClick={() => setRanks(board.filter((p) => p.rank).slice(0, 50).map((p) => p.id))}>{fantasy ? 'Start from the top 50' : 'Start from consensus top 50'}</button>}
                {ranks.length > 0 && <button class="btn" onClick={() => confirm('Remove all of your rankings?') && setRanks([])}>Clear rankings</button>}
              </div>
              <RankList ids={ranks.filter((id) => byId.has(id))} byId={byId} gone={gone} onChange={setRanks} onOpen={setOpenId}
                empty="Rank players your own way. Open a player and choose Add to my rankings, or start from the consensus." />
            </>
          )}
        </div>
      </aside>

      {open && (
        <Profile p={open} app={app} onClose={() => setOpenId(null)} actions={
          <>
            <button class="btn primary" disabled={!mine || gone.has(open.id)} onClick={() => draftPlayer(open.id)}>{gone.has(open.id) ? 'Drafted' : 'Draft'}</button>
            <button class="btn" aria-pressed={queue.includes(open.id)} disabled={gone.has(open.id)} onClick={() => setQueue((q) => toggle(q, open.id))}>{queue.includes(open.id) ? 'Remove from queue' : 'Add to queue'}</button>
            <button class="btn" onClick={() => setRanks((r) => toggle(r, open.id))}>{ranks.includes(open.id) ? 'Remove from my rankings' : 'Add to my rankings'}</button>
          </>} />
      )}
      {dealing && <TradeDialog draft={draft} setDraft={setDraft} ctx={ctx} teamById={teamById} start={dealing.offer} onTrade={(o) => { setPaused(dealing.wasPaused); finish(o); }} onClose={closeTrade} />}
      {comparing && <CompareDialog players={compareSet.map((id) => byId.get(id))} app={app} fantasy={fantasy} onClose={() => setComparing(false)} />}
    </div>
  );
}

function Players({ board, gone, ranks, queue, picked, mine, onOpen, onDraft, onQueue, onPick, fantasy, myPicks }) {
  const columns = fantasy ? FANTASY_COLUMNS : COLUMNS;
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState('');
  const [[key, dir], setSort] = useState(['rank', 1]);
  const box = useRef(null);
  const myRank = useMemo(() => new Map(ranks.map((id, i) => [id, i + 1])), [ranks]);
  const { list: found, close } = useMemo(() => search(board, query), [board, query]);
  const list = useMemo(() => {
    const sort = key === 'mine' ? (a, b) => dir * ((myRank.get(a.id) ?? 1e4) - (myRank.get(b.id) ?? 1e4)) || a.rank - b.rank : fantasy ? byColumn(key, dir) : compareBy(key, dir);
    return found.filter((p) => p.rank && !gone.has(p.id) && (!position || p.position === position)).sort(sort);
  }, [found, gone, position, key, dir, myRank]);
  const { ref, start, end } = useRows(list.length, ROW, box);
  // After my pick, show the best players again.
  useEffect(() => { if (myPicks) box.current.scrollTop = 0; }, [myPicks]);

  return (
    <div class="dr-players">
      <div class="dr-filters">
        <input type="search" aria-label="Search available players" placeholder={fantasy ? 'Search name or team' : 'Search name or school'} value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
        <label class="field-row">Position <select aria-label="Position" value={position} onChange={(e) => setPosition(e.currentTarget.value)}><option value="">All</option>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select></label>
        <p class="count" role="status">{list.length} available.{close && list.length > 0 && ' No exact match, so these are the closest names.'}</p>
      </div>
      <div class="dr-scroll" ref={box} role="table" aria-label="Available players" aria-rowcount={list.length + 1}>
        <div role="row" aria-rowindex={1} class={fantasy ? 'd-cols f' : 'd-cols'}>
          {columns.map(([k, label, cls, first]) => (
            <span role="columnheader" key={k} class={cls} aria-sort={key === k ? (dir > 0 ? 'ascending' : 'descending') : undefined}>
              <button onClick={() => { setSort(key === k ? [k, -dir] : [k, first]); box.current.scrollTop = 0; }}>{label}<i aria-hidden="true">{key === k ? (dir > 0 ? '▲' : '▼') : ''}</i></button></span>
          ))}
          <span role="columnheader">{fantasy ? 'Signed through' : 'Projected'}</span><span role="columnheader">Compare</span><span role="columnheader" class="sr">Actions</span>
        </div>
        <div role="rowgroup" ref={ref} class="d-rows" style={{ height: list.length * ROW + 'px' }}>
          {!list.length && <p class="empty">No available players match.</p>}
          {list.slice(start, end).map((p, i) => (
            <div role="row" class={fantasy ? 'd-row f' : 'd-row'} key={p.id} aria-rowindex={start + i + 2} style={{ top: (start + i) * ROW + 'px', height: ROW + 'px' }}>
              <span role="cell" class="d-rank num">{p.rank}</span>
              <span role="cell" class="d-mine">{myRank.get(p.id) ?? '–'}</span>
              <span role="cell"><button class="d-name" data-focus={i === 0 || undefined} aria-haspopup="dialog" title={p.name} onClick={() => onOpen(p.id)}>{p.name}</button></span>
              <span role="cell" class="d-pos">{p.position}</span>
              <span role="cell" class="d-school" title={p.school}>{p.school}</span>
              {fantasy ? (
                <>
                  <span role="cell" class="d-ht">{p.rating}{p.low && <abbr title="Low confidence: open the player to see why">?</abbr>}</span>
                  <span role="cell" class="d-wt">{p.age ?? '–'}</span>
                  <span role="cell" class="d-forty">{p.contract ? `$${p.contract.cap2026.toFixed(1)}M` : '–'}</span>
                  <span role="cell">{p.prospect ? '2027 prospect' : p.contract?.through ?? 'Not available'}</span>
                </>
              ) : (
                <>
                  <span role="cell" class="d-ht">{feet(p.measurements.height?.value) ?? '–'}</span>
                  <span role="cell" class="d-wt">{p.measurements.weight?.value ?? '–'}</span>
                  <span role="cell" class="d-forty">{p.measurements.forty?.value.toFixed(2) ?? '–'}</span>
                  <span role="cell">{roundText(p.round)}</span>
                </>
              )}
              <span role="cell" class="d-cmp"><input type="checkbox" aria-label={`Compare ${p.name}`} checked={picked.includes(p.id)} disabled={picked.length >= 3 && !picked.includes(p.id)} onChange={() => onPick(p.id)} /></span>
              <span role="cell" class="d-act">
                <button class="btn small" aria-label={`${queue.includes(p.id) ? 'Queued' : 'Queue'} ${p.name}`} aria-pressed={queue.includes(p.id)} onClick={() => onQueue(p.id)}>{queue.includes(p.id) ? 'Queued' : 'Queue'}</button>
                <button class="btn small primary" aria-label={`Draft ${p.name}`} disabled={!mine} onClick={() => onDraft(p.id)}>Draft</button>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
