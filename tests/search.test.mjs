import test from 'node:test';
import assert from 'node:assert/strict';
import { search } from '../src/engine/names.js';
import { load, teams } from './helpers.mjs';

const nick = new Map(teams.map((t) => [t.id, t.nickname]));
const prospects = load('data/prospects.json').prospects, nfl = load('data/players.json').players.map((p) => ({ name: p.name, school: nick.get(p.team) }));
const names = (list, q) => search(list, q).list.map((p) => p.name);

test('exact matches are used on their own, in the order given', () => {
  const l = [{ name: 'Al Smithe', school: 'B' }, { name: 'Bo Smith', school: 'A' }, { name: 'Cy Smitt', school: 'A' }];
  assert.deepEqual(search(l, 'smith'), { list: l.slice(0, 2), close: false });
  assert.deepEqual(search(l, ''), { list: l, close: false });
  assert.deepEqual(search(l, '  '), { list: l, close: false });
});

test('common misspellings find the right prospect', () => {
  for (const [q, name] of [['jeremiah smiht', 'Jeremiah Smith'], ['jeremia smth', 'Jeremiah Smith'], ['lenard moore', 'Leonard Moore'], ['charlie beker', 'Charlie Becker'], ['jordan seeton', 'Jordan Seaton']]) {
    const r = search(prospects, q);
    assert.equal(r.close, true, q); assert.deepEqual(r.list.map((p) => p.name), [name], q);
  }
});

test('common misspellings find the right NFL player', () => {
  for (const [q, name] of [['patrik mahomes', 'Patrick Mahomes'], ['micha parsons', 'Micah Parsons'], ['josh alen', 'Josh Allen'], ['amonra', 'Amon-Ra St. Brown'], ['ceedee lam', 'CeeDee Lamb'], ['mahommes', 'Patrick Mahomes'], ['jamar chase', "Ja'Marr Chase"]]) assert.ok(names(nfl, q).includes(name), `${q}: ${names(nfl, q).slice(0, 5)}`);
});

test('a wrong word still counts when it is only half typed', () => assert.ok(names(nfl, 'mahomm').includes('Patrick Mahomes')));

test('only the closest names are shown', () => assert.ok(names(nfl, 'patrik mahomes').length <= 2));

test('schools and teams can be misspelled too', () => {
  assert.ok(search(prospects, 'alabma').list.every((p) => p.school.includes('Alabama')));
  assert.ok(search(prospects, 'alabma').list.length > 3);
});

test('short words and nonsense get no guesses', () => {
  for (const q of ['qx', 'qxj', 'zzzz', 'xqzwvk', 'smith zzzzzz']) assert.deepEqual(search(nfl, q), { list: [], close: false }, q);
});

test('a search stays fast on every NFL player', () => {
  const t = performance.now();
  for (let i = 0; i < 10; i++) search(nfl, 'christain mcafrey');
  assert.ok((performance.now() - t) / 10 < 60);
});
