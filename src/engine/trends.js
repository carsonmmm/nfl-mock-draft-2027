// Numbers behind the charts.
import { computeDraftOrder } from './draft-order.js';
import { pickValue } from './trades.js';

const played = (g) => g.homeScore != null && g.awayScore != null;

/** Where every team would have picked in round 1 had the season ended after each week: [{ label, spots: Map(team, spot) }]. */
export function spotByWeek(teams, games) {
  const regular = games.filter((g) => g.type === 'REG'), weeks = [...new Set(regular.map((g) => g.week))].sort((a, b) => a - b);
  const at = (label, list) => ({ label, spots: new Map(computeDraftOrder({ teams, games: list }).first.map((x) => [x.team, x.position])) });
  const full = weeks.filter((w) => regular.every((g) => g.week > w || played(g)));
  const out = full.map((w) => at(`Week ${w}`, regular.map((g) => (g.week > w ? { ...g, homeScore: null, awayScore: null } : g))));
  // Games after the last full week, or in the playoffs, move the order again.
  if (games.some((g) => played(g) && (g.type !== 'REG' || g.week > (full.at(-1) ?? 0)))) out.push(at(games.some((g) => g.type === 'SB' && played(g)) ? 'Final' : 'Now', games));
  return out;
}

/** Total chart value of the picks each team holds, highest first. */
export function draftCapital(teams, slots, chart) {
  const by = new Map(teams.map((t) => [t.id, { team: t.id, value: 0, picks: 0 }]));
  for (const s of slots) { const x = by.get(s.owner); x.value += pickValue(s.overall, chart); x.picks++; }
  return [...by.values()].sort((a, b) => b.value - a.value);
}

/** Adds today's consensus ranks to the history, or returns it unchanged when no rank moved. */
export function addRanks(history, board, day) {
  const now = new Map(board.filter((p) => p.rank).map((p) => [p.id, p.rank])), old = history ?? { schemaVersion: 1, days: [], ranks: {} }, n = old.days.length;
  const ids = [...new Set([...Object.keys(old.ranks), ...now.keys()])];
  if (n && ids.every((id) => (old.ranks[id]?.[n - 1] ?? null) === (now.get(id) ?? null))) return old;
  const keep = old.days[n - 1] === day ? n - 1 : n; // one entry a day
  const before = (id) => Array.from({ length: keep }, (_, i) => old.ranks[id]?.[i] ?? null);
  return { schemaVersion: 1, days: [...old.days.slice(0, keep), day], ranks: Object.fromEntries(ids.map((id) => [id, [...before(id), now.get(id) ?? null]])) };
}

/** One prospect's ranks over time: [{ date, rank }]. */
export function rankLine(history, p, today) {
  const line = (history.ranks[p.id] ?? []).map((rank, i) => ({ date: history.days[i], rank })).filter((x) => x.rank);
  if (p.rank && line.at(-1)?.rank !== p.rank) line.push({ date: today, rank: p.rank });
  return line;
}
