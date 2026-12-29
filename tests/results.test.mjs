import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';
import { computeDraftOrder } from '../src/engine/draft-order.js';
import { resolveSlots } from '../src/engine/ownership.js';
import { buildBoard } from '../src/engine/board.js';
import { createDraft, futurePicks, makePick } from '../src/engine/draft.js';
import { advance } from '../src/engine/ai.js';
import { assetValue, trade, tradeable } from '../src/engine/trades.js';
import { depthChange, gradePick, letter, results } from '../src/engine/grades.js';
import { accuracy } from '../src/engine/accuracy.js';
import { applyResultsCsv } from '../src/data/templates.js';
import { validateResults } from '../src/data/validate.js';
import { createHistory } from '../src/data/history.js';
import { createStore } from '../src/data/storage.js';
import { asCsv, asText } from '../src/data/share.js';
import { parseCsv } from '../src/data/csv.js';

const teams = load('data/teams.json').teams, teamById = new Map(teams.map((t) => [t.id, t])), picks = load('data/picks.json');
const playerById = new Map(load('data/players.json').players.map((p) => [p.id, p]));
const order = computeDraftOrder({ teams, games: load('data/schedule.json').games });
const slots = resolveSlots(picks, order.rounds, { season: 2027 });
const board = buildBoard(load('data/prospects.json'));
const ctx = { board, teamById, playerById, charts: load('data/trade-charts.json').charts, season: 2026 };
const start = ({ seed = 1, ...config } = {}) => createDraft({ slots, future: futurePicks(picks, 2028), seed, config: { teams: ['NYJ'], rounds: 7, trades: 'normal', chart: 'modern', ...config } });
const full = (seed = 1, config = {}) => advance(start({ teams: [], seed, ...config }), ctx);
/** A draft where `id` goes at pick n and the best other players go before it. */
const takenAt = (id, n) => {
  let d = start({ teams: [], trades: 'off' });
  const others = board.filter((p) => p.id !== id && p.rank);
  for (let i = 0; i < n - 1; i++) d = makePick(d, others[i].id);
  return makePick(d, id);
};

test('letters follow the score', () => {
  assert.equal(letter(99), 'A+'); assert.equal(letter(0), 'F');
  const order = ['F', 'D', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+'];
  let last = 0;
  for (let s = 0; s <= 100; s++) { const i = order.indexOf(letter(s)); assert.ok(i >= last); last = i; }
});

test('the same player grades higher when taken later', () => {
  const p = board[8], g = [5, 9, 20].map((n) => gradePick(takenAt(p.id, n), n - 1, ctx).parts.value);
  assert.ok(g[0] < g[1] && g[1] < g[2]);
});

test('pick text uses the facts of that pick', () => {
  const p = board[8], d = takenAt(p.id, 21), g = gradePick(d, 20, ctx), text = g.text.join(' ');
  assert.match(text, /ranked 9th/i); assert.match(text, /21st/);
  assert.match(text, new RegExp(teamById.get(d.slots[20].owner).nickname));
  assert.ok(g.text.length >= 2 && g.text.length <= 3, `${g.text.length} sentences`);
  assert.equal(g.available.length, 3);
  const gone = new Set(d.picks.map((x) => x.prospect));
  assert.ok(g.available.every((x) => !gone.has(x.id)));
  assert.doesNotMatch(text, /undefined|null|NaN/);
});

test('every pick of a whole draft has clean text, and few sentences repeat', () => {
  const d = full(), seen = new Map();
  d.picks.forEach((_, i) => { const g = gradePick(d, i, ctx), t = g.text.join(' '); assert.doesNotMatch(t, /undefined|null|NaN|  /); assert.ok(g.text.length >= 2 && g.text.length <= 3); seen.set(t, 1); });
  assert.equal(seen.size, d.picks.length);
});

test('a grade describes the pick as it was, so later picks do not change it', () => {
  const d = full(3);
  const early = { ...d, picks: d.picks.slice(0, 40), trades: d.trades.filter((t) => t.at <= 39) };
  assert.deepEqual(gradePick(d, 39, ctx), gradePick(early, 39, ctx));
});

test('team scores are 0 to 100, add up from their parts, and spread out', () => {
  const all = [];
  for (let seed = 1; seed <= 12; seed++) {
    const r = results(full(seed), ctx);
    for (const t of r.teams) {
      if (t.score == null) { assert.equal(t.picks.length, 0); continue; }
      const used = t.parts.filter((p) => p.score != null), w = used.reduce((s, p) => s + p.weight, 0);
      assert.ok(Math.abs(used.reduce((s, p) => s + p.score * p.weight, 0) / w - t.score) < 1, t.team);
      assert.ok(t.score >= 0 && t.score <= 100);
      all.push(t.score);
    }
  }
  all.sort((a, b) => a - b);
  const mid = all[Math.floor(all.length / 2)];
  assert.ok(mid >= 68 && mid <= 82, `median ${mid}`);
  assert.ok(all.at(-1) - all[0] >= 20, `${all[0]} to ${all.at(-1)}`);
});

test('drafting well beats drafting badly', () => {
  const play = (choose) => { let d = advance(start({ trades: 'off' }), ctx); while (d.picks.length < d.slots.length) d = advance(makePick(d, choose(d)), ctx); return results(d, ctx).teams.find((t) => t.team === 'NYJ').score; };
  const left = (d) => { const gone = new Set(d.picks.map((x) => x.prospect)); return board.filter((p) => p.rank && !gone.has(p.id)); };
  const best = play((d) => left(d)[0].id), worst = play((d) => left(d).at(-1).id);
  assert.ok(best > worst + 25, `${best} against ${worst}`);
});

test('steals went late and reaches went early', () => {
  const d = takenAt(board[8].id, 21), r = results(d, ctx);
  assert.equal(r.steals[0].p.id, board[8].id);
  const e = results(makePick(takenAt(board[0].id, 1), board[150].id), ctx);
  assert.equal(e.reaches[0].p.id, board[150].id);
});

test('trade results count value in and out for each side', () => {
  let d = start({ trades: 'normal' });
  const g = [{ type: 'pick', id: d.slots[3].id }], h = [{ type: 'pick', id: d.slots[6].id }, { type: 'pick', id: '2028-1-ATL' }];
  d = trade(d, { a: 'NYJ', b: 'ATL', gives: g, gets: h }, ctx);
  d = makePick(d, board[0].id);
  const net = results(d, ctx).teams.find((t) => t.team === 'NYJ').trades[0].net;
  assert.ok(Math.abs(net - (h.reduce((s, a) => s + assetValue(a, d, ctx), 0) - assetValue(g[0], d, ctx))) < 1);
});

test('after chart drops expiring players and marks drafted and acquired ones', () => {
  let d = start();
  const p = tradeable('ATL', d, ctx).find((x) => x.position !== 'QB');
  d = trade(d, { a: 'NYJ', b: 'ATL', gives: [{ type: 'pick', id: d.slots[3].id }], gets: [{ type: 'player', id: p.id }] }, ctx);
  d = makePick(d, board[0].id); // Miami
  const jets = depthChange(d, 'NYJ', ctx), fins = depthChange(d, 'MIA', ctx);
  assert.equal(jets[p.position].after.find((x) => x.name === p.name).how, 'trade');
  assert.ok(!jets[p.position].before.some((x) => x.name === p.name));
  assert.equal(fins[board[0].position].after.find((x) => x.name === board[0].name).how, 'draft');
  for (const pos of Object.values(jets)) { assert.ok(pos.after.every((x) => x.through !== 2026)); assert.ok(pos.leaving.every((x) => x.through === 2026)); }
});

test('real results import, and score the mock on teams, rounds and first-rounders', () => {
  const [a, b, c] = board, d = { ...start({ teams: [], trades: 'off' }) };
  const mock = makePick(makePick(makePick(d, a.id), b.id), c.id), [s1, s2] = mock.slots;
  const csv = `overall,round,team,player,school\n1,1,${s1.owner},${a.name},${a.school}\n2,1,${s1.owner},${b.name},\n40,2,${s2.owner},${c.name},\n41,2,${s2.owner},Nobody Real,\n`;
  const real = applyResultsCsv(csv, '2027-04-25'), r = accuracy(mock, real, board);
  assert.deepEqual([r.teamMatches.length, r.roundMatches.length, r.firstRound.hit, r.firstRound.total], [1, 2, 2, 2]);
  assert.deepEqual(r.unknown, ['Nobody Real']);
  assert.deepEqual(validateResults(real, teams), []);
});

test('bad results files are refused', () => {
  assert.throws(() => applyResultsCsv('overall,team\n1,NYJ\n'), /Missing columns/);
  const bad = applyResultsCsv('overall,round,team,player,school\n1,1,XXX,A B,\n1,9,NYJ,C D,\n');
  assert.equal(validateResults(bad, teams).length, 3);
});

test('saved drafts can be listed, reopened, renamed and deleted, trades included', () => {
  const store = createStore(() => { throw new Error('blocked'); }), h = createHistory(store), d = full(4);
  assert.ok(d.trades.length > 0);
  h.save({ ...d, id: 'x1' }, 'Mock one'); h.save({ ...full(5), id: 'x2' }, 'Mock two'); h.save({ ...d, id: 'x1' });
  assert.deepEqual(h.list().map((x) => x.name), ['Mock one', 'Mock two']);
  assert.deepEqual(h.open('x1'), { ...d, id: 'x1' });
  h.rename('x2', 'Later'); h.remove('x1');
  assert.deepEqual(h.list().map((x) => x.name), ['Later']); assert.equal(h.open('x1'), null);
});

test('text and CSV copies hold every pick', () => {
  const d = full(6), text = asText(d, ctx, ['NYJ']), rows = parseCsv(asCsv(d, ctx));
  assert.equal(rows.length, d.picks.length);
  assert.deepEqual(Object.keys(rows[0]), ['overall', 'round', 'pick', 'team', 'player', 'position', 'school', 'consensus_rank', 'grade']);
  assert.match(text, /New York Jets/);
  const mine = d.slots.filter((s) => s.owner === 'NYJ');
  for (const s of mine) assert.match(text, new RegExp(`\\b${s.overall}\\. `));
});

test('taking the best player on the board first overall is an A-range pick when it fits a need', () => {
  const g = gradePick(takenAt(board[0].id, 1), 0, ctx);
  assert.match(g.grade, /^(A|B\+)/); assert.match(g.text[0], /highest-ranked player left/);
});

test('pick grades use most of the scale', () => {
  const seen = {};
  for (let seed = 1; seed <= 6; seed++) for (const x of results(full(seed), ctx).graded) seen[x.grade[0]] = (seen[x.grade[0]] ?? 0) + 1;
  const n = Object.values(seen).reduce((a, b) => a + b, 0);
  assert.ok(seen.A / n > 0.08 && seen.C / n > 0.1 && seen.B / n < 0.7, JSON.stringify(seen));
});

test('a second drafted quarterback never grades above a C+, however far he fell', () => {
  let d = start({ teams: [], trades: 'off' });
  const qbs = board.filter((p) => p.position === 'QB'), rest = board.filter((p) => p.rank && p.position !== 'QB');
  const jets = d.slots.flatMap((s, i) => (s.owner === 'NYJ' ? [i] : []));
  for (let i = 0; i <= jets[4]; i++) d = makePick(d, i === jets[0] ? qbs[0].id : i === jets[4] ? qbs[1].id : rest.shift().id);
  assert.ok(gradePick(d, jets[4], ctx).score < 72, gradePick(d, jets[4], ctx).grade);
});

test('a mid-round rookie does not push a proven starter down the depth chart', () => {
  let d = start({ teams: [], trades: 'off' });
  const rb = board.find((p) => p.position === 'RB' && p.rank > 55), rest = board.filter((p) => p.rank && p.position !== 'RB');
  const at = d.slots.findIndex((s) => s.owner === 'NYJ' && s.round === 3);
  for (let i = 0; i <= at; i++) d = makePick(d, i === at ? rb.id : rest.shift().id);
  assert.deepEqual(depthChange(d, 'NYJ', ctx).RB.after.slice(0, 2).map((x) => x.name), ['Breece Hall', rb.name]);
});
