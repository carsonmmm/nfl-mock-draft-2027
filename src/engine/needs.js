// Team needs from dated needs lists and from the roster itself. Lists from before this season never count.
import { POSITIONS, recent } from './board.js';

const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, OG: 2, C: 1, EDGE: 2, DT: 2, LB: 2, CB: 3, S: 2 };
const AGING = { QB: 36, RB: 28, WR: 31, TE: 32, OT: 33, OG: 33, C: 34, EDGE: 32, DT: 32, LB: 31, CB: 31, S: 31 };
const ROSTER = 0.35; // share of the need that comes from the roster, the rest is split between the lists
const clamp = (x) => Math.max(0, Math.min(10, x));

export const currentLists = (lists, day) => lists.filter((l) => recent(l, day));

/** What the roster itself says: { need, text }. A starter's need rises with a low rating, an ending contract or age. */
export function evidence(team, position, players, ratings, season) {
  const all = players.filter((p) => p.team === team && p.position === position).sort((a, b) => (ratings.get(b.id)?.rating ?? 0) - (ratings.get(a.id)?.rating ?? 0));
  const n = STARTERS[position], early = (p) => p.pick != null && p.exp != null;
  const settled = position === 'QB' && all.find((p) => early(p) && p.exp <= 2 && p.pick <= 40 && p.contract?.through > season);
  if (settled) return { need: 1, text: `${settled.name} was a top-40 pick within the last three drafts` };
  const spots = Array.from({ length: n }, (_, i) => {
    const p = all[i];
    if (!p) return { need: 10, text: 'No proven starter on the roster' };
    const rating = ratings.get(p.id)?.rating ?? 40, notes = [];
    let need = clamp(5 + (70 - rating) / 3);
    if (early(p) && p.exp <= 1 && p.pick <= 64) need = Math.min(need, 4); // still developing
    if (!p.contract || p.contract.through <= season) { need = clamp(Math.max(need, 5) + 2); notes.push(`contract ends after ${season}`); }
    const age = p.birthDate ? season - Number(p.birthDate.slice(0, 4)) : null;
    if (age >= AGING[position]) { need = clamp(need + 1.5); notes.push(`age ${age}`); }
    if (rating < 62 || !notes.length) notes.unshift(`rated ${rating}`);
    return { need, text: `${p.name}: ${notes.join(', ')}` };
  }).sort((a, b) => b.need - a.need);
  const mean = spots.reduce((t, s) => t + s.need, 0) / n;
  return { need: 0.5 * spots[0].need + 0.5 * mean, text: spots[0].text };
}

/** { needs, why } for one team. `ratings` maps player id to { rating }. */
export function teamNeeds(team, players, ratings, lists, season) {
  const needs = {}, why = {};
  for (const position of POSITIONS) {
    if (!STARTERS[position]) { // no list covers specialists, so only the contract counts
      const ends = !players.some((p) => p.team === team && p.position === position && p.contract?.through > season);
      needs[position] = ends ? 3 : 1;
      why[position] = ends ? 'Nobody is under contract for next season' : 'Under contract for next season';
      continue;
    }
    const own = evidence(team, position, players, ratings, season), said = lists.filter((l) => l.teams[team]);
    const listed = said.reduce((t, l) => t + (l.teams[team][position] ?? 1), 0) / (said.length || 1);
    needs[position] = Math.round((said.length ? ROSTER * own.need + (1 - ROSTER) * listed : own.need) * 10) / 10;
    const names = said.filter((l) => (l.teams[team][position] ?? 1) >= 5).map((l) => l.name);
    why[position] = `${names.length ? `Listed by ${names.join(' and ')}` : 'Not a listed need'}. ${own.text}`;
  }
  return { needs, why };
}
