import test from 'node:test';
import assert from 'node:assert/strict';
import { addRanks, rankLine, spotByWeek, draftCapital } from '../src/engine/trends.js';
import { computeDraftOrder } from '../src/engine/draft-order.js';
import { load, teams } from './helpers.mjs';
import { charts, slots } from './trades-setup.mjs';

const { games } = load('tests/fixtures/season-2026-week16.json'), last = load('tests/fixtures/season-2025.json').games;

test('draft spot by week uses only games played up to that week', () => {
  const w = spotByWeek(teams, games);
  assert.deepEqual(w.map((x) => x.label), Array.from({ length: 16 }, (_, i) => `Week ${i + 1}`));
  const early = computeDraftOrder({ teams, games: games.map((g) => (g.week > 9 ? { ...g, homeScore: null, awayScore: null } : g)) }).first;
  assert.deepEqual([...w[8].spots].sort((a, b) => a[1] - b[1]).map((x) => x[0]), early.map((x) => x.team));
  const now = computeDraftOrder({ teams, games }).first;
  for (const x of now) assert.equal(w.at(-1).spots.get(x.team), x.position);
});

test('a week in progress is shown as now, and a finished season ends with the final order', () => {
  const part = games.map((g) => (g.id === games.find((x) => x.week === 17).id ? { ...g, homeScore: 20, awayScore: 10 } : g));
  assert.equal(spotByWeek(teams, part).at(-1).label, 'Now');
  const f = spotByWeek(teams, last), final = computeDraftOrder({ teams, games: last }).first;
  assert.equal(f.length, 19); assert.equal(f.at(-1).label, 'Final'); assert.equal(f.at(-1).spots.get(final[0].team), 1); assert.equal(f.at(-1).spots.get(final[31].team), 32);
});

test('before the first game there is nothing to show', () => assert.deepEqual(spotByWeek(teams, games.map((g) => ({ ...g, homeScore: null, awayScore: null }))), []));

test('draft value adds up every pick a team holds, most first', () => {
  const chart = charts[0], list = draftCapital(teams, slots, chart);
  assert.equal(list.length, 32); assert.equal(list.reduce((n, t) => n + t.picks, 0), slots.length);
  for (let i = 1; i < 32; i++) assert.ok(list[i - 1].value >= list[i].value);
  const jets = list.find((t) => t.team === 'NYJ'), own = slots.filter((s) => s.owner === 'NYJ');
  assert.ok(Math.abs(jets.value - own.reduce((n, s) => n + chart.values[Math.min(s.overall, chart.values.length) - 1], 0)) < 1e-9); assert.equal(jets.picks, own.length);
});

const board = (o) => Object.entries(o).map(([id, rank]) => ({ id, rank }));
test('rank history gets a new day only when a rank changes', () => {
  const a = addRanks(null, board({ x: 1, y: 2, z: null }), '2026-12-30');
  assert.deepEqual(a, { schemaVersion: 1, days: ['2026-12-30'], ranks: { x: [1], y: [2] } });
  assert.equal(addRanks(a, board({ y: 2, x: 1 }), '2026-12-31'), a);
  const b = addRanks(a, board({ y: 1, w: 2 }), '2027-01-05');
  assert.deepEqual(b, { schemaVersion: 1, days: ['2026-12-30', '2027-01-05'], ranks: { x: [1, null], y: [2, 1], w: [null, 2] } });
  assert.deepEqual(addRanks(b, board({ y: 2, w: 1 }), '2027-01-05').ranks.y, [2, 2], 'a second change on one day replaces it');
});

test('a prospect gets his own ranks, plus the current rank when it differs', () => {
  const h = { days: ['2026-12-30', '2027-01-05'], ranks: { x: [4, 2], n: [null, 9] } };
  assert.deepEqual(rankLine(h, { id: 'x', rank: 2 }, '2027-01-08'), [{ date: '2026-12-30', rank: 4 }, { date: '2027-01-05', rank: 2 }]);
  assert.deepEqual(rankLine(h, { id: 'x', rank: 1 }, '2027-01-08').at(-1), { date: '2027-01-08', rank: 1 });
  assert.deepEqual(rankLine(h, { id: 'n', rank: 9 }, '2027-01-08'), [{ date: '2027-01-05', rank: 9 }]);
  assert.deepEqual(rankLine(h, { id: 'new', rank: null }, '2027-01-08'), []);
});
