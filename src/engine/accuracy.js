// Scores a mock against the real draft: { picks: [{ overall, round, team, player, school }] }.
import { nameKey, schoolKey } from './names.js';

export function accuracy(d, real, board) {
  const byKey = new Map();
  for (const p of board) { const k = nameKey(p.name); byKey.set(k, [...(byKey.get(k) ?? []), p]); }
  const find = (r) => { const l = byKey.get(nameKey(r.player)) ?? []; return l.length > 1 && r.school ? l.find((p) => schoolKey(p.school) === schoolKey(r.school)) ?? l[0] : l[0]; };
  const mock = new Map(d.picks.map((x, i) => [x.prospect, d.slots[i]])), teamMatches = [], roundMatches = [], unknown = [];
  let hit = 0, total = 0;
  for (const r of real.picks) {
    const p = find(r), s = p && mock.get(p.id);
    if (!p) unknown.push(r.player);
    if (r.round === 1) { total++; if (s?.round === 1) hit++; }
    if (!s) continue;
    if (s.owner === r.team) teamMatches.push({ p, mock: s, real: r });
    if (s.round === r.round) roundMatches.push({ p, mock: s, real: r });
  }
  // Only the rounds this mock covered can be matched.
  const compared = real.picks.filter((r) => r.round <= d.config.rounds).length;
  return { teamMatches, roundMatches, firstRound: { hit, total }, compared, unknown };
}
