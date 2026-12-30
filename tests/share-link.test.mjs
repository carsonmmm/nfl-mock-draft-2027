import test from 'node:test';
import assert from 'node:assert/strict';
import { readLink, draftLink, sharedCode, withUnranked } from '../src/data/share-link.js';
import { asCsv } from '../src/data/share.js';
import { results } from '../src/engine/grades.js';
import { fantasyResults } from '../src/engine/fantasy-grades.js';
import { advance } from '../src/engine/ai.js';
import { complete } from '../src/engine/fantasy.js';
import { load } from './helpers.mjs';
import { ctx, start } from './trades-setup.mjs';
import * as F from './fantasy-setup.mjs';

const finish = (d, c) => advance({ ...d, config: { ...d.config, teams: [] } }, c);
const as = (d, teams) => ({ ...d, config: { ...d.config, teams } });
const bare = (r) => JSON.parse(JSON.stringify(r, (k, v) => (['id', 'slot', 'label'].includes(k) && typeof v !== 'object' && /^(20|l\d|p\d|Projected)/.test(v ?? '') ? undefined : k === 'label' && v === null ? undefined : v)));
const DAY = '2026-12-30';
const real = (config, seed = 3) => as(finish(start({ seed, trades: 'many', ...config }), ctx), ['NYJ', 'DAL']);
const code = (d, c = ctx) => sharedCode(draftLink(d, c, DAY, 'https://x.test/'));

test('a seven-round draft with trades comes back with the same results', () => {
  const d = real({}), { draft, made } = readLink(code(d), () => ctx);
  assert.ok(d.trades.length > 10); assert.equal(made, DAY);
  assert.deepEqual(draft.config.teams, ['DAL', 'NYJ']); assert.equal(draft.config.chart, 'modern');
  assert.equal(asCsv(draft, ctx), asCsv(d, ctx));
  assert.deepEqual(bare(results(draft, ctx)), bare(results(d, ctx)));
  assert.deepEqual(draft.trades.map((t) => [t.at, t.a, t.b, t.gives.length, t.gets.length]), d.trades.map((t) => [t.at, t.a, t.b, t.gives.length, t.gets.length]));
});

test('short drafts keep traded later rounds, next year\'s picks and players', () => {
  let some = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const d = real({ rounds: 2, chart: 'traditional' }, seed), { draft } = readLink(code(d), () => ctx);
    some += d.trades.flatMap((t) => [...t.gives, ...t.gets]).filter((a) => a.type === 'pick' && !d.slots.some((s) => s.id === a.id)).length;
    assert.deepEqual(bare(results(draft, ctx)), bare(results(d, ctx)));
  }
  assert.ok(some > 0);
});

test('a fantasy draft comes back with the same results', () => {
  for (const [rounds, prospects] of [[22, false], [30, true]]) {
    const c = F.context(prospects), d = as(complete(F.start({ rounds, prospects, trades: 'many', order: [...F.ids].reverse() }), c), ['KC']);
    const { draft } = readLink(code(d, c), (x) => { assert.equal(!!x.config.prospects, prospects); return c; });
    assert.equal(draft.mode, 'fantasy'); assert.deepEqual(draft.slots, d.slots);
    assert.deepEqual(draft.picks, d.picks); assert.ok(d.trades.length > 0);
    assert.deepEqual(bare(fantasyResults(draft, c)), bare(fantasyResults(d, c)));
  }
});

test('links made before version 2 still open', () => {
  const old = load('tests/fixtures/link-v1.json'), { draft, made } = readLink(old.code, () => ctx);
  assert.equal(made, DAY); assert.equal(draft.trades.length, old.trades); assert.equal(asCsv(draft, ctx), old.csv);
  assert.equal(asCsv(readLink(code(draft), () => ctx).draft, ctx), old.csv); assert.ok(code(draft).length < old.code.length);
});

test('links fit in one chat message of 2,000 characters, even with many trades', () => {
  const size = (d, c) => draftLink(d, c, DAY, 'https://carsonmmm.github.io/nfl-mock-draft-2027/').length;
  assert.ok(size(real({ rounds: 1 }), ctx) < 500, String(size(real({ rounds: 1 }), ctx))); 
  for (let seed = 1; seed <= 12; seed++) { const n = size(real({}, seed), ctx); assert.ok(n < 2000, String(n)); }
});

test('the link starts at the page and text after it does no harm', () => {
  const l = draftLink(real({ rounds: 1 }), ctx, DAY, 'https://x.test/a/');
  assert.match(l, /^https:\/\/x\.test\/a\/#d=[\w-]+[a-z0-9]$/);
  assert.equal(sharedCode(l + '.'), sharedCode(l)); assert.equal(sharedCode('https://x.test/'), null); assert.equal(sharedCode('#main'), null);
});

test('a cut-off, changed or newer link is refused with a clear message', () => {
  const c = code(real({ rounds: 1 }));
  assert.throws(() => readLink(c.slice(0, -20), () => ctx), /incomplete/);
  assert.throws(() => readLink(c.slice(0, 40) + (c[40] === 'A' ? 'B' : 'A') + c.slice(41), () => ctx), /incomplete/);
  assert.throws(() => readLink('', () => ctx), /incomplete/);
});

test('a player who is no longer in the data is reported', () => {
  const d = real({ rounds: 1 }), less = { ...ctx, board: ctx.board.filter((p) => p.id !== d.picks[4].prospect) };
  assert.throws(() => readLink(code(d), () => less), /1 player.*no longer/);
});

test('a prospect who fell off every current board can still be shown', () => {
  const d = real({ rounds: 1 }), gone = ctx.board.find((p) => p.id === d.picks[4].prospect), board = ctx.board.filter((p) => p !== gone);
  const { rank, positionRank, round, score, high, low, boardCount, ...record } = gone;
  const more = withUnranked(board, [...board, record]);
  assert.equal(more.length, board.length + 1); assert.equal(more.at(-1).rank, board.length + 1);
  assert.equal(readLink(code(d), () => ({ ...ctx, board: more })).draft.picks[4].prospect, gone.id);
});

test('a prospect who went back to school is placed past the end of the board too', () => {
  const board = [{ id: 'a', rank: 1, round: 1 }, { id: 'b', rank: null, round: null, status: 'returning' }];
  assert.deepEqual(withUnranked(board, []).map((p) => [p.id, p.rank, p.round]), [['a', 1, 1], ['b', 2, 'UDFA']]);
});

test('an unfinished draft has no link', () => assert.throws(() => draftLink(start(), ctx, DAY, 'https://x.test/'), /finished/));
