import test from 'node:test';
import assert from 'node:assert/strict';
import { playerValue } from '../src/engine/trades.js';
import { load } from './helpers.mjs';
import { ratePlayers, applyRatings } from '../src/engine/ratings.js';

const players = load('data/players.json').players, rated = ratePlayers(players, 2026), of = (n) => rated.get(players.find((p) => p.name === n).id);
const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length;

test('every player gets a whole rating from 0 to 99 with its parts and a confidence', () => {
  assert.equal(rated.size, players.length);
  for (const r of rated.values()) { assert.ok(Number.isInteger(r.rating) && r.rating >= 0 && r.rating <= 99); assert.ok(typeof r.low === 'boolean' && r.parts.length >= 3); if (r.low) assert.ok(r.why.length > 0); }
});

test('honored players rate well above their position', () => {
  for (const pos of ['QB', 'RB', 'WR', 'TE', 'OT', 'OG', 'EDGE', 'DT', 'LB', 'CB', 'S']) {
    const all = players.filter((p) => p.position === pos), ap = all.filter((p) => p.honors.some((h) => h.y === 2025 && h.h.startsWith('AP') && !h.st));
    if (ap.length) assert.ok(avg(ap.map((p) => rated.get(p.id).rating)) > avg(all.map((p) => rated.get(p.id).rating)) + 14, pos);
  }
});

test('ratings spread out the same way at every position', () => {
  for (const pos of ['QB', 'WR', 'OT', 'EDGE', 'CB', 'LB']) {
    const l = players.filter((p) => p.position === pos).map((p) => rated.get(p.id).rating).sort((a, b) => b - a);
    assert.ok(l[0] >= 88 && l[0] <= 99, `${pos} best ${l[0]}`); assert.ok(l[Math.floor(l.length / 2)] >= 48 && l[Math.floor(l.length / 2)] <= 68, `${pos} middle ${l[Math.floor(l.length / 2)]}`);
  }
});

test('more recent seasons count more', () => {
  const p = players.find((x) => x.name === 'Josh Allen'), [a, b, c] = p.stats;
  const good = { epa: 180, yds: 5000, td: 45 }, bad = { epa: -120, yds: 2500, td: 9 };
  const run = (stats) => ratePlayers(players.map((x) => (x.id === p.id ? { ...x, honors: [], stats } : x)), 2026).get(p.id).rating;
  assert.ok(run([{ ...a, ...good }, b, { ...c, ...bad }]) > run([{ ...a, ...bad }, b, { ...c, ...good }]));
});

test('little playing time or no individual stats means low confidence', () => {
  const idle = players.find((p) => !p.stats.length && p.exp === 0);
  assert.equal(rated.get(idle.id).low, true);
  assert.equal(of('Josh Allen').low, false);
  assert.ok(players.filter((p) => ['OT', 'OG', 'C', 'LS'].includes(p.position)).every((p) => rated.get(p.id).low));
});

test('age lowers a rating past the usual peak', () => {
  const p = players.find((x) => x.name === 'Josh Allen'), at = (birthDate) => ratePlayers(players.map((x) => (x.id === p.id ? { ...x, birthDate } : x)), 2026).get(p.id).rating;
  assert.ok(at('1986-05-21') < at('1998-05-21'));
});

test('my edits and ratings in the data file replace the calculated ones', () => {
  const id = players[0].id, map = applyRatings(players.map((p, i) => (i === 1 ? { ...p, rating: 12 } : p)), { [id]: 77 }, 2026);
  assert.equal(map.get(id).rating, 77); assert.equal(map.get(id).edited, true); assert.equal(map.get(players[1].id).rating, 12);
  assert.equal(map.get(id).calculated, rated.get(id).rating); assert.equal(players[0].rating, null);
});

test('trade values follow ratings: stars above starters above backups, age and pay included', () => {
  const byId = new Map(players.map((p) => [p.id, { ...p, rating: rated.get(p.id).rating, low: rated.get(p.id).low }]));
  const ctx = { playerById: byId, charts: load('data/trade-charts.json').charts, season: 2026 }, base = [...byId.values()].find((p) => p.position === 'WR' && p.contract?.through === 2029 && p.exp > 5);
  const v = (x) => playerValue({ ...base, snaps: 0.9, reserve: false, ...x }, ctx, 'modern');
  assert.ok(v({ rating: 95 }) > v({ rating: 80 }) && v({ rating: 80 }) > v({ rating: 65 }));
  assert.ok(v({ rating: 80, birthDate: '2000-01-01' }) > v({ rating: 80, birthDate: '1993-01-01' }));
  assert.ok(v({ rating: 80, contract: { ...base.contract, apy: 3 } }) > v({ rating: 80, contract: { ...base.contract, apy: 35 } }));
});

test('an average starter is worth a middle or late pick, and only stars are worth a first', () => {
  const byId = new Map(players.map((p) => [p.id, { ...p, rating: rated.get(p.id).rating, low: rated.get(p.id).low }])), charts = load('data/trade-charts.json').charts, chart = charts.find((c) => c.id === 'modern').values;
  const v = [...byId.values()].map((p) => playerValue(p, { playerById: byId, charts, season: 2026 }, 'modern')), over = (n) => v.filter((x) => x >= chart[n - 1]).length;
  assert.ok(over(32) >= 40 && over(32) <= 110, `${over(32)} worth a first`); assert.ok(over(100) <= 330, `${over(100)} worth a top-100 pick`);
});

test('long snappers stay near average, because nothing public separates them', () => {
  for (const p of players.filter((x) => x.position === 'LS')) assert.ok(rated.get(p.id).rating <= 82, `${p.name} ${rated.get(p.id).rating}`);
});
