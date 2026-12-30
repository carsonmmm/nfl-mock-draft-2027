// How an AI team picks. Higher score is better; see README "How AI teams pick".
import { drafted, isMine, onClock } from './draft.js';
import { step } from './trades.js';
import { choose as chooseFantasy, run } from './fantasy.js';

const SPECIALISTS = new Set(['K', 'P', 'LS']);
export const POSITION_VALUE = { QB: 1, EDGE: 1, OT: 1, CB: 0.8, WR: 0.8, DT: 0.3, S: -0.4, LB: -0.4, TE: -0.5, OG: -0.5, C: -0.5, RB: -0.6 };

export function hash(...parts) {
  let h = 2166136261;
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Repeatable bell-curve noise, capped so nothing absurd happens. */
function noise(...parts) {
  const u = Math.max(hash(...parts, 'a'), 1e-9), v = hash(...parts, 'b');
  return Math.max(-2, Math.min(2, Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)));
}

/** A recent top-40 pick, or a young starter under contract whom the team is not looking to replace. */
export function settledQB(team) {
  return (team.depth?.QB ?? []).some((q, i) => q.pick && q.pick <= 40 && ((q.exp != null && q.exp <= 1)
    || ((i === 0 || q.out) && q.exp != null && q.exp <= 4 && q.through >= 2027 && team.needs.QB <= 3)));
}

/** Team needs after the players it has already drafted: [{position, round}] */
export function needsNow(team, taken) {
  const needs = { ...team.needs };
  for (const { position, round } of taken) needs[position] *= round <= 2 ? 0.35 : round <= 4 ? 0.55 : 0.75;
  return needs;
}

// Average percentile of known tests against other prospects at the position. Null until there are test numbers.
const TESTS = { forty: -1, tenSplit: -1, vertical: 1, broad: 1, threeCone: -1, shuttle: -1 };
const cache = new WeakMap();
function athletic(board) {
  if (cache.has(board)) return cache.get(board);
  const groups = {}, out = new Map();
  const tested = board.filter((p) => Object.keys(TESTS).some((k) => p.measurements[k]));
  for (const p of tested) for (const k in TESTS) if (p.measurements[k]) ((groups[p.position] ??= {})[k] ??= []).push(p.measurements[k].value * TESTS[k]);
  for (const p of tested) {
    const pct = Object.keys(TESTS).filter((k) => p.measurements[k]).map((k) => {
      const all = groups[p.position][k];
      return all.filter((v) => v < p.measurements[k].value * TESTS[k]).length / Math.max(1, all.length - 1);
    });
    out.set(p.id, pct.reduce((a, b) => a + b, 0) / pct.length);
  }
  cache.set(board, out);
  return out;
}

const indexes = new WeakMap();
const indexed = (board) => { if (!indexes.has(board)) indexes.set(board, new Map(board.map((p) => [p.id, p]))); return indexes.get(board); };
const takenBy = (d, team, byId) => d.picks.flatMap((x, i) => (d.slots[i].owner === team ? [{ position: byId.get(x.prospect).position, round: d.slots[i].round }] : []));
export const needsFor = (d, team, board) => needsNow(team, takenBy(d, team.id, indexed(board)));

// How far the league as a whole differs from the public boards on each player. The sizes are fitted to real drafts; see README.
const LEAGUE = { spread: 0.48, fallChance: 0.1, fall: 1.2 }, OWN_VIEW = 0.35, MOMENT = 0.5;
const views = new WeakMap();
/** Each prospect's place on the league's own board, which stays the same for a whole draft. */
function leagueView(board, seed) {
  const last = views.get(board);
  if (last?.seed === seed) return last.view;
  const view = new Map();
  for (const { id, rank } of board) if (rank) {
    const drop = hash(seed, 'fall', id) < LEAGUE.fallChance * (1 - Math.exp(-rank / 15)) ? LEAGUE.fall * hash(seed, 'how far', id) : 0;
    view.set(id, rank * Math.exp(LEAGUE.spread * (1 - Math.exp(-(rank + 5) / 8)) * noise(seed, 'league', id) + drop)); // top prospects move least
  }
  views.set(board, { seed, view });
  return view;
}

// Chance that a pick in each round goes to a kicker, punter or long snapper, and how those split, from the drafts of 2017 to 2026.
const SPECIAL_RATE = { 4: 0.016, 5: 0.025, 6: 0.033, 7: 0.043 }, SPECIAL_SPLIT = [['K', 0.44], ['P', 0.86], ['LS', 1]];
function specialist(d, slot, team, needs, open) {
  const pick = hash(d.seed, 'which specialist', slot.id), pos = SPECIAL_SPLIT.find(([, upTo]) => pick < upTo)[0];
  if (hash(d.seed, 'specialist', slot.id) >= (SPECIAL_RATE[slot.round] ?? 0) * (needs[pos] >= 3 ? 1.7 : 0.65)) return null;
  const view = (p) => p.rank * Math.exp(OWN_VIEW * noise(d.seed, team.id, p.id));
  return open.filter((p) => p.position === pos).sort((a, b) => view(a) - view(b))[0] ?? null;
}

/** The prospect the team on the clock would take. */
export function choose(d, ctx) {
  if (d.mode === 'fantasy') return chooseFantasy(d, ctx);
  const { board, teamById } = ctx;
  const slot = onClock(d), team = teamById.get(slot.owner), g = team.tendencies, gone = drafted(d);
  const byId = indexed(board), n = slot.overall;
  const taken = takenBy(d, team.id, byId);
  const needs = needsNow(team, taken), settled = settledQB(team), traits = athletic(board);
  const has = (pos) => taken.some((t) => t.position === pos);
  const limit = n * 1.6 + 20, league = leagueView(board, d.seed); // the limit is the furthest reach any team will make
  if (slot.round >= 4 && !isMine(d, slot)) {
    const p = specialist(d, slot, team, needs, board.filter((x) => x.rank && SPECIALISTS.has(x.position) && !gone.has(x.id) && !has(x.position)));
    if (p) return p;
  }

  let best = null, bestScore = -Infinity, fallback = null;
  for (const p of board) {
    if (!p.rank || gone.has(p.id) || SPECIALISTS.has(p.position)) continue;
    fallback ??= p;
    if (p.rank > limit && best) break;
    const qb = p.position === 'QB';
    if (qb && has('QB')) continue;
    if (qb && settled && slot.round <= 5) continue;
    const opinion = league.get(p.id) * Math.exp(OWN_VIEW * noise(d.seed, team.id, p.id)) + 4;
    let score = -10 * Math.log(opinion) + (needs[p.position] - 4) * 0.55 * (1.5 - g.bpa / 10);
    score += POSITION_VALUE[p.position] * (0.4 + g.premium / 10);
    if (qb) score += needs.QB >= 6 ? g.qbReach * 0.5 : needs.QB < 4 ? -8 : -2;
    if (traits.has(p.id)) score += (g.traits - 5) * 0.4 * (traits.get(p.id) - 0.5) * 2;
    score += MOMENT * noise(d.seed, n, p.id);
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return best ?? fallback;
}

/** Runs AI picks and trades until one of my teams is on the clock or the draft ends. */
export function advance(d, ctx) {
  if (d.mode === 'fantasy') return run(d, ctx, (x) => !isMine(x, onClock(x)));
  while (onClock(d) && !isMine(d, onClock(d))) d = step(d, ctx);
  return d;
}
