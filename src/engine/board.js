// Turns the ranks from each public board into one consensus board.
import { textMatch } from './names.js';

export const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'OT', 'OG', 'C', 'EDGE', 'DT', 'LB', 'CB', 'S', 'K', 'P', 'LS'];

/** Overall rank to projected round. `ends` holds the last overall pick of each round. */
export function projectedRound(rank, ends) {
  if (rank == null) return null;
  const i = ends.findIndex((end) => rank <= end);
  return i < 0 ? 'UDFA' : i + 1;
}

export function ageOn(birthDate, day) {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split('-').map(Number), [ty, tm, td] = day.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

/**
 * Consensus score: the average rank over all boards. A board that leaves a player out counts as one spot past its
 * last rank, or his own average if that is worse, so a single high rank cannot carry a player on its own.
 */
export function buildBoard(file, roundEnds = [32, 64, 96, 128, 160, 192, 224]) {
  const list = file.prospects.map((p) => {
    const ranks = Object.values(p.ranks), mean = ranks.reduce((a, b) => a + b, 0) / ranks.length;
    const score = file.boards.reduce((sum, b) => sum + (p.ranks[b.id] ?? Math.max(b.size + 1, mean)), 0) / file.boards.length;
    return { ...p, score, high: Math.min(...ranks), low: Math.max(...ranks), boardCount: ranks.length, rank: null, positionRank: null, round: null };
  });
  const back = (p) => p.status === 'returning';
  list.sort((a, b) => back(a) - back(b) || a.score - b.score || b.boardCount - a.boardCount || a.high - b.high || a.name.localeCompare(b.name));
  const seen = {};
  list.forEach((p, i) => {
    if (back(p)) return;
    p.rank = i + 1;
    p.positionRank = seen[p.position] = (seen[p.position] ?? 0) + 1;
    p.round = projectedRound(p.rank, roundEnds);
  });
  return list;
}

const VALUE = {
  rank: (p) => p.rank, name: (p) => p.name, school: (p) => p.school,
  position: (p) => POSITIONS.indexOf(p.position),
  height: (p) => p.measurements.height?.value, weight: (p) => p.measurements.weight?.value, forty: (p) => p.measurements.forty?.value,
};
/** Missing values stay at the bottom whichever way the list is sorted. */
export const compareBy = (key, dir) => (a, b) => {
  const x = VALUE[key](a), y = VALUE[key](b);
  if (x == null || y == null) return (x == null) - (y == null) || (a.rank ?? 1e9) - (b.rank ?? 1e9);
  return dir * (typeof x === 'string' ? x.localeCompare(y) : x - y) || (a.rank ?? 1e9) - (b.rank ?? 1e9);
};
export const matches = (p, query) => textMatch(query, p.name, p.school);
