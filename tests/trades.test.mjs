import test from 'node:test';
import assert from 'node:assert/strict';
import { makePick, onClock, undoMyPick } from '../src/engine/draft.js';
import { advance, choose, settledQB } from '../src/engine/ai.js';
import { assetsOf, assetValue, capEffect, counterOffer, evaluate, findOffers, incomingOffers, pickValue, playerValue, step, trade, tradeable } from '../src/engine/trades.js';
import { teamsNow } from '../src/engine/roster.js';
import { baseTeams, board, charts, ctx, pick, players, slots, start, teams, picks } from './trades-setup.mjs';
const bySlot = (d, overall) => pick(d.slots[overall - 1].id);
const val = (d, a) => assetValue(a, d, ctx);

test('charts match the published values', () => {
  const at = (chart, n) => pickValue(n, charts.find((c) => c.id === chart));
  assert.deepEqual([1, 2, 32].map((n) => at('traditional', n)), [3000, 2600, 590]);
  assert.deepEqual([1, 2, 32].map((n) => at('modern', n)), [3000, 2649, 1244]);
  assert.equal(at('traditional', 262), 1);
});

test('a 2028 pick is worth less than the same round this year, in both charts', () => {
  for (const chart of ['modern', 'traditional']) {
    const d = start({ chart });
    for (let r = 1; r <= 7; r++) assert.ok(val(d, pick(`2028-${r}-NYJ`)) < val(d, pick(d.slots.filter((s) => s.round === r).at(15).id)), `${chart} round ${r}`);
  }
});

test('a trade moves picks both ways and loses none', () => {
  const d = start(), give = [bySlot(d, 4)], get = [bySlot(d, 7), pick('2028-1-ATL')];
  const t = trade(d, { a: 'NYJ', b: 'ATL', gives: give, gets: get }, ctx);
  assert.equal(t.slots[3].owner, 'ATL'); assert.equal(t.slots[6].owner, 'NYJ');
  assert.equal(t.later.find((x) => x.id === '2028-1-ATL').owner, 'NYJ');
  assert.equal(t.slots.length, d.slots.length); assert.equal(new Set(t.slots.map((s) => s.id)).size, d.slots.length);
  assert.equal(d.slots[3].owner, 'NYJ', 'the earlier state is untouched');
});

test('a team cannot trade what it does not own or a pick already used', () => {
  let d = start();
  assert.throws(() => trade(d, { a: 'NYJ', b: 'ATL', gives: [bySlot(d, 1)], gets: [bySlot(d, 7)] }, ctx), /does not own/);
  d = advance(start({ trades: 'off' }), ctx);
  assert.throws(() => trade(d, { a: 'MIA', b: 'ATL', gives: [bySlot(d, 1)], gets: [bySlot(d, 7)] }, ctx), /does not own/);
  assert.ok(!assetsOf(d, 'MIA', ctx).some((a) => a.id === d.slots[0].id));
  const player = { type: 'player', id: tradeable('NYJ', d, ctx)[0].id };
  const t = trade(d, { a: 'NYJ', b: 'ATL', gives: [player], gets: [bySlot(d, 7)] }, ctx);
  assert.throws(() => trade(t, { a: 'NYJ', b: 'DAL', gives: [player], gets: [bySlot(d, 18)] }, ctx), /does not own/);
});

test('AI accepts a fair offer and refuses a poor one with a plain reason', () => {
  const d = start();
  const fair = { a: 'NYJ', b: 'ATL', gives: [bySlot(d, 4)], gets: [bySlot(d, 7)] };
  assert.ok(evaluate(d, fair, 'ATL', ctx).ok);
  const poor = evaluate(d, { a: 'NYJ', b: 'ATL', gives: [bySlot(d, 45)], gets: [bySlot(d, 7)] }, 'ATL', ctx);
  assert.ok(!poor.ok);
  assert.match(poor.reason, /^Falcons decline: /);
});

test('the reason names about how much more is needed', () => {
  const d = start({ chart: 'traditional' }), r = evaluate(d, { a: 'NYJ', b: 'ATL', gives: [bySlot(d, 8)], gets: [bySlot(d, 7)] }, 'ATL', ctx);
  assert.match(r.reason, /they would need about an? (early |mid-|late )?\w+-round pick more/);
});

test('many small picks never buy a premium pick or a star', () => {
  for (const chart of ['modern', 'traditional']) for (const seed of [1, 2, 3]) {
    const d = start({ chart, seed });
    const small = [...d.slots.filter((s) => s.round >= 3 && s.owner !== 'MIA').map((s) => pick(s.id))];
    d.slots.forEach((s) => { if (s.owner !== 'MIA') s.owner = 'NYJ'; });
    assert.ok(!evaluate(d, { a: 'NYJ', b: 'MIA', gives: small, gets: [bySlot(d, 1)] }, 'MIA', ctx).ok, chart);
  }
});

test('teams keep their established quarterback', () => {
  const d = start(), qb = players.find((p) => p.name === 'Patrick Mahomes');
  const r = evaluate(d, { a: 'NYJ', b: 'KC', gives: [bySlot(d, 4), bySlot(d, 8), bySlot(d, 14)], gets: [{ type: 'player', id: qb.id }] }, 'KC', ctx);
  assert.ok(!r.ok); assert.match(r.reason, /not trading Patrick Mahomes/);
});

test('player value falls with age and rises with contract years', () => {
  const base = players.find((p) => p.name === 'Garrett Wilson'), v = (x, c) => playerValue({ ...base, ...x, contract: { ...base.contract, ...c } }, ctx, 'modern');
  assert.ok(v({}, {}) > v({ birthDate: '1994-07-22' }, {}));
  assert.ok(v({}, {}) > v({}, { through: 2027 }));
  assert.equal(v({}, { through: 2026 }), 0, 'an expiring contract cannot be traded in April 2027');
});

test('no player without a 2027 contract can be offered', () => {
  const d = start();
  for (const t of teams) for (const p of tradeable(t.id, d, ctx)) assert.ok(p.contract.through >= 2027);
});

test('cap effect uses real numbers, and says so when dead money is unknown', () => {
  const known = players.find((p) => p.contract?.dead2027 > 0), unknown = players.find((p) => p.contract?.cap2027 && p.contract.dead2027 == null);
  const k = capEffect([known]), u = capEffect([unknown]);
  assert.equal(k.dead, known.contract.dead2027);
  assert.ok(Math.abs(k.oldTeam - (known.contract.dead2027 - known.contract.cap2027)) < 0.01);
  assert.equal(k.newTeam, known.contract.newTeamCap2027);
  assert.equal(u.dead, null); assert.deepEqual(u.missing, [unknown.name]);
});

test('a traded player changes both depth charts and needs', () => {
  const d = start(), p = tradeable('NYJ', d, ctx).find((x) => baseTeams.get('NYJ').depth[x.position][0]?.id === x.id && x.position !== 'QB');
  const t = trade(d, { a: 'NYJ', b: 'ATL', gives: [{ type: 'player', id: p.id }], gets: [bySlot(d, 7)] }, ctx), now = teamsNow(ctx, t);
  assert.ok(!now.get('NYJ').depth[p.position].some((x) => x.id === p.id));
  assert.ok(now.get('ATL').depth[p.position].some((x) => x.id === p.id));
  assert.ok(now.get('NYJ').needs[p.position] > baseTeams.get('NYJ').needs[p.position]);
  assert.ok(now.get('ATL').needs[p.position] <= baseTeams.get('ATL').needs[p.position]);
  assert.ok(baseTeams.get('NYJ').depth[p.position].some((x) => x.id === p.id), 'the data itself is untouched');
});

test('a counter is acceptable to the AI team and stays close to the offer', () => {
  let made = 0;
  for (const chart of ['modern', 'traditional']) for (const n of [9, 11, 15, 21]) {
    const d = start({ chart }), partner = d.slots[n - 9 + 4].owner; // someone picking ahead of 14
    if (partner === 'NYJ') continue;
    const offer = { a: 'NYJ', b: partner, gives: [bySlot(d, 14)], gets: [bySlot(d, n - 9 + 5)] };
    const first = evaluate(d, offer, partner, ctx);
    if (first.ok) continue;
    const c = counterOffer(d, offer, partner, ctx);
    if (!c) continue;
    made++;
    assert.ok(evaluate(d, c, partner, ctx).ok);
    assert.ok(c.gives.some((x) => x.id === offer.gives[0].id));
    trade(d, c, ctx);
  }
  assert.ok(made >= 2, `${made} counters`);
});

test('a team does not hand back a pick it just traded for', () => {
  const d = start(), t = trade(d, { a: 'NYJ', b: 'ATL', gives: [bySlot(d, 4)], gets: [bySlot(d, 7)] }, ctx);
  assert.ok(!evaluate(t, { a: 'NYJ', b: 'ATL', gives: [bySlot(t, 7), bySlot(t, 45)], gets: [bySlot(t, 4)] }, 'ATL', ctx).ok);
});

test('trade-down offers come from teams that want an available player and pick later', () => {
  let seen = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const d = advance(start({ seed }), ctx), n = onClock(d).overall;
    for (const o of findOffers(d, ctx)) {
      seen++;
      assert.equal(o.b, 'NYJ'); assert.notEqual(o.a, 'NYJ');
      assert.ok(o.gets.some((x) => x.id === onClock(d).id));
      assert.ok(d.slots.find((s) => o.gives.some((x) => x.id === s.id)).overall > n);
      assert.equal(choose(trade(d, o, ctx), ctx).id, o.target, 'they take the player they came up for');
    }
  }
  assert.ok(seen > 5, `${seen} offers`);
});

test('trades off means no trades and no offers', () => {
  const d = advance(start({ teams: [], trades: 'off' }), ctx);
  assert.equal(d.trades.length, 0);
  assert.deepEqual(incomingOffers(advance(start({ trades: 'off' }), ctx), ctx), []);
});

test('undo returns picks and players traded after my last pick, and keeps earlier trades', () => {
  let d = advance(start({ trades: 'off' }), ctx);
  d = trade(d, { a: 'NYJ', b: 'ATL', gives: [bySlot(d, 8)], gets: [bySlot(d, 7)] }, ctx);
  const before = d;
  d = makePick(d, choose(d, ctx).id);
  d = trade(d, { a: 'NYJ', b: 'ATL', gives: [bySlot(d, 14)], gets: [pick('2028-1-ATL')] }, ctx);
  assert.deepEqual(undoMyPick(d), before);
});

test('a draft with trades survives being saved as text', () => {
  let d = advance(start(), ctx);
  d = trade(d, { a: 'NYJ', b: 'ATL', gives: [bySlot(d, 14)], gets: [pick('2028-1-ATL')] }, ctx);
  assert.deepEqual(advance(makePick(JSON.parse(JSON.stringify(d)), board[300].id), ctx), advance(makePick(d, board[300].id), ctx));
});

test('one step is either one trade or one pick', () => {
  let d = start({ teams: [], trades: 'many' });
  while (onClock(d)) { const next = step(d, ctx); assert.equal(next.picks.length + next.trades.length, d.picks.length + d.trades.length + 1); d = next; }
});

test('regulars traded during the season still have their contract', () => {
  const none = players.filter((p) => !p.contract && p.snaps >= 0.5 && p.games >= 4).map((p) => p.name);
  assert.ok(none.length <= 3, none.join(', '));
  assert.ok(players.find((p) => p.name === 'Myles Garrett').contract.through >= 2029);
});

test('a rookie-deal player is worth less each year unless rated otherwise', () => {
  const base = players.find((p) => p.name === 'David Bailey'), v = (exp) => playerValue({ ...base, exp, contract: { ...base.contract, signed: 2026 - exp, through: 2029 } }, ctx, 'modern');
  assert.ok(v(0) > v(2) && v(2) > v(3));
});
