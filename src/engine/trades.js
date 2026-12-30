// Trade values, AI decisions and offers. A trade is { a, b, gives, gets }: team a sends `gives` to b and receives `gets`.
// An asset is { type: 'pick' | 'player', id }. Values are points on the draft's chosen chart.
import { choose, hash, needsFor, settledQB } from './ai.js';
import { drafted, isMine, makePick, onClock } from './draft.js';
import * as F from './fantasy.js';
import { STARTERS, teamsNow } from './roster.js';

export const FREQUENCY = { few: 'Few', normal: 'Normal', many: 'Many' };
// Normal gives about 34 trades a draft, 6 of them in round 1, like the real drafts of 2017 to 2025.
const AI_RATE = { few: 0.1, normal: 0.24, many: 0.4 }, OFFER_RATE = { few: 0.12, normal: 0.3, many: 0.6 };
const ROUND_NAME = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const same = (x) => (y) => x.type === y.type && x.id === y.id;
const chartOf = (ctx, id) => ctx.charts.find((c) => c.id === id);

export const pickValue = (overall, chart) => chart.values[Math.min(overall, chart.values.length) - 1];

// ---- Player value ----
// Ages when players at a position usually start to decline.
const PRIME = { QB: 33, RB: 25, WR: 28, TE: 29, OT: 31, OG: 30, C: 31, EDGE: 29, DT: 29, LB: 28, CB: 28, S: 28, K: 40, P: 40, LS: 40 };
const POSITION = { QB: 0.1, RB: -0.1, TE: -0.03, OG: -0.08, C: -0.08, LB: -0.06, S: -0.05, K: -0.3, P: -0.3, LS: -0.5 };
// With ratings, every position has stars rated in the 90s, so the market difference has to come from here.
const RATED = { QB: 0.1, WR: 0, OT: 0, EDGE: 0, CB: -0.05, DT: -0.05, TE: -0.12, S: -0.2, LB: -0.22, RB: -0.22, C: -0.28, OG: -0.26, K: -0.6, P: -0.6, LS: -0.8 };
const markets = new WeakMap();
/** Average of the five best-paid players at each position. */
function market(playerById) {
  if (!markets.has(playerById)) {
    const by = {};
    for (const p of playerById.values()) if (p.contract) (by[p.position] ??= []).push(p.contract.apy);
    markets.set(playerById, Object.fromEntries(Object.entries(by).map(([k, v]) => { const top = v.sort((a, b) => b - a).slice(0, 5); return [k, sum(top, (x) => x) / top.length]; })));
  }
  return markets.get(playerById);
}

/** Estimated trade value from pay or draft position, playing time, age, position and years left. Uses the rating when there is one. */
export function playerValue(p, ctx, chartId) {
  const c = p.contract, left = c ? c.through - ctx.season : 0, chart = chartOf(ctx, chartId);
  if (left < 1) return 0;
  const rookie = p.pick && p.exp != null && p.exp <= 4 && c.signed === ctx.season - p.exp;
  const age = p.birthDate ? ctx.season + 1 - Number(p.birthDate.slice(0, 4)) : null;
  let s;
  const drafted = rookie ? 1 - 0.125 * Math.log(p.pick) - 0.03 * p.exp : null;
  if (p.rating != null) {
    s = 0.33 + (p.rating - 70) * 0.0255 + RATED[p.position];
    // A young player with little proof yet still carries his draft value. Expensive veterans are worth a little less than cheap ones.
    if (rookie && (p.low || p.exp <= 1)) { const d = drafted - 0.05 + (POSITION[p.position] ?? 0) * 0.5; s = Math.max(s, p.exp ? 0.6 * d + 0.4 * s : d); }
    if (!rookie) s += 0.1 * (0.4 - Math.min(1, c.apy / market(ctx.playerById)[p.position]));
  } else if (rookie) s = drafted;
  else s = 0.2 + 0.65 * Math.min(1.1, c.apy / market(ctx.playerById)[p.position]) ** 1.5;
  if (p.rating == null) s += (POSITION[p.position] ?? 0) * (rookie ? 0.5 : 1); // draft position already reflects some of this
  if (age != null) s += age <= 24 ? 0.03 : -0.035 * Math.max(0, age - PRIME[p.position]);
  if (p.snaps != null) s += p.snaps >= 0.75 ? 0.05 : p.snaps < 0.35 ? (p.exp === 0 ? -0.04 : -0.12) : 0;
  if (p.snaps == null && p.exp !== 0) s -= 0.08;
  const years = left + (rookie && p.pick <= 32 ? 1 : 0); // teams hold a fifth-year option on first-round picks
  s += years === 1 ? -0.07 : years === 2 ? -0.02 : 0;
  if (p.reserve) s -= 0.04;
  if (p.rating >= 55 && p.snaps >= 0.5) s = Math.max(s, 0.31); // a regular is worth at least a late pick
  if (s < 0.3) return 0;
  if (s >= 1) return pickValue(1, chart) * (1 + (s - 1) * 3);
  const n = Math.exp((1 - s) / 0.125), lo = Math.floor(n);
  return pickValue(lo, chart) + (pickValue(lo + 1, chart) - pickValue(lo, chart)) * (n - lo);
}

// ---- Assets ----
const findPick = (d, id) => d.slots.find((s) => s.id === id) ?? d.later.find((s) => s.id === id);

/** A next-year pick counts as a middle pick one round later. A next-year seventh counts half of the last pick. */
export function assetValue(a, d, ctx) {
  if (d.mode === 'fantasy') return F.assetValue(a, d, ctx);
  if (a.type === 'player') return playerValue(ctx.playerById.get(a.id), ctx, d.config.chart);
  const p = findPick(d, a.id), chart = chartOf(ctx, d.config.chart);
  if (p.overall) return pickValue(p.overall, chart);
  return p.round < 7 ? pickValue(p.round * 32 + 16, chart) : chart.values.at(-1) / 2;
}

const holder = (id, d, ctx) => {
  for (let i = d.trades.length - 1; i >= 0; i--) {
    const t = d.trades[i], x = same({ type: 'player', id });
    if (t.gives.some(x)) return t.b;
    if (t.gets.some(x)) return t.a;
  }
  return ctx.playerById.get(id)?.team;
};

/** Players a team can trade: under contract for next season and with some trade value. Best first. */
export function tradeable(team, d, ctx) {
  if (d.mode === 'fantasy') return F.tradeable(team, d, ctx);
  return [...ctx.playerById.values()].filter((p) => p.contract?.through > ctx.season && holder(p.id, d, ctx) === team)
    .map((p) => [p, playerValue(p, ctx, d.config.chart)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([p]) => p);
}

export const picksOf = (d, team) => [...d.slots.slice(d.picks.length), ...d.later].filter((s) => s.owner === team);
export const assetsOf = (d, team, ctx) => [...picksOf(d, team).map((s) => ({ type: 'pick', id: s.id })), ...tradeable(team, d, ctx).map((p) => ({ type: 'player', id: p.id }))];
const owns = (d, team, a, ctx) => (a.type === 'player' ? holder(a.id, d, ctx) === team && ctx.playerById.get(a.id).contract?.through > ctx.season : picksOf(d, team).some((s) => s.id === a.id));

export function trade(d, { a, b, gives, gets, target = null }, ctx) {
  if (d.mode === 'fantasy') return F.trade(d, { a, b, gives, gets, target }, ctx);
  if (a === b || !gives.length || !gets.length) throw new Error('A trade needs two teams and something from each');
  for (const [team, list] of [[a, gives], [b, gets]]) {
    if (new Set(list.map((x) => x.type + x.id)).size !== list.length) throw new Error('The same item is listed twice');
    for (const x of list) if (!owns(d, team, x, ctx)) throw new Error(`${team} does not own that ${x.type}`);
  }
  const to = new Map([...gives.map((x) => [x, b]), ...gets.map((x) => [x, a])].filter(([x]) => x.type === 'pick').map(([x, t]) => [x.id, t]));
  const move = (s) => (to.has(s.id) ? { ...s, owner: to.get(s.id) } : s);
  return { ...d, slots: d.slots.map(move), later: d.later.map(move), trades: [...d.trades, { at: d.picks.length, a, b, gives, gets, target }] };
}

// ---- AI decisions ----
/** What a package is worth to the team receiving it. Small pieces next to a big one count for less. */
function packageValue(values, top) {
  return sum([...values].sort((x, y) => y - x).map((v, i) => v * Math.max(0.5, 1 - i * 0.08) * (v < top * 0.08 ? 0.3 : v < top * 0.16 ? 0.6 : 1)), (v) => v);
}

export function describe(points, chart) {
  const size = chart.values.findIndex((v) => v <= points);
  if (points >= chart.values[0]) return 'more than the first overall pick';
  if (size < 0 || size >= 224) return 'a late seventh-round pick';
  const at = size % 32;
  return `${size < 11 ? 'an early' : at < 11 ? 'an early' : at < 22 ? 'a mid' : 'a late'} ${ROUND_NAME[Math.floor(size / 32)]}-round pick`.replace('mid ', 'mid-');
}

/** Whether AI team `who` accepts. Returns { ok, reason, short } where short is the missing value in chart points. */
export function evaluate(d, offer, who, ctx) {
  if (d.mode === 'fantasy') return F.evaluate(d, offer, who, ctx);
  const teams = teamsNow(ctx, d), team = teams.get(who), g = team.tendencies, name = team.nickname, chart = chartOf(ctx, d.config.chart);
  const [out, into] = offer.a === who ? [offer.gives, offer.gets] : [offer.gets, offer.gives];
  const no = (text, short = null) => ({ ok: false, reason: `${name} decline: ${text}`, short });
  if (!out.length || !into.length) return no('both teams need to send something.');
  for (const x of out) {
    if (x.type === 'pick' && d.trades.some((t) => (t.a === who ? t.gets : t.b === who ? t.gives : []).some(same(x)))) return no('they just traded for that pick and want to keep it.');
    if (x.type === 'player') {
      const p = ctx.playerById.get(x.id), i = team.depth.QB.findIndex((q) => q.id === x.id);
      if (p.position === 'QB' && i >= 0 && ((i === 0 && team.needs.QB <= 3.5) || (p.pick <= 40 && settledQB({ ...team, depth: { QB: [team.depth.QB[i]] } })))) return no(`they are not trading ${p.name}, their quarterback.`);
    }
  }
  const needs = needsFor(d, team, ctx.board);
  const price = (x) => {
    const v = assetValue(x, d, ctx);
    if (x.type !== 'player') return v;
    const p = ctx.playerById.get(x.id), spot = team.depth[p.position].findIndex((y) => y.id === p.id);
    return v * (spot >= 0 && spot < STARTERS[p.position] ? 1.12 : 0.95);
  };
  const gain = (x) => assetValue(x, d, ctx) * (x.type === 'player' ? Math.min(1.1, 0.7 + 0.05 * needs[ctx.playerById.get(x.id).position]) : 1);
  const asked = out.map(price), got = into.map(gain), top = Math.max(...asked);

  const first = (list) => Math.min(...list.filter((x) => x.type === 'pick').map((x) => findPick(d, x.id).overall ?? 999), 999);
  const slot = onClock(d), players = [...out, ...into].some((x) => x.type === 'player');
  let margin = 0.03;
  if (first(out) < first(into)) margin += (5 - g.tradeDown) * 0.012; else margin += (5 - g.tradeUp) * 0.012;
  if (players) margin += (5 - g.dealing) * 0.01;
  if (slot && out.some((x) => x.id === slot.id)) {
    // Harder to move off the pick when a player they rate far above the spot is there.
    const wish = choose({ ...d, slots: d.slots.map((s) => (s.id === slot.id ? { ...s, owner: who } : s)) }, { ...ctx, teamById: teams });
    if (wish && slot.overall - wish.rank >= 5) margin += 0.1;
  }
  const required = sum(asked, (v) => v) * (1 + Math.max(0, margin)), value = packageValue(got, top), short = required - value;
  if (Math.max(...got) < top * 0.3) return no(`they want at least one strong piece back, worth about ${describe(top * 0.4, chart)} or better.`, Math.max(short, top * 0.4));
  if (short > 0.5) return no(`they would need about ${describe(short, chart)} more.`, short);
  return { ok: true, reason: `${name} accept.`, short: 0 };
}

/** The smallest change that would make AI team `who` say yes, or null. */
export function counterOffer(d, offer, who, ctx) {
  if (d.mode === 'fantasy') return F.counterOffer(d, offer, who, ctx);
  const other = offer.a === who ? offer.b : offer.a, theirs = offer.a === who ? 'gets' : 'gives', ours = offer.a === who ? 'gives' : 'gets';
  const spare = assetsOf(d, other, ctx).filter((x) => !offer[theirs].some(same(x))).map((x) => [x, assetValue(x, d, ctx)]).sort((x, y) => x[1] - y[1]);
  const works = (o) => evaluate(d, o, who, ctx).ok, add = (...x) => ({ ...offer, [theirs]: [...offer[theirs], ...x] });
  const short = evaluate(d, offer, who, ctx).short;
  if (short == null) return null;
  const near = spare.filter(([, v]) => v >= short * 0.9 && v <= short * 2.2 + 60);
  for (const [x] of [...near.filter(([x]) => x.type === 'pick'), ...near.filter(([x]) => x.type === 'player')].slice(0, 24)) if (works(add(x))) return add(x);
  const picks = spare.filter(([x, v]) => x.type === 'pick' && v < short), pairs = [];
  for (let i = 0; i < picks.length; i++) for (let j = i + 1; j < picks.length; j++) pairs.push([picks[i][1] + picks[j][1], picks[i][0], picks[j][0]]);
  for (const [, x, y] of pairs.filter(([v]) => v >= short && v <= short * 1.9).sort((x, y) => x[0] - y[0]).slice(0, 24)) if (works(add(x, y))) return add(x, y);
  // Otherwise ask to keep one of the smaller things they were sending.
  if (offer[ours].length > 1) {
    for (const x of [...offer[ours]].sort((p, q) => assetValue(p, d, ctx) - assetValue(q, d, ctx)).slice(0, -1)) {
      const o = { ...offer, [ours]: offer[ours].filter((y) => !same(x)(y)) };
      if (works(o)) return o;
    }
  }
  return null;
}

// ---- Offers to move up ----
/** What `buyer` would send for the pick on the clock, if a player they want is unlikely to last. */
function moveUp(d, buyer, slot, ctx) {
  const own = d.slots.find((s) => s.owner === buyer && s.overall > slot.overall);
  if (!own || own.overall - slot.overall < 2 || own.overall - slot.overall > 10 + slot.overall * 0.4) return null;
  const team = ctx.teamById.get(buyer), want = choose({ ...d, slots: d.slots.map((s) => (s.id === slot.id ? { ...s, owner: buyer } : s)) }, ctx);
  if (!want || want.rank > own.overall - 2 || want.rank > slot.overall + 14 || needsFor(d, team, ctx.board)[want.position] < 5) return null;
  if (d.trades.some((t) => (t.a === buyer ? t.gets : t.b === buyer ? t.gives : []).some((x) => x.id === own.id))) return null;
  const chart = chartOf(ctx, d.config.chart), price = pickValue(slot.overall, chart) * (0.99 + 0.012 * team.tendencies.tradeUp), main = pickValue(own.overall, chart);
  const extras = picksOf(d, buyer).filter((s) => s.id !== own.id && (s.overall ?? 999) > own.overall).map((s) => ({ type: 'pick', id: s.id })).map((x) => [x, assetValue(x, d, ctx)]).sort((a, b) => a[1] - b[1]);
  const total = (list) => packageValue([main, ...list.map((x) => x[1])], pickValue(slot.overall, chart));
  const good = (list) => total(list) >= price && main + sum(list, (x) => x[1]) <= price * 1.2;
  let best = extras.map((x) => [x]).find(good) ?? null;
  if (!best) {
    let low = Infinity;
    for (let i = 0; i < extras.length; i++) for (let j = i + 1; j < extras.length; j++) { const l = [extras[i], extras[j]], t = total(l); if (good(l) && t < low) { best = l; low = t; } }
  }
  if (!best && total([]) >= price) best = [];
  return best && { a: buyer, b: slot.owner, gives: [{ type: 'pick', id: own.id }, ...best.map(([x]) => x)], gets: [{ type: 'pick', id: slot.id }], target: want.id };
}

/** Every team with a real interest in moving up to my pick. */
export function findOffers(d, ctx, limit = 5) {
  if (d.mode === 'fantasy') return F.findOffers(d, ctx, limit);
  const slot = onClock(d);
  if (!slot || !isMine(d, slot) || d.config.trades === 'off') return [];
  const now = { ...ctx, teamById: teamsNow(ctx, d) };
  return buyers(d, slot).map((t) => moveUp(d, t, slot, now)).filter(Boolean)
    .sort((x, y) => sum(y.gives, (a) => assetValue(a, d, ctx)) - sum(x.gives, (a) => assetValue(a, d, ctx))).slice(0, limit);
}
const buyers = (d, slot) => [...new Set(d.slots.slice(d.picks.length + 1).map((s) => s.owner))].filter((t) => t !== slot.owner && !d.config.teams.includes(t));

/** Offers AI teams bring to me without being asked. */
export const incomingOffers = (d, ctx) => (d.mode === 'fantasy' ? F.incomingOffers(d, ctx) : findOffers(d, ctx).filter((o) => hash(d.seed, 'offer', onClock(d).id, o.a) < OFFER_RATE[d.config.trades]).slice(0, 2));

/** A trade between two AI teams for the pick on the clock, or null. */
function aiTrade(d, ctx) {
  const slot = onClock(d), rate = AI_RATE[d.config.trades];
  if (!rate || d.trades.some((t) => t.at === d.picks.length) || hash(d.seed, 'ai-trade', slot.id) > rate * (slot.round === 1 ? 1.4 : 1.2)) return null;
  const order = buyers(d, slot).map((t) => [hash(d.seed, 'buyer', slot.id, t), t]).sort((x, y) => x[0] - y[0]).slice(0, 12);
  for (const [, t] of order) { const o = moveUp(d, t, slot, ctx); if (o && evaluate(d, o, slot.owner, ctx).ok) return o; }
  return null;
}

/** One AI action: a trade for the current pick, or the pick itself. */
export function step(d, ctx) {
  if (d.mode === 'fantasy') return F.step(d, ctx);
  const now = { ...ctx, teamById: teamsNow(ctx, d) }, deal = d.config.trades !== 'off' && ctx.charts && aiTrade(d, ctx);
  return deal ? trade(d, deal, ctx) : makePick(d, choose(d, now).id);
}

/** Real 2027 cap change in millions. Dead money is null when any player's bonus schedule is not fully known. */
export function capEffect(players) {
  const missing = players.filter((p) => p.contract.dead2027 == null).map((p) => p.name), t = (k) => sum(players, (p) => p.contract[k]);
  return missing.length ? { dead: null, oldTeam: null, newTeam: null, missing } : { dead: t('dead2027'), oldTeam: t('dead2027') - t('cap2027'), newTeam: t('newTeamCap2027'), missing };
}
