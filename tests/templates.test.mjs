import test from 'node:test';
import assert from 'node:assert/strict';
import { load, teams } from './helpers.mjs';
import { applyOwnershipCsv, applyCompCsv } from '../src/data/templates.js';
import { validateFile } from '../src/data/validate.js';

const picks = load('data/picks.json');
test('ownership CSV changes only the listed picks and records the source', () => {
  const out = applyOwnershipCsv(picks, 'season,round,original,owner,date,source,note\n2027,7,ATL,SEA,2025-08-26,Spotrac,Condition met\n');
  const p = out.picks.find((x) => x.id === '2027-7-ATL');
  assert.equal(p.owner, 'SEA'); assert.equal(p.status, 'confirmed'); assert.equal(p.history.at(-1).source, 'Spotrac');
  assert.equal(picks.picks.find((x) => x.id === '2027-7-ATL').owner, 'ATL');
  assert.deepEqual(validateFile('picks', out, { teams }).errors, []);
});
test('ownership CSV rejects a pick that does not exist', () => {
  assert.throws(() => applyOwnershipCsv(picks, 'season,round,original,owner,date,source,note\n2027,9,ATL,SEA,,Spotrac,\n'), /row 2/i);
});
test('comp CSV replaces all projected comps with the official list', () => {
  const out = applyCompCsv(picks, 'season,round,order,owner,kind,note\n2027,3,1,PHI,compensatory,\n2027,3,2,SEA,special,\n', { official: true });
  assert.equal(out.compensatory.length, 2);
  assert.ok(out.compensatory.every((c) => c.status === 'official'));
  assert.deepEqual(validateFile('picks', out, { teams }).errors, []);
});
