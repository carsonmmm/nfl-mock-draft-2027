import { assetValue } from '../engine/trades.js';
import { TeamMark } from './parts.jsx';
import { ordinal } from './format.js';

export const pickText = (s) => (s.overall ? `pick ${s.overall}` : `a ${s.season} ${ordinal(s.round)}-round pick`);
export function assetText(a, d, playerById, teamById) {
  if (a.type === 'player') { const p = playerById.get(a.id); return `${p.name}, ${p.position}`; }
  const s = d.slots.find((x) => x.id === a.id) ?? d.later.find((x) => x.id === a.id);
  return pickText(s) + (!s.overall && s.original !== s.owner && teamById ? ` (originally ${teamById.get(s.original).nickname})` : '');
}

export function TradeLog({ draft, ctx, teamById, byId, who = 'You' }) {
  const total = (list) => list.reduce((n, a) => n + assetValue(a, draft, ctx), 0), chart = ctx.charts.find((c) => c.id === draft.config.chart);
  if (!draft.trades.length) return <p class="log-empty sub">No trades yet.</p>;
  return (
    <div class="dr-scroll" tabIndex={0} role="region" aria-label="Trades made"><ol class="log">
      {draft.trades.map((t, i) => [t, i]).reverse().map(([t, i]) => {
        const flip = draft.config.teams.includes(t.b) && !draft.config.teams.includes(t.a), me = flip || draft.config.teams.includes(t.a);
        const [x, y, out, into] = flip ? [t.b, t.a, t.gets, t.gives] : [t.a, t.b, t.gives, t.gets], diff = Math.round(total(into) - total(out));
        const made = draft.picks[t.at], target = t.target && made?.prospect === t.target && byId.get(t.target);
        const List = ({ team, items }) => <div><h2><TeamMark team={teamById.get(team)} />{teamById.get(team).nickname} receive</h2><ul>{items.map((a) => <li key={a.id}>{assetText(a, draft, ctx.playerById, teamById)} <small>{Math.round(assetValue(a, draft, ctx))}</small></li>)}</ul></div>;
        return (
          <li key={i}><p class="sub">{t.at ? `Before pick ${t.at + 1}` : 'Before the draft'}{target && `. ${teamById.get(t.a).nickname} moved up for ${target.name}, ${target.position}`}</p>
            <div class="two-col"><List team={x} items={into} /><List team={y} items={out} /></div>
            {me && <p>{who} gave {Math.round(total(out))} points and got {Math.round(total(into))}: <strong>{diff === 0 ? 'even' : diff > 0 ? `${diff} gained` : `${-diff} lost`}</strong>.</p>}
          </li>
        );
      })}
    </ol><p class="sub log-foot">{draft.mode === 'fantasy' ? 'Points come from pool rank for players and pick number for draft slots.' : `Points use the ${chart.name.toLowerCase()} chart: ${chart.about}.`}</p></div>
  );
}
