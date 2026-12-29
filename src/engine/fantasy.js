// Fantasy Draft: all 32 teams rebuild from one pool. It shares its state shape with the real draft (see draft.js), plus mode: 'fantasy'.
// A drafted player belongs to the team that owned the slot, then moves with trades.
import { hash, POSITION_VALUE } from './ai.js';
import { drafted, isMine, makePick, onClock } from './draft.js';
import { STARTERS } from './roster.js';

export const CAP = 301.2; // 2026 salary cap per team, in millions
export const FULL = { QB: 'quarterback', RB: 'running back', WR: 'wide receiver', TE: 'tight end', OT: 'offensive tackle', OG: 'guard', C: 'center', EDGE: 'edge rusher', DT: 'defensive tackle', LB: 'linebacker', CB: 'cornerback', S: 'safety', K: 'kicker', P: 'punter', LS: 'long snapper' };
const POS = Object.keys(STARTERS), SPECIAL = new Set(['K', 'P', 'LS']);
const MAX = { QB: 3, RB: 5, WR: 7, TE: 4, OT: 6, OG: 5, C: 3, EDGE: 7, DT: 7, LB: 7, CB: 7, S: 6, K: 1, P: 1, LS: 1 };
const DEPTH = ['CB', 'EDGE', 'DT', 'OT', 'WR', 'LB', 'S', 'QB', 'RB', 'OG', 'TE', 'EDGE', 'CB', 'DT', 'WR', 'LB', 'S', 'OT', 'RB', 'TE', 'OG'];
const memo = new Map();

/** How many players of each position a roster of `n` must have and may have. */
export function rules(n) {
  if (memo.has(n)) return memo.get(n);
  const need = Object.fromEntries(POS.map((p) => [p, 0])), full = n >= 25, base = POS.filter((p) => !SPECIAL.has(p));
  if (n >= 22) for (const p of base) need[p] = STARTERS[p];
  if (full) { for (const p of SPECIAL) need[p] = 1; for (const p of DEPTH.slice(0, Math.floor((n - 25) * 0.75))) need[p]++; }
  const free = Math.max(0, n - 22);
  const max = Object.fromEntries(POS.map((p) => [p, SPECIAL.has(p) ? (full ? 1 : 0) : Math.min(MAX[p], STARTERS[p] + free)]));
  memo.set(n, { need, max });
  return memo.get(n);
}

export function createFantasy({ order, seed, config }) {
  const slots = [];
  for (let r = 1; r <= config.rounds; r++) (r % 2 ? order : [...order].reverse()).forEach((t, i) => slots.push({ id: `f${slots.length + 1}`, round: r, overall: slots.length + 1, pickInRound: i + 1, original: t, owner: t }));
  return { version: 2, mode: 'fantasy', seed, config, picks: [], trades: [], slots, later: [] };
}

// ---- Pool ----
const WEIGHT = { QB: 1.6, EDGE: 1.2, OT: 1.15, WR: 1.15, CB: 1.1, DT: 1, S: 0.85, LB: 0.85, TE: 0.85, RB: 0.85, OG: 0.8, C: 0.75, K: 0.12, P: 0.12, LS: 0.05 };
const PEAK = { QB: 32, RB: 26, K: 38, P: 38, LS: 38 };

/** Draftable players, best first. `value` is points above a replacement-level player, by position and age. */
export function buildPool({ players, ratings, teamById, season, prospects = null }) {
  const list = players.map((p) => { const r = ratings.get(p.id); return { ...p, rating: r.rating, low: r.low, edited: r.edited, school: teamById.get(p.team)?.nickname ?? p.team }; });
  // Prospects have no NFL record, so their rating is only a guide taken from the consensus rank.
  for (const p of prospects ?? []) if (p.rank) list.push({ ...p, prospect: true, prospectRank: p.rank, rating: Math.round(78 - 3.6 * Math.log(p.rank)), low: true, contract: null, injury: null });
  const floor = {};
  for (const pos of POS) { const l = list.filter((p) => p.position === pos).map((p) => p.rating).sort((a, b) => b - a); floor[pos] = l[Math.min(l.length - 1, Math.round(STARTERS[pos] * 32 * 1.25))] ?? 50; }
  for (const p of list) {
    p.age = p.birthDate ? season - Number(p.birthDate.slice(0, 4)) : null;
    const age = p.age ?? 25;
    p.value = WEIGHT[p.position] * (p.rating - floor[p.position]) + (SPECIAL.has(p.position) ? 0 : Math.max(-9, Math.min(2.5, ((PEAK[p.position] ?? 29) - age) * (age > (PEAK[p.position] ?? 29) ? 1.1 : 0.4)))) - (p.injury && p.injury.status !== 'Questionable' ? 1 : 0);
  }
  list.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  const at = {};
  list.forEach((p, i) => { p.rank = i + 1; p.positionRank = at[p.position] = (at[p.position] ?? 0) + 1; });
  return list;
}

// ---- Rosters ----
const cost = (p) => p.contract?.cap2026 ?? 0;
const cache = new WeakMap();
/** Map of team to { players, by, cap, left }: ids, count by position, 2026 cap hits and picks still to make. */
export function rosters(d, ctx) {
  const hit = cache.get(d);
  if (hit?.ctx === ctx.playerById) return hit.out;
  const holder = new Map(d.picks.map((x, i) => [x.prospect, d.slots[i].owner]));
  for (const t of d.trades) { for (const a of t.gives) if (a.type === 'player') holder.set(a.id, t.b); for (const a of t.gets) if (a.type === 'player') holder.set(a.id, t.a); }
  const out = new Map([...ctx.teamById.keys()].map((t) => [t, { players: [], by: Object.fromEntries(POS.map((p) => [p, 0])), cap: 0, left: 0 }]));
  for (const [id, t] of holder) { const r = out.get(t), p = ctx.playerById.get(id); r.players.push(id); r.by[p.position]++; r.cap += cost(p); }
  for (let i = d.picks.length; i < d.slots.length; i++) out.get(d.slots[i].owner).left++;
  cache.set(d, { ctx: ctx.playerById, out });
  return out;
}

/** A team's players by position, best first. */
export const depthOf = (d, team, ctx) => Object.fromEntries(POS.map((pos) => [pos, tradeable(team, d, ctx).filter((p) => p.position === pos).sort((a, b) => b.rating - a.rating || a.rank - b.rank)]));
const short = (by, need) => POS.reduce((n, p) => n + Math.max(0, need[p] - by[p]), 0);
const RESERVE = 1.4; // millions kept back for each roster spot still to fill
const list = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l.at(-1) : l[0]);

const supplies = new WeakMap();
/** Players left at each position, and how many teams still must have. */
function supply(d, ctx) {
  const hit = supplies.get(d);
  if (hit?.board === ctx.board) return hit;
  const gone = drafted(d), left = Object.fromEntries(POS.map((p) => [p, 0])), wanted = { ...left }, { need } = rules(d.config.rounds);
  for (const p of ctx.board) if (!gone.has(p.id) && (!d.config.cap || p.contract)) left[p.position]++;
  for (const r of rosters(d, ctx).values()) for (const p of POS) wanted[p] += Math.max(0, need[p] - r.by[p]);
  const out = { board: ctx.board, gone, left, wanted };
  supplies.set(d, out);
  return out;
}

/** Why the team on the clock may not add this position, or null. */
function positionBlock(d, pos, ctx) {
  const r = rosters(d, ctx).get(onClock(d).owner), { need, max } = rules(d.config.rounds), s = supply(d, ctx);
  if (r.by[pos] >= max[pos]) return max[pos] ? `This roster already has ${r.by[pos]} at ${FULL[pos]}, the most allowed in a ${d.config.rounds}-round draft.` : `A ${d.config.rounds}-round draft has no roster spot for a ${FULL[pos]}.`;
  if (r.by[pos] >= need[pos]) {
    if (short(r.by, need) > r.left - 1) return `The remaining picks are needed for ${list(POS.filter((p) => need[p] > r.by[p]).map((p) => FULL[p]))}.`;
    if (s.left[pos] - 1 < s.wanted[pos]) return `Only enough at ${FULL[pos]} are left for teams that still need one.`;
  }
  return null;
}
/** Why the team on the clock may not draft this player, or null. */
export function blocked(d, p, ctx) {
  const why = positionBlock(d, p.position, ctx);
  if (why || !d.config.cap) return why;
  if (!p.contract) return 'No contract is available for this player, so he cannot be drafted with the salary cap on.';
  const r = rosters(d, ctx).get(onClock(d).owner), room = CAP - r.cap - (r.left - 1) * RESERVE;
  return cost(p) > room && cost(p) > RESERVE ? `His $${cost(p).toFixed(1)}M cap hit does not fit. This team can spend up to $${Math.max(0, room).toFixed(1)}M on this pick.` : null;
}

// ---- AI picks ----
const noise = (...x) => (hash(...x, 'a') + hash(...x, 'b') + hash(...x, 'c') - 1.5) * 2; // -3 to 3, mostly within 1

export function choose(d, ctx) {
  const slot = onClock(d), team = ctx.teamById.get(slot.owner), g = team.tendencies, r = rosters(d, ctx).get(slot.owner), { need } = rules(d.config.rounds);
  const { gone } = supply(d, ctx), open = {}, seen = {};
  const forced = short(r.by, need) >= r.left;
  // Kickers, punters and long snappers wait for the last six rounds unless nothing else is missing.
  const late = slot.round > d.config.rounds - 6 || (forced && POS.every((p) => SPECIAL.has(p) || r.by[p] >= need[p]));
  let todo = 0;
  for (const p of POS) if ((late || !SPECIAL.has(p)) && !positionBlock(d, p, ctx)) { open[p] = true; seen[p] = 0; todo++; }
  // The cap room is the same for every player, so work it out once.
  const room = CAP - r.cap - (r.left - 1) * RESERVE;
  let best = null, top = -Infinity, cheap = null;
  for (const p of ctx.board) {
    if (!open[p.position] || gone.has(p.id)) continue;
    if (d.config.cap) {
      if (!p.contract) continue;
      if (!cheap || cost(p) < cost(cheap)) cheap = p;
      if (cost(p) > room && cost(p) > RESERVE) continue;
    }
    const h = r.by[p.position], s = STARTERS[p.position], qb = p.position === 'QB';
    const extra = h < s ? 0 : h < need[p.position] ? (qb ? 26 : 8 + 3 * (h - s)) : (qb ? 45 : 16 + 4 * (h - need[p.position]));
    let score = p.value - extra * (1.3 - g.bpa * 0.06) + (SPECIAL.has(p.position) ? 0 : (POSITION_VALUE[p.position] ?? 0) * (g.premium - 5) * 0.3) - (d.config.cap ? cost(p) * 0.3 : 0);
    // Noise adds at most 7.2, so players further behind than that are skipped.
    if (score + 7.2 >= top) score += 1.6 * noise(d.seed, team.id, p.id) + 0.8 * noise(d.seed, slot.id, p.id);
    if (score > top) { best = p; top = score; }
    if (++seen[p.position] >= 14 && !d.config.cap && --todo === 0) break;
    if (seen[p.position] >= (d.config.cap ? 60 : 14)) open[p.position] = false;
  }
  return best ?? cheap;
}

/** Runs AI picks and trades for as long as `go` says. */
export function run(d, ctx, go) {
  const first = d;
  while (onClock(d) && go(d)) d = step(d, ctx, d !== first);
  return d;
}
/** Finishes the whole draft, my teams included. */
export const complete = (d, ctx) => run(d, ctx, () => true);

/** Moves the worked-out rosters from `d` to the draft after `p` is picked, instead of rebuilding them. Only for drafts nobody else holds. */
function carry(d, next, p) {
  const r = cache.get(d), s = supplies.get(d), slot = onClock(d);
  if (!r || !s) return;
  const t = r.out.get(slot.owner), { need } = rules(d.config.rounds);
  t.players.push(p.id); t.cap += cost(p); t.left--;
  if (t.by[p.position]++ < need[p.position]) s.wanted[p.position]--;
  s.left[p.position]--; s.gone.add(p.id);
  cache.delete(d); supplies.delete(d); cache.set(next, r); supplies.set(next, s);
}

// ---- Trades ----
// The published charts stop at pick 256, so this mode uses its own curve for both draft slots and players (by pool rank).
export const slotValue = (n) => 3000 / (1 + n / 40) ** 1.3;
const RATE = { few: 0.012, normal: 0.03, many: 0.06 }, OFFER = { few: 0.12, normal: 0.3, many: 0.6 };
const same = (x) => (y) => x.type === y.type && x.id === y.id;
const sum = (l, f = (v) => v) => l.reduce((s, x) => s + f(x), 0);
export const assetValue = (a, d, ctx) => slotValue(a.type === 'player' ? ctx.playerById.get(a.id).rank : Number(a.id.slice(1)));
export const tradeable = (team, d, ctx) => rosters(d, ctx).get(team).players.map((id) => ctx.playerById.get(id)).sort((a, b) => a.rank - b.rank);
const slotsOf = (d, team) => d.slots.slice(d.picks.length).filter((s) => s.owner === team);
const pick = (s) => ({ type: 'pick', id: s.id });
const around = (v) => { let n = 1; while (n < 1696 && slotValue(n) > v) n++; return `a pick around number ${n}`; };

/** Why `team` could not finish a legal roster after sending `out` and receiving `into`, or null. */
function unfinishable(d, team, out, into, ctx) {
  const r = rosters(d, ctx).get(team), by = { ...r.by }, { need, max } = rules(d.config.rounds), who = (l) => l.filter((a) => a.type === 'player').map((a) => ctx.playerById.get(a.id));
  for (const p of who(out)) by[p.position]--;
  for (const p of who(into)) by[p.position]++;
  const left = r.left - sum(out, (a) => a.type === 'pick') + sum(into, (a) => a.type === 'pick'), over = POS.find((p) => by[p] > max[p]);
  if (over) return `no room for another ${FULL[over]}`;
  if (short(by, need) > left) return 'not enough picks left to fill the roster';
  // Scarce positions: enough players must be left for every team.
  const s = supply(d, ctx), gap = POS.find((p) => s.wanted[p] - Math.max(0, need[p] - r.by[p]) + Math.max(0, need[p] - by[p]) > s.left[p]);
  if (gap) return `not enough players left at ${FULL[gap]}`;
  if (d.config.cap && r.cap - sum(who(out), cost) + sum(who(into), cost) + left * RESERVE > CAP && sum(who(into), cost) > sum(who(out), cost)) return 'the salary cap';
  return null;
}

export function trade(d, { a, b, gives, gets, target = null }, ctx) {
  if (a === b || !gives.length || !gets.length) throw new Error('A trade needs two teams and something from each');
  if (gives.length !== gets.length) throw new Error('Both teams must send the same number of items, so rosters stay the same size');
  for (const [team, l] of [[a, gives], [b, gets]]) {
    if (new Set(l.map((x) => x.id)).size !== l.length) throw new Error('The same item is listed twice');
    for (const x of l) if (!(x.type === 'player' ? rosters(d, ctx).get(team).players.includes(x.id) : slotsOf(d, team).some((s) => s.id === x.id))) throw new Error(`${team} does not own that ${x.type}`);
  }
  for (const [team, out, into] of [[a, gives, gets], [b, gets, gives]]) { const why = unfinishable(d, team, out, into, ctx); if (why) throw new Error(`${ctx.teamById.get(team).nickname} cannot make this trade: ${why}`); }
  const to = new Map([...gives.map((x) => [x.id, b]), ...gets.map((x) => [x.id, a])]);
  return { ...d, slots: d.slots.map((s) => (to.has(s.id) ? { ...s, owner: to.get(s.id) } : s)), trades: [...d.trades, { at: d.picks.length, a, b, gives, gets, target }] };
}

/** Evens out the two sides by adding the last picks of the team that sends fewer items. Null when it has none to add. */
export function balance(d, o) {
  const [few, team, n] = o.gives.length < o.gets.length ? ['gives', o.a, o.gets.length - o.gives.length] : ['gets', o.b, o.gives.length - o.gets.length];
  if (!n) return o;
  const spare = slotsOf(d, team).map(pick).filter((x) => !o[few].some(same(x))).slice(-n);
  return spare.length === n ? { ...o, [few]: [...o[few], ...spare] } : null;
}

const pack = (v, top) => sum([...v].sort((x, y) => y - x).map((x, i) => x * Math.max(0.5, 1 - i * 0.08) * (x < top * 0.08 ? 0.3 : x < top * 0.16 ? 0.6 : 1)));

export function evaluate(d, offer, who, ctx) {
  const team = ctx.teamById.get(who), g = team.tendencies, r = rosters(d, ctx).get(who), [out, into] = offer.a === who ? [offer.gives, offer.gets] : [offer.gets, offer.gives];
  const no = (text, n = null) => ({ ok: false, reason: `${team.nickname} decline: ${text}`, short: n });
  if (!out.length || !into.length) return no('both teams need to send something.');
  if (out.length !== into.length) return no('both teams must send the same number of items, so rosters stay the same size.');
  for (const [t, o, i] of [[who, out, into], [offer.a === who ? offer.b : offer.a, into, out]]) { const why = unfinishable(d, t, o, i, ctx); if (why) return no(`the trade does not work for ${t === who ? 'them' : 'you'} because of ${why}.`); }
  const kept = d.trades.flatMap((t) => (t.a === who ? t.gets : t.b === who ? t.gives : []));
  if (out.some((x) => kept.some(same(x)))) return no('they just traded for that and want to keep it.');
  const of = (l) => l.filter((x) => x.type === 'player').map((x) => ctx.playerById.get(x.id)), qbOut = of(out).filter((p) => p.position === 'QB'), qbIn = of(into).filter((p) => p.position === 'QB');
  if (qbOut.length && r.by.QB - qbOut.length + qbIn.length < 1) return no(`they are not trading ${qbOut[0].name} without getting a quarterback back.`);
  const price = (x) => assetValue(x, d, ctx) * (x.type === 'player' ? (r.by[ctx.playerById.get(x.id).position] <= STARTERS[ctx.playerById.get(x.id).position] ? 1.1 : 1) : 1);
  const gain = (x) => { if (x.type === 'pick') return assetValue(x, d, ctx); const pos = ctx.playerById.get(x.id).position; return assetValue(x, d, ctx) * (r.by[pos] < STARTERS[pos] ? 1.03 : pos === 'QB' ? 0.4 : 0.8); };
  const asked = out.map(price), got = into.map(gain), top = Math.max(...asked);
  const first = (l) => Math.min(9999, ...l.filter((x) => x.type === 'pick').map((x) => Number(x.id.slice(1))));
  let margin = 0.03 + (5 - (first(out) < first(into) ? g.tradeDown : g.tradeUp)) * 0.01;
  if (of(out).length || of(into).length) margin += (5 - g.dealing) * 0.01;
  const required = sum(asked) * (1 + Math.max(0, margin)), miss = required - pack(got, top);
  if (Math.max(...got) < top * 0.3) return no(`they want at least one strong piece back, worth ${around(top * 0.4)} or better.`, Math.max(miss, top * 0.4));
  if (miss > 0.5) return no(`they would need about ${around(miss)} more.`, miss);
  return { ok: true, reason: `${team.nickname} accept.`, short: 0 };
}

/** The smallest addition that would make AI team `who` say yes, kept even with late picks, or null. */
export function counterOffer(d, offer, who, ctx) {
  const start = balance(d, offer);
  if (!start) return null;
  const e = evaluate(d, start, who, ctx);
  if (e.ok) return start;
  if (e.short == null) return null;
  const other = offer.a === who ? offer.b : offer.a, side = offer.a === who ? 'gets' : 'gives';
  const spare = [...slotsOf(d, other).map(pick), ...tradeable(other, d, ctx).map((p) => ({ type: 'player', id: p.id }))].filter((x) => !start[side].some(same(x)))
    .map((x) => [x, assetValue(x, d, ctx)]).filter(([, v]) => v >= e.short * 0.9 && v <= e.short * 3 + 60).sort((x, y) => (x[0].type === 'player') - (y[0].type === 'player') || x[1] - y[1]);
  // Ask for enough, but never for much more than they would send.
  const sum = (l) => l.reduce((n, x) => n + assetValue(x, d, ctx), 0), back = side === 'gives' ? 'gets' : 'gives';
  for (const [x] of spare.slice(0, 30)) { const o = balance(d, { ...offer, [side]: [...offer[side], x] }); if (o && sum(o[side]) <= sum(o[back]) * 1.2 + 40 && evaluate(d, o, who, ctx).ok) return o; }
  return null;
}

/** What `buyer` would send to move up to `slot`: their next pick and a later one, for this pick and my last one. */
function moveUp(d, buyer, slot, ctx) {
  const own = slotsOf(d, buyer), back = slotsOf(d, slot.owner).at(-1), next = own[0];
  if (own.length < 3 || !back || back.id === slot.id) return null;
  const gap = next.overall - slot.overall;
  if (gap < 3 || gap > 45) return null;
  const want = choose({ ...d, slots: d.slots.map((s) => (s.id === slot.id ? { ...s, owner: buyer } : s.id === next.id ? { ...s, owner: slot.owner } : s)) }, ctx);
  if (!want || want.rank > next.overall - 3 || d.trades.some((t) => [...t.gives, ...t.gets].some((x) => x.id === next.id))) return null;
  const v = (s) => slotValue(s.overall), price = (v(slot) + v(back)) * 1.08;
  for (const s of own.slice(1).reverse()) {
    const o = { a: buyer, b: slot.owner, gives: [pick(next), pick(s)], gets: [pick(slot), pick(back)], target: want.id }, total = v(next) + v(s);
    if (total >= price && pack([v(next), v(s)], v(slot)) >= price * 0.95) return total <= price * 1.25 && back.id !== s.id ? o : null;
  }
  return null;
}
const buyers = (d, slot) => [...new Set(d.slots.slice(d.picks.length + 1, d.picks.length + 46).map((s) => s.owner))].filter((t) => t !== slot.owner && !d.config.teams.includes(t));

export function findOffers(d, ctx, limit = 5) {
  const slot = onClock(d);
  if (!slot || !isMine(d, slot) || d.config.trades === 'off') return [];
  const total = (o) => sum(o.gives, (a) => assetValue(a, d, ctx));
  return buyers(d, slot).map((t) => moveUp(d, t, slot, ctx)).filter((o) => o && !unfinishable(d, o.a, o.gives, o.gets, ctx) && !unfinishable(d, o.b, o.gets, o.gives, ctx)).sort((x, y) => total(y) - total(x)).slice(0, limit);
}
export const incomingOffers = (d, ctx) => (onClock(d)?.round > 12 ? [] : findOffers(d, ctx).filter((o) => hash(d.seed, 'offer', onClock(d).id, o.a) < OFFER[d.config.trades] / 2).slice(0, 2));

function aiTrade(d, ctx) {
  const slot = onClock(d), rate = RATE[d.config.trades];
  if (!rate || slot.round > 12 || isMine(d, slot) || d.trades.at(-1)?.at === d.picks.length || hash(d.seed, 'ai-trade', slot.id) > rate * 3) return null;
  for (const t of buyers(d, slot).sort((x, y) => hash(d.seed, slot.id, x) - hash(d.seed, slot.id, y)).slice(0, 8)) {
    const o = moveUp(d, t, slot, ctx);
    if (o && !unfinishable(d, o.a, o.gives, o.gets, ctx) && evaluate(d, o, slot.owner, ctx).ok) return o;
  }
  return null;
}
export function step(d, ctx, mine = false) {
  const deal = d.config.trades !== 'off' && aiTrade(d, ctx);
  if (deal) return trade(d, deal, ctx);
  const p = choose(d, ctx), next = makePick(d, p.id);
  if (mine) carry(d, next, p);
  return next;
}
