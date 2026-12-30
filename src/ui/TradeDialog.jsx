import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { assetValue, capEffect, counterOffer, evaluate, picksOf, trade, tradeable } from '../engine/trades.js';
import { balance } from '../engine/fantasy.js';
import { search } from '../engine/names.js';
import { Segmented, TeamMark } from './parts.jsx';
import { assetText } from './TradeLog.jsx';
import { ordinal } from './format.js';

const same = (x) => (y) => x.type === y.type && x.id === y.id;
const money = (m) => `${m < 0 ? '-' : ''}$${Math.abs(m).toFixed(1)}M`;
const change = (m) => (Math.abs(m) < 0.05 ? 'no change' : m > 0 ? `${money(m)} more` : `${money(-m)} less`);

/** Scrolls the list so the search box is at the top and the players found are below it. */
const showResults = (box) => requestAnimationFrame(() => { const list = box.closest('.side-list'); list.scrollTop += box.getBoundingClientRect().top - list.getBoundingClientRect().top - 8; });

function Side({ title, team, list, onToggle, draft, ctx, note }) {
  const [query, setQuery] = useState('');
  const fantasy = draft.mode === 'fantasy', picks = picksOf(draft, team.id), players = useMemo(() => tradeable(team.id, draft, ctx), [team.id, draft.trades, draft.config.chart, ctx]);
  const on = (a) => list.some(same(a)), value = (a) => Math.round(assetValue(a, draft, ctx));
  // Chosen players stay visible whatever the search says.
  const { list: found, close } = search(players, query, (p) => [p.name, p.position]), hit = new Set(found), shown = players.filter((p) => on({ type: 'player', id: p.id }) || hit.has(p));
  return (
    <fieldset class="side" role="group" aria-label={title}>
      <legend><TeamMark team={team} />{title}{note && <small>{note}</small>}</legend>
      <div class="side-list">
        <h3>Picks</h3>
        {!picks.length && <p class="sub">No picks left.</p>}
        {picks.map((s) => {
          const a = { type: 'pick', id: s.id }, name = s.overall ? `Pick ${s.overall}` : `${s.season} ${ordinal(s.round)} round`;
          return <label key={s.id} class="asset"><input type="checkbox" checked={on(a)} onChange={() => onToggle(a)} /><span>{name}<small>{s.overall ? ` round ${s.round}` : ''}{s.original !== team.id && ` from ${s.original}`}</small></span><b>{value(a)}</b></label>;
        })}
        <h3>{fantasy ? 'Drafted players' : 'Players'}</h3>
        <input type="search" aria-label={`Search ${team.nickname} players`} placeholder="Name or position" value={query} onInput={(e) => { setQuery(e.currentTarget.value); showResults(e.currentTarget); }} />
        {close && <p class="sub" role="status">No exact match, so these are the closest names.</p>}
        {shown.map((p) => {
          const a = { type: 'player', id: p.id };
          return <label key={p.id} class="asset"><input type="checkbox" checked={on(a)} onChange={() => onToggle(a)} /><span>{p.name}<small> {p.position}, rated {p.rating}{p.contract && `, $${p.contract.apy.toFixed(1)}M a year through ${p.contract.through}`}</small></span><b>{value(a)}</b></label>;
        })}
        {!shown.length && <p class="sub">{fantasy && !players.length ? 'No players drafted yet.' : 'No tradeable players match.'}</p>}
      </div>
    </fieldset>
  );
}

function Cap({ offer, ctx, teamById }) {
  const rows = [[offer.a, offer.gives, offer.gets], [offer.b, offer.gets, offer.gives]].map(([team, out, into]) => {
    const get = (l) => capEffect(l.filter((x) => x.type === 'player').map((x) => ctx.playerById.get(x.id)));
    return { team, out: get(out), into: get(into) };
  });
  const missing = [...new Set(rows.flatMap((r) => [...r.out.missing, ...r.into.missing]))];
  return (
    <div class="cap"><h3>2027 cap effect</h3>
      {rows.map(({ team, out, into }) => (
        <p key={team}><strong>{teamById.get(team).nickname}:</strong> {out.missing.length || into.missing.length ? 'not available' : `${change(out.oldTeam + into.newTeam)} cap used${out.dead > 0 ? `, including ${money(out.dead)} in dead money` : ''}`}</p>
      ))}
      {missing.length > 0 && <p class="sub">Dead money is not available for {missing.join(', ')} because the contract has option bonuses we cannot date.</p>}
    </div>
  );
}

export function TradeDialog({ draft, setDraft, ctx, teamById, start, onTrade, onClose }) {
  const ref = useRef(null);
  const [offer, setOffer] = useState(start);
  const [answer, setAnswer] = useState(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const mine = draft.config.teams, set = (patch) => { setOffer((o) => ({ ...o, ...patch })); setAnswer(null); };
  const toggle = (side) => (a) => set({ [side]: offer[side].some(same(a)) ? offer[side].filter((x) => !same(a)(x)) : [...offer[side], a] });
  const total = (l) => Math.round(l.reduce((n, a) => n + assetValue(a, draft, ctx), 0));
  const teams = [...teamById.values()].sort((a, b) => a.name.localeCompare(b.name));
  const ready = offer.b && offer.gives.length > 0 && offer.gets.length > 0, both = mine.includes(offer.b);
  const names = (l) => l.map((a) => assetText(a, draft, ctx.playerById, teamById)).join(', ');
  // Fantasy rosters must stay the same size, so late picks are added to the side that sends fewer items.
  const fantasy = draft.mode === 'fantasy', even = ready && fantasy ? balance(draft, offer) : offer;
  const extra = (side) => (even ? even[side].filter((x) => !offer[side].some(same(x))) : []);
  const make = (o) => { try { trade(draft, o, ctx); } catch (e) { return setAnswer({ text: e.message + '.', counter: null, plain: true }); } onTrade(o); };
  const propose = () => {
    if (!even) return setAnswer({ text: 'One side has no picks left to even out this trade. Send the same number of items each way.', counter: null, plain: true });
    if (both) return make(even);
    const r = evaluate(draft, even, offer.b, ctx);
    if (r.ok) return make(even);
    setAnswer({ text: r.reason, counter: counterOffer(draft, offer, offer.b, ctx) });
  };

  return (
    <dialog ref={ref} class="compare trade" aria-label="Propose a trade" onClose={onClose}>
      <div class="cmp-in">
        <div class="page-head"><h2>Propose a trade</h2>
          <div class="controls">
            {mine.length > 1 && <label class="field-row">Your team <select value={offer.a} onChange={(e) => set({ a: e.currentTarget.value, gives: [], ...(e.currentTarget.value === offer.b ? { b: null, gets: [] } : {}) })}>{teams.filter((t) => mine.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
            <label class="field-row">Trade with <select value={offer.b ?? ''} onChange={(e) => set({ b: e.currentTarget.value || null, gets: [] })}><option value="">Choose a team</option>{teams.filter((t) => t.id !== offer.a).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
            {!fantasy && <Segmented label="Value chart" options={ctx.charts.map((c) => [c.id, c.name])} value={draft.config.chart} onChange={(chart) => { setAnswer(null); setDraft((d) => ({ ...d, config: { ...d.config, chart } })); }} />}
            <button class="btn" onClick={() => ref.current.close()}>Close</button>
          </div>
        </div>
        <div class="sides">
          <Side title="You send" team={teamById.get(offer.a)} list={offer.gives} onToggle={toggle('gives')} draft={draft} ctx={ctx} />
          {offer.b ? <Side key={offer.b} title="You receive" team={teamById.get(offer.b)} list={offer.gets} onToggle={toggle('gets')} draft={draft} ctx={ctx} /> : <p class="side-empty sub">Choose a team to see its picks and players.</p>}
        </div>
        <div class="deal">
          <div><p>You send <strong>{total(offer.gives)}</strong> points{offer.gives.length > 0 && `: ${names(offer.gives)}`}</p><p>You receive <strong>{total(offer.gets)}</strong> points{offer.gets.length > 0 && `: ${names(offer.gets)}`}</p></div>
          {!fantasy && offer.b && [...offer.gives, ...offer.gets].some((a) => a.type === 'player') && <Cap offer={offer} ctx={ctx} teamById={teamById} />}
          <button class="btn primary" disabled={!ready} onClick={propose}>{both ? 'Make trade' : 'Propose'}</button>
        </div>
        {fantasy && ready && even && even !== offer && <p class="sub">To keep rosters the same size, {['gives', 'gets'].filter((k) => extra(k).length).map((k) => `${teamById.get(k === 'gives' ? offer.a : offer.b).nickname} also send ${names(extra(k))}`).join(', and ')}.</p>}
        {answer && (
          <div class="notice answer" role="status"><p><strong>{answer.text}</strong></p>
            {answer.counter ? (
              <><p>They would do this: you send {names(answer.counter.gives)}, and receive {names(answer.counter.gets)}.</p>
                <div class="actions left"><button class="btn primary" onClick={() => make(answer.counter)}>Accept their counter</button><button class="btn" onClick={() => { setOffer(answer.counter); setAnswer(null); }}>Edit it</button></div></>
            ) : !answer.plain && <p>They have no counteroffer.</p>}
          </div>
        )}
        <p class="sub">{fantasy ? 'Points come from pool rank for players and pick number for draft slots.' : 'Player points come from the app’s ratings, age, position, pay and years left. Players whose contracts end in 2026 cannot be traded, because they will be free agents before the draft.'}</p>
      </div>
    </dialog>
  );
}
