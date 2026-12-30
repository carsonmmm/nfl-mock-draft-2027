import test from 'node:test';
import assert from 'node:assert/strict';
import { contractsFrom, refreshContracts, refreshDepth, refreshDepths, latestSnapshot, sameData } from '../src/data/roster-refresh.js';

const year = (y, o = {}) => ({ year: String(y), team: 'Jets', prorated_bonus: 2, option_bonus: 0, cap_number: 10, cash_paid: 8, ...o });
const deal = (o = {}) => ({ gsis_id: 'a', is_active: true, year_signed: 2026, apy: 9.999, guaranteed: 12, season_history: [year(2026, { cap_number: 6 }), year(2027), year(2028, { cash_paid: 0 })], ...o });

test('a contract gives its last paid year, cap hits and dead money', () => {
  const c = contractsFrom([deal({ year_signed: 2024, apy: 1 }), deal(), deal({ gsis_id: 'b', is_active: false })], 2026);
  assert.deepEqual(c.get('a'), { signed: 2026, through: 2027, apy: 10, guaranteed: 12, cap2027: 10, dead2027: 4, newTeamCap2027: 8, cap2026: 6 });
  assert.equal(c.has('b'), false);
});

test('option bonuses make dead money unavailable, and an ending contract has no next-season cap', () => {
  assert.equal(contractsFrom([deal({ season_history: [year(2026), year(2027, { option_bonus: 3 })] })], 2026).get('a').dead2027, null);
  assert.deepEqual(contractsFrom([deal({ season_history: [year(2026), year(2027, { cash_paid: 0 })] })], 2026).get('a').cap2027, null);
});

test('a player with no contract in the new file keeps the old one', () => {
  const r = refreshContracts([{ id: 'a', contract: null }, { id: 'z', contract: { through: 2030 } }], contractsFrom([deal()], 2026));
  assert.equal(r.players[0].contract.through, 2027); assert.equal(r.players[1].contract.through, 2030); assert.equal(r.changed, 1);
});

test('this season\'s cap hit is kept when a new deal no longer lists it', () => {
  const next = new Map([['a', { through: 2030, cap2026: null }]]);
  assert.equal(refreshContracts([{ id: 'a', contract: { through: 2026, cap2026: 5 } }], next).players[0].contract.cap2026, 5);
});

const row = (pos_abb, player_name, gsis_id, pos_rank = 1, o = {}) => ({ dt: '2026-12-30', team: 'NYJ', player_name, gsis_id, pos_grp: 'Base 4-3 D', pos_abb, pos_slot: '1', pos_rank: String(pos_rank), ...o });
test('depth charts are grouped into our positions, in order, with the contract year', () => {
  const roster = [{ gsis_id: 'a', birth_date: '1999-01-02', years_exp: '3', draft_number: '40', status: 'RES' }];
  const { depth } = refreshDepth({ id: 'NYJ', depth: {} }, [row('QB', 'Two', 'b', 2), row('QB', 'One', 'a'), row('LDE', 'Edge', 'c'), row('KR', 'Skip', 'd'), row('LDE', 'Other', 'e', 1, { team: 'NE' })], roster, new Map([['a', { through: 2027 }]]));
  assert.deepEqual(depth.QB, [{ id: 'a', name: 'One', birthDate: '1999-01-02', exp: 3, through: 2027, pick: 40, out: true }, { id: 'b', name: 'Two', birthDate: null, exp: null, through: null, pick: null, out: false }]);
  assert.deepEqual([depth.EDGE.map((x) => x.name), depth.DT], [['Edge'], []]);
});

test('ends in a 3-4 front count as DT and outside linebackers as EDGE', () => {
  const { depth } = refreshDepth({ id: 'NYJ', depth: {} }, [row('LDE', 'End', 'a', 1, { pos_grp: 'Base 3-4 D' }), row('WLB', 'Rush', 'b', 1, { pos_grp: 'Base 3-4 D' })], [], new Map());
  assert.deepEqual([depth.DT[0].name, depth.EDGE[0].name], ['End', 'Rush']);
});

test('a team whose new depth chart is nearly empty keeps the old one', () => {
  const team = { id: 'NYJ', depth: { QB: [{ id: 'old' }] } }, r = refreshDepths([team], [row('QB', 'One', 'a')], [], new Map());
  assert.deepEqual([r.teams, r.kept], [[team], ['NYJ']]);
});

test('only the newest depth chart is read from the download', async () => {
  const text = 'dt,team\n2026-12-30,NYJ\n2026-12-30,NE\n2026-12-29,OLD\n', parts = [text.slice(0, 20), text.slice(20, 50), text.slice(50)];
  let read = 0;
  const out = await latestSnapshot((async function* () { for (const p of [...parts, 'more\n']) { read++; yield new TextEncoder().encode(p); } })());
  assert.equal(out, 'dt,team\n2026-12-30,NYJ\n2026-12-30,NE\n'); assert.equal(read, 3);
});

test('a new date alone is not a change', () => {
  assert.equal(sameData({ lastUpdated: 'a', dataAsOf: 'x', n: [1] }, { lastUpdated: 'b', dataAsOf: 'y', n: [1] }), true);
  assert.equal(sameData({ lastUpdated: 'a', n: [1] }, { lastUpdated: 'a', n: [2] }), false);
});
