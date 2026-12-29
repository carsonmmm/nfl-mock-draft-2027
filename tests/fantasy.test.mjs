import test from 'node:test';
import assert from 'node:assert/strict';
import { ctx, context, ids, start, teamById } from './fantasy-setup.mjs';
import { blocked, CAP, complete, rosters, rules } from '../src/engine/fantasy.js';
import { drafted, makePick, onClock, undoMyPick, fitsData } from '../src/engine/draft.js';
import { advance, choose } from '../src/engine/ai.js';
import { assetsOf, assetValue, counterOffer, evaluate, findOffers, picksOf, trade, tradeable } from '../src/engine/trades.js';
import { fantasyResults, gradeFantasyPick } from '../src/engine/fantasy-grades.js';
import { asCsv, asText } from '../src/data/share.js';

const pick = (id) => ({ type: 'pick', id }), player = (id) => ({ type: 'player', id });
const play = (d, n, c = ctx) => { while (d.picks.length < n) d = makePick(d, choose(d, c).id); return d; };

test('snake order: even rounds run backwards', () => {
  const d = start({ rounds: 3 });
  assert.equal(d.slots.length, 96);
  assert.deepEqual(d.slots.slice(0, 32).map((s) => s.owner), ids);
  assert.deepEqual(d.slots.slice(32, 64).map((s) => s.owner), [...ids].reverse());
  assert.equal(d.slots[64].owner, ids[0]); assert.deepEqual([d.slots[33].overall, d.slots[33].round, d.slots[33].pickInRound], [34, 2, 2]);
});

test('roster rules add up at every length', () => {
  for (let n = 1; n <= 53; n++) {
    const { need, max } = rules(n), sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    assert.ok(sum(need) <= n, `${n} rounds need ${sum(need)}`); assert.ok(sum(max) >= n, `${n} rounds allow ${sum(max)}`);
    for (const k in need) assert.ok(need[k] <= max[k]);
  }
  assert.deepEqual([rules(22).need.WR, rules(22).max.WR, rules(22).max.K, rules(53).need.K, rules(53).max.K, rules(53).max.QB], [3, 3, 0, 1, 1, 3]);
});

test('the pool holds every player once, best first, and prospects only on request', () => {
  assert.equal(new Set(ctx.board.map((p) => p.id)).size, ctx.board.length); assert.deepEqual(ctx.board.slice(0, 3).map((p) => p.rank), [1, 2, 3]);
  assert.ok(!ctx.board.some((p) => p.prospect)); const more = context(true).board;
  assert.ok(more.length > ctx.board.length + 400 && more.some((p) => p.prospect && p.rating && p.low));
});

test('starters-only drafts end with exactly 11 on offense and 11 on defense', () => {
  const d = complete(start({ rounds: 22 }), ctx), r = rosters(d, ctx);
  for (const t of ids) assert.deepEqual(r.get(t).by, rules(22).max, t);
});

test('early picks are sensible: top players go early and nobody takes two quarterbacks', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const d = play(start({ seed }), 32 * 10);
    for (const p of ctx.board.slice(0, 20)) { const at = d.picks.findIndex((x) => x.prospect === p.id); assert.ok(at >= 0 && at < 45, `${p.name} at ${at + 1}`); }
    for (const [t, r] of rosters(d, ctx)) assert.ok(r.by.QB <= 1, `${t} has ${r.by.QB} QBs in 10 rounds`);
  }
});

test('a pick that would leave a roster short is blocked with a reason', () => {
  let d = start({ teams: ids, rounds: 22, trades: 'off' });
  const qbs = ctx.board.filter((p) => p.position === 'QB');
  d = makePick(d, qbs[0].id);
  d = play(d, 63);
  assert.equal(onClock(d).owner, ids[0]);
  assert.match(blocked(d, qbs.find((p) => !drafted(d).has(p.id)), ctx), /quarterback/);
  assert.equal(blocked(d, ctx.board.find((p) => p.position === 'WR' && !drafted(d).has(p.id)), ctx), null);
});

test('scarce positions are kept for teams that still need one', () => {
  let d = start({ teams: ids, trades: 'off' });
  const { need } = rules(53), few = { ...ctx, board: ctx.board.filter((p) => p.position !== 'QB').concat(ctx.board.filter((p) => p.position === 'QB').slice(0, 32 * need.QB)) };
  for (let i = 0; i < 128; i++) { const q = few.board.find((p) => p.position === 'QB' && !drafted(d).has(p.id)); d = makePick(d, q && !blocked(d, q, few) ? q.id : choose(d, few).id); }
  const r = rosters(d, few); for (const t of ids) assert.ok(r.get(t).by.QB <= need.QB);
});

test('with the salary cap on, every team stays under it and stars still go early', () => {
  for (let seed = 1; seed <= 3; seed++) {
    const d = complete(start({ seed, cap: true }), ctx), r = rosters(d, ctx);
    for (const t of ids) assert.ok(r.get(t).cap <= CAP, `${t} ${r.get(t).cap}`);
    assert.ok(d.picks.every((x) => ctx.playerById.get(x.prospect).contract));
    assert.ok(d.picks.slice(0, 32).filter((x) => ctx.playerById.get(x.prospect).rank <= 60).length >= 24);
  }
});

test('auto-complete finishes my teams too, and undo returns to my last pick', () => {
  let d = advance(start({ teams: ['NYJ'], rounds: 22 }), ctx);
  const before = d; d = makePick(d, choose(d, ctx).id);
  assert.deepEqual(undoMyPick(complete(d, ctx)).picks.length > before.picks.length, true);
  assert.deepEqual(undoMyPick(d).picks, before.picks);
  assert.equal(onClock(complete(d, ctx)), null);
});

// ---- Trades ----
const mid = () => play(start({ teams: ['NYJ'], trades: 'normal' }), 200);
test('drafted players and draft slots can be traded, and rosters follow', () => {
  const d = mid(), mine = tradeable('NYJ', d, ctx)[0], theirs = tradeable('ATL', d, ctx)[0], slot = picksOf(d, 'NYJ')[0], other = picksOf(d, 'ATL')[0];
  const t = trade(d, { a: 'NYJ', b: 'ATL', gives: [player(mine.id), pick(slot.id)], gets: [player(theirs.id), pick(other.id)] }, ctx);
  const r = rosters(t, ctx);
  assert.ok(r.get('NYJ').players.includes(theirs.id) && r.get('ATL').players.includes(mine.id));
  assert.equal(t.slots.find((s) => s.id === slot.id).owner, 'ATL');
  assert.throws(() => trade(d, { a: 'NYJ', b: 'ATL', gives: [player(theirs.id)], gets: [player(mine.id)] }, ctx), /own/);
  assert.throws(() => trade(d, { a: 'NYJ', b: 'ATL', gives: [player(mine.id), pick(slot.id)], gets: [player(theirs.id)] }, ctx), /same number/);
  const done = complete(t, ctx), end = rosters(done, ctx);
  for (const x of ids) assert.equal(end.get(x).players.length, 53);
});

test('AI teams refuse many small pieces for one star, and accept a fair price', () => {
  const d = mid(), star = tradeable('ATL', d, ctx)[0], late = picksOf(d, 'NYJ').slice(-6).map((s) => pick(s.id)), filler = picksOf(d, 'ATL').slice(-5).map((s) => pick(s.id));
  const r = evaluate(d, { a: 'NYJ', b: 'ATL', gives: late, gets: [player(star.id), ...filler] }, 'ATL', ctx);
  assert.equal(r.ok, false); assert.match(r.reason, /Falcons decline/);
  const [a, b] = [picksOf(d, 'NYJ'), picksOf(d, 'ATL')], good = [a[0], b.find((s) => s.overall > a[0].overall + 10)];
  assert.equal(evaluate(d, { a: 'NYJ', b: 'ATL', gives: [pick(good[0].id)], gets: [pick(good[1].id)] }, 'ATL', ctx).ok, true);
});

test('a counter keeps both sides even and is one they accept', () => {
  const d = mid(), [a, b] = [picksOf(d, 'NYJ'), picksOf(d, 'ATL')];
  const o = { a: 'NYJ', b: 'ATL', gives: [pick(a[3].id)], gets: [pick(b[2].id)] }, c = counterOffer(d, o, 'ATL', ctx);
  assert.ok(c); assert.equal(c.gives.length, c.gets.length); assert.equal(evaluate(d, c, 'ATL', ctx).ok, true); trade(d, c, ctx);
});

test('offers to move up are real: legal, even, and worth about what they cost', () => {
  let seen = 0;
  for (let seed = 1; seed <= 6; seed++) {
    let d = advance(start({ seed, teams: ['NYJ'], rounds: 53, trades: 'many' }), ctx);
    for (let k = 0; k < 4; k++) {
      for (const o of findOffers(d, ctx)) { seen++; trade(d, o, ctx); const v = (l) => l.reduce((s, x) => s + assetValue(x, d, ctx), 0); assert.ok(v(o.gives) > v(o.gets) * 0.9 && v(o.gives) < v(o.gets) * 1.4, `${v(o.gives)} for ${v(o.gets)}`); }
      d = advance(makePick(d, choose(d, ctx).id), ctx);
    }
  }
  assert.ok(seen > 3, `${seen} offers`);
});

// ---- Grades and sharing ----
test('fantasy grades use the pick, and results rank every team', () => {
  const d = complete(start({ teams: ['NYJ'], rounds: 22 }), ctx), r = fantasyResults(d, ctx);
  const texts = new Set(r.graded.map((g) => g.text.join(' ')));
  assert.equal(texts.size, d.picks.length); for (const t of texts) assert.doesNotMatch(t, /undefined|null|NaN/);
  assert.equal(r.ranked.length, 32); assert.ok(r.ranked[0].score > r.ranked[31].score + 8);
  for (const t of r.teams) assert.ok(t.score >= 0 && t.score <= 100);
  assert.deepEqual(gradeFantasyPick(d, 5, ctx), gradeFantasyPick({ ...d, picks: d.picks.slice(0, 6), trades: d.trades.filter((t) => t.at <= 5) }, 5, ctx));
  assert.match(asText(d, ctx, ['NYJ']), /New York Jets/); assert.equal(asCsv(d, ctx).trim().split('\n').length, 32 * 22 + 1);
});

test('a saved fantasy draft survives a round trip', () => {
  const d = play(start({ teams: ['NYJ'], trades: 'many' }), 500), back = JSON.parse(JSON.stringify(d));
  assert.deepEqual(back, d); assert.equal(fitsData(back, ctx), true); assert.deepEqual(complete(back, ctx).picks, complete(d, ctx).picks);
  assert.equal(teamById.size, 32);
});

test('kickers and punters are not suggested as players still available', () => {
  const d = play(start(), 1000);
  assert.ok(gradeFantasyPick(d, 999, ctx).available.every((p) => !['K', 'P', 'LS'].includes(p.position)));
});

test('a counteroffer never asks for far more than it gives back', () => {
  let d = advance(start({ teams: ['NYJ'], order: ['NYJ', ...ids.filter((t) => t !== 'NYJ')], trades: 'few' }), ctx), seen = 0;
  for (let k = 0; k < 12; k++) d = advance(makePick(d, choose(d, ctx).id), ctx);
  const mine = d.slots.slice(d.picks.length).filter((s) => s.owner === 'NYJ'), v = (l) => l.reduce((s, x) => s + assetValue(x, d, ctx), 0);
  for (const t of ids.filter((x) => x !== 'NYJ')) for (const i of [0, 2, 5]) {
    const theirs = tradeable(t, d, ctx)[i + 2]; if (!theirs) continue;
    const c = counterOffer(d, { a: 'NYJ', b: t, gives: [{ type: 'pick', id: mine[i].id }], gets: [{ type: 'player', id: theirs.id }] }, t, ctx);
    if (c) { seen++; assert.ok(v(c.gives) <= v(c.gets) * 1.2 + 40, `${v(c.gives)} for ${v(c.gets)}`); }
  }
  assert.ok(seen >= 3, `${seen} counters`);
});
