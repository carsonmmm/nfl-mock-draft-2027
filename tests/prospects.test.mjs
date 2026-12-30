import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBoard, projectedRound, ageOn, compareBy } from '../src/engine/board.js';
import { textMatch } from '../src/engine/names.js';
import { careerTotals, statColumns } from '../src/engine/college-stats.js';
import { applyProspectCsv, applyCombine } from '../src/data/templates.js';
import { validateFile } from '../src/data/validate.js';

const boards = [{ id: 'A', size: 5, date: null }, { id: 'B', size: 3, date: null }];
const make = (id, position, ranks, extra = {}) => ({
  id, name: id.toUpperCase(), school: 'Test', position, class: 'JR', status: 'eligible', statusDate: null, statusSource: null, ranks,
  birthDate: null, measurements: {}, stats: [], report: null, proComparison: null, injuries: null, sources: ['s'], lastUpdated: '2026-12-29', review: null, ...extra,
});
const file = (prospects) => ({ schemaVersion: 1, lastUpdated: '2026-12-29', boards, sources: [{ id: 's', name: 'S', url: 'https://example.com' }], prospects });

test('players ranked by every board sort by their average', () => {
  const b = buildBoard(file([make('x', 'QB', { A: 2, B: 2 }), make('y', 'QB', { A: 1, B: 1 }), make('z', 'WR', { A: 3, B: 3 })]));
  assert.deepEqual(b.map((p) => [p.id, p.rank, p.positionRank]), [['y', 1, 1], ['x', 2, 2], ['z', 3, 1]]);
  assert.deepEqual([b[1].high, b[1].low, b[1].boardCount], [2, 2, 2]);
});
test('a player missing from a board counts as just outside it, never better than his own average', () => {
  const b = buildBoard(file([make('one', 'QB', { A: 1 }), make('both', 'QB', { A: 2, B: 1 }), make('deep', 'QB', { A: 5 })]));
  assert.deepEqual(b.map((p) => [p.id, p.score]), [['both', 1.5], ['one', 2.5], ['deep', 5]]);
});
test('returning players keep their record but lose their rank, and everyone below moves up', () => {
  const b = buildBoard(file([make('gone', 'QB', { A: 1, B: 1 }, { status: 'returning' }), make('x', 'QB', { A: 2, B: 2 })]));
  assert.deepEqual(b.map((p) => [p.id, p.rank, p.positionRank, p.round]), [['x', 1, 1, 1], ['gone', null, null, null]]);
});
test('projected round follows the picks in each round, then undrafted', () => {
  const ends = [32, 64, 99];
  assert.deepEqual([1, 32, 33, 99, 100, null].map((r) => projectedRound(r, ends)), [1, 1, 2, 3, 'UDFA', null]);
});
test('age is whole years on the given day', () => {
  assert.equal(ageOn('2005-04-30', '2027-04-29'), 21);
  assert.equal(ageOn('2005-04-29', '2027-04-29'), 22);
  assert.equal(ageOn(null, '2027-04-29'), null);
});
test('sorting puts missing values last in both directions', () => {
  const list = [make('a', 'QB', { A: 1 }, { measurements: { weight: { value: 200 } } }), make('b', 'QB', { A: 2 }), make('c', 'QB', { A: 3 }, { measurements: { weight: { value: 300 } } })];
  const b = buildBoard(file(list));
  assert.deepEqual([...b].sort(compareBy('weight', 1)).map((p) => p.id), ['a', 'c', 'b']);
  assert.deepEqual([...b].sort(compareBy('weight', -1)).map((p) => p.id), ['c', 'a', 'b']);
});
test('search ignores case, accents and punctuation, and covers school', () => {
  const p = make('p', 'QB', { A: 1 }, { name: "Trey'Dez Gréen Jr.", school: 'Texas A&M' });
  for (const q of ['treydez', 'GREEN', "trey'dez green", 'texas a&m', 'green texas', '']) assert.ok(textMatch(q, p.name, p.school), q);
  assert.ok(!textMatch('smith', p.name, p.school));
});

const head = 'name,school,status,statusDate,birthDate,height,weight,arm,hand,wingspan,forty,tenSplit,vertical,broad,threeCone,shuttle,bench,measuredAt,proComparison,strengths,weaknesses,summary,injuries,source\n';
test('prospect CSV changes only filled cells and records the source', () => {
  const before = file([make('x', 'QB', { A: 1 }, { measurements: { weight: { value: 210, type: 'school', source: 's' } } })]);
  const out = applyProspectCsv(before, head + "X,Test,Declared,2027-01-05,,,,33.5,,,4.41,,,,,,,Combine,,,,,,https://news.test/x\n");
  const p = out.prospects[0];
  assert.equal(p.status, 'declared'); assert.equal(p.statusDate, '2027-01-05'); assert.equal(p.statusSource, 'https://news.test/x');
  assert.deepEqual(p.measurements.forty, { value: 4.41, type: 'combine', source: 'https://news.test/x' });
  assert.equal(p.measurements.weight.value, 210);
  assert.equal(before.prospects[0].status, 'eligible');
  assert.deepEqual(validateFile('prospects', out).errors, []);
});
test('prospect CSV refuses unknown players, statuses, numbers and missing sources', () => {
  const f = file([make('x', 'QB', { A: 1 })]);
  assert.throws(() => applyProspectCsv(f, head + 'Nobody,Test,Declared,,,,,,,,,,,,,,,,,,,,,src\n'), /row 2.*Nobody/i);
  assert.throws(() => applyProspectCsv(f, head + 'X,Test,Gone,,,,,,,,,,,,,,,,,,,,,src\n'), /status/i);
  assert.throws(() => applyProspectCsv(f, head + 'X,Test,,,,,,,,,fast,,,,,,,Combine,,,,,,src\n'), /forty/i);
  assert.throws(() => applyProspectCsv(f, head + 'X,Test,,,,,,,,,4.4,,,,,,,,,,,,,src\n'), /measuredAt/i);
  assert.throws(() => applyProspectCsv(f, head + 'X,Test,Declared,,,,,,,,,,,,,,,,,,,,,\n'), /source/i);
});
test('official combine results fill the matching player and report the rest', () => {
  const f = file([make('x', 'QB', { A: 1 }, { name: 'Sam Smith Jr.', school: 'Ohio State' })]);
  const row = (o) => ({ season: '2027', player_name: 'Sam Smith', school: 'Ohio St.', ht: '6-4', wt: '222', forty: '4.41', bench: '', vertical: '38.5', broad_jump: '128', cone: '', shuttle: '', ...o });
  const { data, matched, unmatched } = applyCombine(f, [row({}), row({ player_name: 'Not Here' }), row({ season: '2026', forty: '4.9' })], 2027);
  const m = data.prospects[0].measurements;
  assert.deepEqual([m.height.value, m.weight.value, m.forty.value, m.vertical.value, m.broad.value, m.bench], [76, 222, 4.41, 38.5, 128, undefined]);
  assert.equal(m.forty.type, 'combine');
  assert.deepEqual([matched, unmatched], [1, ['Not Here (Ohio St.)']]);
});

test('prospect checks catch duplicates, bad values, missing sources and impossible ranks', () => {
  const errs = (p, d = {}) => validateFile('prospects', { ...file(p), ...d }).errors.join('\n');
  assert.equal(errs([make('x', 'QB', { A: 1 })]), '');
  assert.match(errs([make('x', 'QB', { A: 1 }), make('x', 'QB', { A: 2 })]), /appears twice/);
  assert.match(errs([make('x', 'QB', { A: 1 }), make('y', 'QB', { A: 1 })]), /board A.*rank 1/);
  assert.match(errs([make('x', 'QUARTERBACK', { A: 1 })]), /position/);
  assert.match(errs([make('x', 'QB', { Z: 1 })]), /unknown board/);
  assert.match(errs([make('x', 'QB', { A: 9 })]), /rank/);
  assert.match(errs([make('x', 'QB', {})]), /no board/);
  assert.match(errs([make('x', 'QB', { A: 1 }, { sources: [] })]), /source/);
  assert.match(errs([make('x', 'QB', { A: 1 }, { sources: ['nope'] })]), /source/);
  assert.match(errs([make('x', 'QB', { A: 1 }, { lastUpdated: null })]), /lastUpdated/);
  assert.match(errs([make('x', 'QB', { A: 1 }, { class: 'FR' })]), /three years/);
  assert.match(errs([make('x', 'QB', { A: 1 }, { measurements: { forty: { value: 44, type: 'combine', source: 's' } } })]), /forty/);
  assert.match(errs([make('x', 'QB', { A: 1 }, { measurements: { forty: { value: 4.4, type: 'guess', source: 's' } } })]), /forty/);
});

test('career totals add counts, keep the longest kick, and skip missing values', () => {
  const t = careerTotals([{ season: 2025, team: 'A', fgm: 10, fga: 12, fgLong: 50 }, { season: 2026, team: 'B', fgm: 5, fga: 8, fgLong: 44, xpm: 3 }]);
  assert.deepEqual(t, { fgm: 15, fga: 20, fgLong: 50, xpm: 3 });
  assert.equal(careerTotals([{ season: 2026, team: 'A', sacks: 4.5 }, { season: 2025, team: 'A', sacks: 0.1 }]).sacks, 4.6);
});
test('stat columns fit the position and compute rates from the totals', () => {
  const show = (pos, row) => Object.fromEntries(statColumns(pos).map((c) => [c.label, c.show(row)]));
  const qb = show('QB', { cmp: 286, att: 435, passYds: 3926, passTD: 34, int: 11, car: 50, rushYds: 181, rushTD: 5 });
  assert.equal(qb['Cmp/Att'], '286/435'); assert.equal(qb['Pct'], '65.7'); assert.equal(qb['Yds'], '3,926');
  assert.equal(show('RB', { car: 0, rushYds: 0 })['Avg'], '–');
  assert.equal(show('CB', { tkl: 20 })['Int'], '0');
  assert.equal(statColumns('OT'), null);
});
test('the built-in prospect file is valid and has at least 300 draft-eligible players', async () => {
  const { load } = await import('./helpers.mjs');
  const d = load('data/prospects.json');
  assert.deepEqual(validateFile('prospects', d).errors, []);
  const board = buildBoard(d), live = board.filter((p) => p.rank);
  assert.ok(live.length >= 300, `${live.length} players`);
  for (const pos of ['QB', 'RB', 'WR', 'TE', 'OT', 'OG', 'C', 'EDGE', 'DT', 'LB', 'CB', 'S', 'K', 'P', 'LS']) assert.ok(live.some((p) => p.position === pos), pos);
  assert.equal(live[0].name, 'Jeremiah Smith');
  assert.ok(live.every((p) => !['combine', 'proday'].includes(p.measurements.forty?.type)), 'no tests have happened yet');
});
