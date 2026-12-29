// Plain text and CSV copies of a draft.
import { gradePick } from '../engine/grades.js';
import { gradeFantasyPick } from '../engine/fantasy-grades.js';

const cell = (v) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
const rowsOf = (d, ctx) => { const byId = new Map(ctx.board.map((p) => [p.id, p])); return d.picks.map((x, i) => ({ s: d.slots[i], p: byId.get(x.prospect), grade: (d.mode === 'fantasy' ? gradeFantasyPick : gradePick)(d, i, ctx).grade })); };

export function asCsv(d, ctx) {
  const head = d.mode === 'fantasy' ? 'overall,round,pick,team,player,position,from,pool_rank,rating,grade' : 'overall,round,pick,team,player,position,school,consensus_rank,grade';
  return [head, ...rowsOf(d, ctx).map(({ s, p, grade }) => [s.overall, s.round, s.pickInRound, s.owner, p.name, p.position, p.school, p.rank, ...(d.mode === 'fantasy' ? [p.rating] : []), grade].map(cell).join(','))].join('\n') + '\n';
}

/** My picks first, then every pick by round. */
export function asText(d, ctx, mine) {
  const rows = rowsOf(d, ctx), line = ({ s, p, grade }, team) => `${s.overall}. ${team ? ctx.teamById.get(s.owner).nickname + ': ' : ''}${p.name}, ${p.position}, ${p.school}${team ? '' : ` (${grade})`}`;
  const out = [d.mode === 'fantasy' ? 'NFL Fantasy Draft' : '2027 NFL Mock Draft', ''];
  for (const t of mine) out.push(ctx.teamById.get(t).name, ...rows.filter((r) => r.s.owner === t).map((r) => line(r)), '');
  if (mine.length < 32) for (let r = 1; r <= d.config.rounds; r++) { const l = rows.filter((x) => x.s.round === r); if (l.length) out.push(`Round ${r}`, ...l.map((x) => line(x, true)), ''); }
  return out.join('\n').trimEnd() + '\n';
}
