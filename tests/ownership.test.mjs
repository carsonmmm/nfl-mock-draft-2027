import test from 'node:test';
import assert from 'node:assert/strict';
import { load, teams } from './helpers.mjs';
import { resolveSlots } from '../src/engine/ownership.js';

const picks = load('data/picks.json');
const base = teams.map((t) => t.id).filter((t) => t !== 'DAL' && t !== 'GB');
const roundsWith = (dal, gb) => {
  const o = [...base];
  for (const [t, i] of [['DAL', dal], ['GB', gb]].sort((a, b) => a[1] - b[1])) o.splice(i - 1, 0, t);
  return Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((r) => [r, o]));
};
const first = (slots, original) => slots.find((s) => s.round === 1 && s.original === original);

test('Jets get the Cowboys pick when it is the earlier one', () => {
  const s = resolveSlots(picks, roundsWith(8, 18), { season: 2027 });
  assert.equal(first(s, 'DAL').owner, 'NYJ');
  assert.equal(first(s, 'GB').owner, 'DAL');
});
test('Jets get the Packers pick when it becomes the earlier one', () => {
  const s = resolveSlots(picks, roundsWith(18, 8), { season: 2027 });
  assert.equal(first(s, 'GB').owner, 'NYJ');
  assert.equal(first(s, 'DAL').owner, 'DAL');
});
test('a season has 224 regular picks and every id is unique', () => {
  const s = resolveSlots(picks, roundsWith(8, 18), { season: 2027, comp: false });
  assert.equal(s.length, 224);
  assert.equal(new Set(s.map((x) => x.id)).size, 224);
  assert.deepEqual(s.map((x) => x.overall), s.map((_, i) => i + 1));
});
test('projected comp picks follow the regular picks of their round and can be turned off', () => {
  const on = resolveSlots(picks, roundsWith(8, 18), { season: 2027, comp: true });
  const comps = on.filter((x) => x.kind !== 'regular');
  assert.equal(comps.length, picks.compensatory.filter((c) => c.season === 2027).length);
  assert.ok(comps.every((c) => c.round >= 3 && c.label.startsWith('Projected')));
  for (let r = 3; r <= 7; r++) {
    const kinds = on.filter((x) => x.round === r).map((x) => x.kind === 'regular');
    assert.equal(kinds.lastIndexOf(true), 31);
  }
});
test('2028 has 224 regular picks', () => {
  assert.equal(picks.picks.filter((p) => p.season === 2028).length, 224);
});
test('every ownership history is an unbroken chain from original team to owner', () => {
  for (const p of picks.picks) {
    let at = p.original;
    for (const h of p.history) { assert.equal(h.from, at, p.id); at = h.to; }
    assert.equal(at, p.owner, p.id);
  }
});
