import { useMemo, useState } from 'preact/hooks';
import { depthChange, results } from '../engine/grades.js';
import { fantasyResults } from '../engine/fantasy-grades.js';
import { CAP } from '../engine/fantasy.js';
import { STARTERS } from '../engine/roster.js';
import { PlayerProfile } from './PlayerProfile.jsx';
import { accuracy } from '../engine/accuracy.js';
import { POSITIONS } from '../engine/board.js';
import { asCsv, asText } from '../data/share.js';
import { draftLink } from '../data/share-link.js';
import { DraftBoard } from './DraftBoard.jsx';
import { ProspectProfile } from './ProspectProfile.jsx';
import { TradeLog, assetText } from './TradeLog.jsx';
import { shareImage } from './shareImage.js';
import { Segmented, TeamMark } from './parts.jsx';
import { date, download, plural } from './format.js';

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const box = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(box); box.select();
    const ok = document.execCommand('copy'); box.remove();
    return ok;
  }
}
const WEB_PAGE = 'https://carsonmmm.github.io/nfl-mock-draft-2027/'; // for links made in a copy opened from disk
const LONG = 2000; // some chat apps cut messages off here
const places = (n) => (n === 1 ? 'spot' : 'spots');

/** Results of the current draft, or of a draft from a link when `shared` is { draft, made, ctx }. */
export function Results({ app, onRoom, shared = null, onClose }) {
  const { draft, setDraft, real, data, teamById } = shared ? { ...app, draft: shared.draft } : app, fantasy = draft.mode === 'fantasy', ctx = shared?.ctx ?? app.ctxFor(draft), { board } = ctx;
  const r = useMemo(() => (fantasy ? fantasyResults : results)(draft, ctx), [draft, ctx]);
  const byId = useMemo(() => new Map(board.map((p) => [p.id, p])), [board]);
  const mine = draft.config.teams, [team, setTeam] = useState(mine[0]);
  const [tab, setTab] = useState('mine'), [openId, setOpenId] = useState(null), [note, setNote] = useState(null), [linked, setLinked] = useState(null);
  const say = (text) => { setNote(text); setTimeout(() => setNote(null), 2500); };
  const shown = r.teams.find((t) => t.team === team), slug = teamById.get(team).nickname.toLowerCase().replace(/\W+/g, '-');
  const image = async () => {
    try {
      const url = URL.createObjectURL(await shareImage({ team: teamById.get(team), result: shown, fantasy, asOf: date(data.meta.dataAsOf) }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `mock-draft-${slug}.png` });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { say(e.message); }
  };
  const copyLink = async () => {
    try {
      const url = draftLink(draft, ctx, shared?.made ?? data.meta.dataAsOf, /^https?:/.test(location.protocol) ? location.origin + location.pathname : WEB_PAGE);
      if (!(await copy(url))) { setNote('Copying is blocked in this browser. Use Download CSV instead.'); return; }
      const own = !shared && (Object.keys(app.imported).length || Object.keys(app.ratingEdits).length || Object.keys(app.gmEdits).length);
      setNote(null); setLinked([url.length > LONG && `This link is long (${url.length.toLocaleString('en-US')} characters). Email and most browsers handle it, but some chat apps may cut it off.`, own && 'Your edited ratings, GM values and imported files are not part of the link, so grades may differ for others.'].filter(Boolean).join(' ') || true);
      setTimeout(() => setLinked((x) => (x === true ? null : x)), 2500);
    } catch (e) { setNote(e.message); }
  };
  const Profile = fantasy && !byId.get(openId)?.prospect ? PlayerProfile : ProspectProfile;
  const others = [...teamById.values()].filter((t) => !mine.includes(t.id)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div class="page results">
      <div class="page-head"><h1>{shared ? 'Shared draft' : 'Draft results'}</h1>
        <div class="actions">
          <button class="btn" onClick={copyLink}>{linked ? 'Link copied' : 'Copy link'}</button>
          <button class="btn" onClick={async () => say((await copy(asText(draft, ctx, mine))) ? 'copied' : 'Copying is blocked in this browser. Use Download CSV instead.')}>{note === 'copied' ? 'Copied' : 'Copy as text'}</button>
          <button class="btn" onClick={() => download('mock-draft.csv', asCsv(draft, ctx), 'text/csv')}>Download CSV</button>
          <button class="btn" disabled={!shown.picks.length} onClick={image}>Save image</button>
          {shared ? <button class="btn primary" onClick={onClose}>Make your own</button> : <>
            <button class="btn" onClick={onRoom}>Back to draft room</button>
            <button class="btn primary" onClick={() => setDraft(null)}>New draft</button></>}
        </div>
      </div>
      {shared && <p class="sub">Someone shared this {fantasy ? 'fantasy' : 'mock'} draft with you. It was made with data from {date(shared.made)}. Grades use the data on this page, so they can change over time.</p>}
      {typeof linked === 'string' && <p class="notice" role="status">{linked}</p>}
      {note && note !== 'copied' && <p class="notice" role="status">{note}</p>}
      <div class="controls">
        <Segmented label="Results" value={tab} onChange={setTab} options={[['mine', 'Team results'], ['teams', 'All teams'], ['picks', 'Every pick'], ['trades', `Trades (${draft.trades.length})`], ...(real && !fantasy ? [['real', 'Accuracy']] : [])]} />
        {tab === 'mine' && <label class="field-row">Team <select value={team} onChange={(e) => setTeam(e.currentTarget.value)}>
          <optgroup label={shared ? 'Teams they ran' : 'Your teams'}>{mine.map((id) => <option key={id} value={id}>{teamById.get(id).name}</option>)}</optgroup>
          {others.length > 0 && <optgroup label="Other teams">{others.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
        </select></label>}
      </div>
      {tab === 'mine' && <Team key={team} {...{ shown, r, draft, ctx, app }} onOpen={setOpenId} />}
      {tab === 'teams' && <AllTeams r={r} teamById={teamById} mine={mine} tag={shared ? 'Their team' : 'You'} onTeam={(id) => { setTeam(id); setTab('mine'); }} onOpen={setOpenId} />}
      {tab === 'picks' && <section class="card flush"><DraftBoard draft={draft} byId={byId} teamById={teamById} onOpen={setOpenId} grades={r.graded.map((x) => x.grade)} /></section>}
      {tab === 'trades' && <section class="card flush"><TradeLog draft={draft} ctx={ctx} teamById={teamById} byId={byId} who={shared ? 'They' : 'You'} /></section>}
      {tab === 'real' && real && !fantasy && <Accuracy a={accuracy(draft, real, board)} teamById={teamById} />}
      {openId && byId.get(openId) && <Profile p={byId.get(openId)} app={app} onClose={() => setOpenId(null)} actions={<></>} />}
    </div>
  );
}

function Team({ shown, r, draft, ctx, app, onOpen }) {
  const team = ctx.teamById.get(shown.team), fantasy = draft.mode === 'fantasy', depth = useMemo(() => !fantasy && depthChange(draft, shown.team, ctx), [draft, shown.team, ctx]);
  const people = fantasy ? Object.values(shown.depth).flat() : [], ages = people.map((p) => p.age).filter((x) => x != null), hit = people.reduce((n, p) => n + (p.contract?.cap2026 ?? 0), 0);
  return (
    <>
      <div class="split score">
        <section class="card">
          <div class="big"><TeamMark team={team} /><div><h2>{team.name}</h2><p class="sub">{shown.score == null ? 'No picks in this draft.' : `${plural(shown.picks.length, 'pick')}. Number ${shown.place} of ${r.ranked.length} teams.`}</p></div>
            {shown.score != null && <p class="total"><strong>{shown.score}</strong><span>of 100, grade {shown.grade}</span></p>}</div>
          {shown.score != null && <ul class="parts">{shown.parts.map((x) => (
            <li key={x.key}><strong>{x.label}</strong><span class="bar" aria-hidden="true"><i style={{ width: (x.score ?? 0) + '%' }} /></span><span class="n">{x.score ?? '–'}</span><small>{x.note}. Weight {x.weight}%.</small></li>
          ))}</ul>}
        </section>
        <section class="card">
          {fantasy ? <><h2>Roster</h2><dl class="lines"><div><dt>Average age</dt><dd>{ages.length ? (ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1) : '–'}</dd></div><div><dt>Average starter rating</dt><dd>{shown.strength.toFixed(1)}</dd></div><div><dt>2026 cap hits</dt><dd>${hit.toFixed(1)}M{draft.config.cap && ` of $${CAP}M`}</dd></div></dl></> : <><h2>Remaining needs</h2>
          <p>{shown.remaining.length ? shown.remaining.map((p) => `${p} (${shown.needs[p] >= 7 ? 'high' : 'medium'})`).join(', ') : 'No medium or high needs left.'}</p></>}
          <h3>Trades</h3>
          {shown.trades.length ? <ul class="mini-trades">{shown.trades.map((t, i) => (
            <li key={i}><strong>With {ctx.teamById.get(t.other).nickname}: {Math.abs(Math.round(t.net))} points {t.net >= 0 ? 'gained' : 'lost'}.</strong> <span class="sub">Sent {t.out.map((a) => assetText(a, draft, ctx.playerById)).join(', ')}. Received {t.into.map((a) => assetText(a, draft, ctx.playerById)).join(', ')}.</span></li>
          ))}</ul> : <p class="sub">No trades.</p>}
        </section>
      </div>
      {shown.picks.length > 0 && (
        <section class="card"><h2>Picks</h2>
          <ol class="pick-cards">{shown.picks.map((x) => (
            <li key={x.i}><span class="num">{x.s.overall}</span>
              <div><p><button class="link" onClick={() => onOpen(x.p.id)}>{x.p.name}</button> <small>{x.p.position}, {x.p.school}, round {x.s.round}</small></p><p>{x.text.join(' ')}</p>
                <p class="sub">Still available: {x.available.map((y) => `${y.name} (${y.position}, ${y.rank})`).join(', ')}</p></div>
              <strong class="g" aria-label={`Grade ${x.grade}`}>{x.grade}</strong></li>
          ))}</ol>
        </section>
      )}
      {fantasy ? <section class="card"><h2>Depth chart</h2>
        <table class="ba"><thead><tr><th scope="col">Position</th><th scope="col">Starters</th><th scope="col">Backups</th></tr></thead>
          <tbody>{POSITIONS.filter((pos) => shown.depth[pos].length).map((pos) => { const cell = (p) => <span key={p.id}><button class="link" onClick={() => onOpen(p.id)}>{p.name}</button> <small>{p.rating}, {p.school}</small></span>; return (
            <tr key={pos}><th scope="row">{pos}</th><td>{shown.depth[pos].slice(0, STARTERS[pos]).map(cell)}</td><td>{shown.depth[pos].slice(STARTERS[pos]).map(cell)}{shown.depth[pos].length <= STARTERS[pos] && <span class="none">None</span>}</td></tr>); })}</tbody></table>
      </section> : <section class="card"><h2>Depth chart</h2>
        <table class="ba"><thead><tr><th scope="col">Position</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Contract ends {ctx.season}</th></tr></thead>
          <tbody>{POSITIONS.map((pos) => { const x = depth[pos]; return (
            <tr key={pos}><th scope="row">{pos}</th>
              <td>{x.before.map((p) => <span key={p.id}>{p.name}</span>)}</td>
              <td>{x.after.map((p) => <span key={p.id} class={p.how ? 'new' : ''}>{p.name}{p.how && <> <span class="tag">{p.how === 'draft' ? `Drafted ${p.overall}` : 'Traded for'}</span></>}</span>)}{!x.after.length && <span class="none">Nobody signed yet</span>}</td>
              <td class="sub">{x.leaving.map((p) => <span key={p.id}>{p.name}</span>)}{x.traded.map((p) => <span key={p.id}>{p.name} (traded away)</span>)}</td></tr>); })}</tbody></table>
        <p class="sub">Free agency is not simulated, so players whose contracts end in {ctx.season} are left out of the After column. Where new players slot in is an estimate from pick position and trade value.</p>
      </section>}
    </>
  );
}

function AllTeams({ r, teamById, mine, tag, onTeam, onOpen }) {
  const Moves = ({ title, list, word }) => (
    <section class="card"><h2>{title}</h2>
      {list.length ? <ol class="moves">{list.map((x) => <li key={x.i}><span class="num">{x.s.overall}</span><TeamMark team={teamById.get(x.s.owner)} /><span><button class="link" onClick={() => onOpen(x.p.id)}>{x.p.name}</button><small> {x.p.position}, {teamById.get(x.s.owner).nickname}</small></span><small>ranked {x.p.rank}, {Math.abs(x.s.overall - x.p.rank)} {places(Math.abs(x.s.overall - x.p.rank))} {word}</small></li>)}</ol> : <p class="sub">None in this draft.</p>}
    </section>
  );
  const none = r.teams.filter((t) => t.score == null);
  return (
    <div class="split wide-left">
      <section class="card"><h2>Team grades</h2>
        <table class="standings"><thead><tr><th scope="col">Rank</th><th scope="col">Team</th><th scope="col">Score</th><th scope="col">Grade</th><th scope="col">Picks</th><th scope="col">Best pick</th></tr></thead>
          <tbody>{[...r.ranked, ...none].map((t) => { const best = [...t.picks].sort((a, b) => b.score - a.score)[0]; return (
            <tr key={t.team} data-mine={mine.includes(t.team) || undefined}><td>{t.place ?? '–'}</td><td><TeamMark team={teamById.get(t.team)} /><button class="link" onClick={() => onTeam(t.team)}>{teamById.get(t.team).name}</button>{mine.includes(t.team) && <small> {tag}</small>}</td><td>{t.score ?? '–'}</td><td><strong>{t.grade ?? '–'}</strong></td><td>{t.picks.length}</td><td>{best ? `${best.p.name} (${best.grade})` : 'No picks'}</td></tr>); })}</tbody></table>
      </section>
      <div class="page"><Moves title="Biggest steals" list={r.steals} word="later" /><Moves title="Biggest reaches" list={r.reaches} word="earlier" /></div>
    </div>
  );
}

function Accuracy({ a, teamById }) {
  const rows = [['Right player, right team', a.teamMatches.length, a.compared], ['Right player, right round', a.roundMatches.length, a.compared], ['First-round players identified', a.firstRound.hit, a.firstRound.total]];
  return (
    <section class="card"><h2>Accuracy against the real draft</h2>
      <dl class="facts">{rows.map(([l, n, of]) => <div key={l}><dt>{l}</dt><dd>{n} of {of}{of > 0 && <small> {Math.round((100 * n) / of)}%</small>}</dd></div>)}</dl>
      <h3>Players sent to the right team</h3>
      {a.teamMatches.length ? <ul class="bullets">{a.teamMatches.map((x) => <li key={x.p.id}>{x.p.name}, {x.p.position}, to {teamById.get(x.real.team).nickname}: mock pick {x.mock.overall}, real pick {x.real.overall}</li>)}</ul> : <p class="sub">None.</p>}
      {a.unknown.length > 0 && <p class="sub">{plural(a.unknown.length, 'real pick')} not in the prospect list: {a.unknown.slice(0, 12).join(', ')}{a.unknown.length > 12 && ' and more'}.</p>}
    </section>
  );
}
