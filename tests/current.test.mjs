// Guards against old projections: only recent boards, recent needs lists and 2026 results may feed the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildBoard, currentBoards } from '../src/engine/board.js';
import { teamNeeds, evidence, currentLists } from '../src/engine/needs.js';
import { validateFile } from '../src/data/validate.js';

const load = (f) => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const prospects = load('prospects.json'), teamFile = load('teams.json'), teams = teamFile.teams, players = load('players.json').players, lists = load('sources/needs.json');
const file = (boards, list) => ({ lastUpdated: '2026-12-30', boards, prospects: list.map(([name, ranks]) => ({ id: name, name, position: 'WR', status: 'eligible', ranks })) });
const starter = (x) => ({ id: x.id ?? 'a', name: 'Al Test', team: 'AAA', position: 'QB', birthDate: '1998-01-01', exp: 5, pick: 100, contract: { through: 2029 }, ...x });
const rate = (r) => new Map([['a', { rating: r }], ['b', { rating: r }]]);

test('a board older than a month, or with no known date, does not count', () => {
  const f = file([{ id: 'New', size: 5, date: '2026-12-20' }, { id: 'Old', size: 5, date: '2026-08-26' }, { id: 'None', size: 5, date: null }, { id: 'Proved', size: 5, date: null, after: '2026-12-14' }],
    [['Riser', { New: 1, Proved: 1, Old: 5, None: 5 }], ['Faded', { New: 5, Proved: 5, Old: 1, None: 1 }]]);
  assert.deepEqual(currentBoards(f).map((b) => b.id), ['New', 'Proved']);
  const [a, b] = buildBoard(f);
  assert.equal(a.name, 'Riser');
  assert.deepEqual([a.high, a.low, a.boardCount, b.high], [1, 1, 2, 5]);
});

test('an older data file with no board dates still works', () => {
  assert.equal(currentBoards(file([{ id: 'A', size: 5, date: null }], [])).length, 1);
});

test('validation points out a board that is too old to count', () => {
  const d = structuredClone(prospects);
  d.boards.push({ id: 'Stale', name: 'Stale', size: 50, date: '2026-08-26', via: null });
  assert.ok(validateFile('prospects', d).warnings.some((w) => /Stale.*not counted/.test(w)));
});

test('every board in the data is current, and players who left the class are off the board', () => {
  assert.equal(currentBoards(prospects).length, prospects.boards.length);
  assert.ok(prospects.boards.length >= 5);
  const board = buildBoard(prospects);
  for (const name of ['Dante Moore', 'LaNorris Sellers', 'Kade Pieper']) assert.equal(board.find((p) => p.name === name)?.rank ?? null, null, name);
});

test('a needs list from before this season does not count', () => {
  const l = [{ id: 'x', date: '2026-12-29' }, { id: 'y', date: '2026-03-20' }];
  assert.deepEqual(currentLists(l, '2026-12-30').map((x) => x.id), ['x']);
  assert.equal(currentLists(lists.lists, lists.lastUpdated).length, lists.lists.length);
});

test('a weak or expiring starter raises a need and a settled young quarterback lowers it', () => {
  const at = (x, r) => evidence('AAA', 'QB', [starter(x)], rate(r), 2026).need;
  assert.ok(at({}, 55) > at({}, 85) + 4);
  assert.ok(at({ contract: { through: 2026 } }, 78) > at({}, 78) + 1);
  assert.ok(at({ birthDate: '1988-01-01' }, 78) > at({}, 78));
  assert.ok(at({ exp: 0, pick: 1 }, 55) <= 2);
  assert.equal(evidence('AAA', 'QB', [], new Map(), 2026).need, 10);
});

test('needs combine the lists with roster evidence and say why', () => {
  const use = [{ id: 'c', name: 'List One', date: '2026-12-29', teams: { AAA: { QB: 10 } } }];
  const { needs, why } = teamNeeds('AAA', [starter({ contract: { through: 2026 } })], rate(60), use, 2026);
  assert.ok(needs.QB >= 8, String(needs.QB));
  assert.match(why.QB, /List One/);
  assert.match(why.QB, /Al Test.*2026/);
});

test('stored needs match the calculation, so nothing older is mixed in', async () => {
  const { ratePlayers } = await import('../src/engine/ratings.js');
  const r = ratePlayers(players, 2026);
  for (const t of teams) assert.deepEqual(t.needs, teamNeeds(t.id, players, r, currentLists(lists.lists, teamFile.lastUpdated), 2026).needs, t.id);
});

test('teams with a quarterback drafted early in 2025 or 2026 are not quarterback shoppers', () => {
  const need = (id) => teams.find((t) => t.id === id).needs.QB;
  for (const id of ['LV', 'NO', 'TEN']) assert.ok(need(id) <= 3, `${id} ${need(id)}`);
  for (const id of ['MIA', 'NYJ', 'ARI']) assert.ok(need(id) >= 7, `${id} ${need(id)}`);
});
