import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/data/storage.js';

const fake = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
test('values survive a reload', () => {
  const backend = fake();
  createStore(() => backend).set('a', { x: 1 });
  assert.deepEqual(createStore(() => backend).get('a', null), { x: 1 });
});
test('the app keeps working in memory when storage is blocked', () => {
  const s = createStore(() => { throw new Error('denied'); });
  s.set('a', 5);
  assert.equal(s.get('a', 0), 5);
  assert.equal(s.persistent(), false);
});
test('a full disk is reported and the value stays usable', () => {
  const b = fake(); const real = b.setItem; let full = false;
  b.setItem = (k, v) => { if (full) throw new Error('quota'); real(k, v); };
  const s = createStore(() => b); full = true;
  assert.equal(s.set('a', 1), false);
  assert.equal(s.get('a', 0), 1);
});
test('corrupt saved data falls back to the default', () => {
  const b = fake(); b.setItem('mockdraft:a', '{oops');
  assert.equal(createStore(() => b).get('a', 'default'), 'default');
});
