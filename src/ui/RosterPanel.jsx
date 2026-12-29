import { CAP, depthOf, rosters, rules } from '../engine/fantasy.js';
import { POSITIONS } from '../engine/board.js';
import { TeamMark } from './parts.jsx';
import { plural } from './format.js';

/** A fantasy team so far: open spots, cap, picks left and players by position. */
export function RosterPanel({ draft, ctx, id, onTeam, onOpen }) {
  const r = rosters(draft, ctx).get(id), { need, max } = rules(draft.config.rounds), depth = depthOf(draft, id, ctx), team = ctx.teamById.get(id);
  const missing = POSITIONS.filter((p) => r.by[p] < need[p]), left = draft.slots.slice(draft.picks.length).filter((s) => s.owner === id);
  return (
    <div class="tp">
      <div class="tp-head"><TeamMark team={team} /><select aria-label="Team" value={id} onChange={(e) => onTeam(e.currentTarget.value)}>{[...ctx.teamById.values()].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <section><h2>Still needed</h2><p>{missing.length ? missing.map((p) => `${need[p] - r.by[p]} ${p}`).join(', ') : 'Every required spot is filled.'}</p>
        <p class="sub">{plural(r.players.length, 'player')} drafted, {plural(r.left, 'pick')} left.</p></section>
      {draft.config.cap && <section><h2>Cap</h2><p>${r.cap.toFixed(1)}M of ${CAP}M used</p></section>}
      <section><h2>Next picks</h2><p>{left.length ? left.slice(0, 8).map((s) => s.overall).join(', ') + (left.length > 8 ? ' and more' : '') : 'None left.'}</p></section>
      <section><h2>Roster</h2>
        <dl class="depth">{POSITIONS.filter((p) => max[p]).map((pos) => (
          <div key={pos}><dt>{pos}<small> {r.by[pos]}/{max[pos]}</small></dt><dd>{depth[pos].map((p) => <span key={p.id}><button class="link" onClick={() => onOpen(p.id)}>{p.name}</button> <small>{p.rating}</small></span>)}{!depth[pos].length && <span class="none">Empty</span>}</dd></div>
        ))}</dl></section>
    </div>
  );
}
