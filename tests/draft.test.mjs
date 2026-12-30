import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';
import { computeDraftOrder } from '../src/engine/draft-order.js';
import { resolveSlots } from '../src/engine/ownership.js';
import { buildBoard } from '../src/engine/board.js';
import { createDraft, isMine, makePick, nextMine, onClock, pickSeconds, slides, undoMyPick } from '../src/engine/draft.js';
import { advance, choose, needsNow, settledQB } from '../src/engine/ai.js';

const teams = load('data/teams.json').teams, teamById = new Map(teams.map((t) => [t.id, t]));
const order = computeDraftOrder({ teams, games: load('data/schedule.json').games });
const slots = resolveSlots(load('data/picks.json'), order.rounds, { season: 2027 });
const board = buildBoard(load('data/prospects.json')).filter((p) => p.rank);
const ctx = { board, teamById };
const byId = new Map(board.map((p) => [p.id, p]));
const start = (config = {}, seed = 1) => createDraft({ slots, seed, config: { teams: ['NYJ'], rounds: 7, trades: 'off', chart: 'modern', ...config } });

test('a draft uses only the chosen rounds and starts at pick 1', () => {
  const d = start({ rounds: 2 });
  assert.ok(d.slots.every((s) => s.round <= 2));
  assert.equal(onClock(d).overall, 1);
});

test('a player cannot be drafted twice', () => {
  const d = makePick(start(), board[0].id);
  assert.equal(onClock(d).overall, 2);
  assert.throws(() => makePick(d, board[0].id), /already drafted/);
});

test('a finished draft accepts no more picks', () => {
  let d = start({ teams: [], rounds: 1 });
  d = advance(d, ctx);
  assert.equal(onClock(d), null);
  assert.throws(() => makePick(d, board[400].id), /over/);
});

test('AI teams pick until my team is on the clock', () => {
  const d = advance(start(), ctx);
  assert.equal(onClock(d).owner, 'NYJ');
  assert.ok(isMine(d, onClock(d)));
  assert.equal(nextMine(d).overall, onClock(d).overall);
  assert.equal(d.picks.length, onClock(d).overall - 1);
});

test('undo goes back to my last pick and is unavailable before it', () => {
  const mine = advance(start(), ctx);
  assert.equal(undoMyPick(mine), null);
  const later = advance(makePick(mine, choose(mine, ctx).id), ctx);
  const back = undoMyPick(later);
  assert.equal(onClock(back).overall, onClock(mine).overall);
  assert.deepEqual(back.picks, mine.picks);
});

test('the same seed gives the same draft and another seed differs', () => {
  const run = (seed) => advance(start({ teams: [] }, seed), ctx).picks.map((p) => p.prospect).join();
  assert.equal(run(5), run(5));
  assert.notEqual(run(5), run(6));
});

test('a draft survives being saved as text', () => {
  const d = advance(start(), ctx);
  assert.deepEqual(advance(JSON.parse(JSON.stringify(d)), ctx), d);
});

test('realistic timer follows the NFL limits for each round', () => {
  assert.deepEqual([1, 2, 3, 6, 7].map((r) => pickSeconds('realistic', r)), [480, 420, 300, 300, 240]);
  assert.equal(pickSeconds('30', 1), 30);
  assert.equal(pickSeconds('off', 1), null);
});

test('slide alert: ranked 9th and still there at 21, but not one pick late', () => {
  const p = board[8], others = board.filter((x) => x !== p);
  let d = start({ teams: [] });
  for (let i = 0; i < 10; i++) d = makePick(d, others[i].id);
  assert.ok(!slides(d, board).some((x) => x.id === p.id));
  for (let i = 10; i < 20; i++) d = makePick(d, others[i].id);
  assert.equal(onClock(d).overall, 21);
  assert.ok(slides(d, board).some((x) => x.id === p.id));
});

test('drafting a position lowers that need, more so for an early pick', () => {
  const t = teams.find((x) => x.needs.WR > 6);
  const early = needsNow(t, [{ position: 'WR', round: 1 }]).WR, late = needsNow(t, [{ position: 'WR', round: 7 }]).WR;
  assert.ok(early < late && late < t.needs.WR);
});

test('settled young quarterbacks are recognised', () => {
  for (const id of ['LV', 'NE', 'TEN', 'WAS', 'NYG']) assert.ok(settledQB(teamById.get(id)), id);
  for (const id of ['NYJ', 'MIA', 'IND']) assert.ok(!settledQB(teamById.get(id)), id);
});

test('traits only matter once real test numbers exist', () => {
  const t = structuredClone(teamById.get('NYJ')), d = start({ teams: [] });
  const pick = (traits, b) => choose(d, { board: b, teamById: new Map(teamById).set(onClock(d).owner, { ...t, id: onClock(d).owner, tendencies: { ...t.tendencies, traits } }) }).id;
  assert.equal(pick(0, board), pick(10, board));
  // Two equal prospects at one position: only the broad jump separates them.
  const pair = ['good', 'poor'].map((id, i) => ({ ...board[0], id, rank: 1, position: 'WR', measurements: { broad: { value: i ? 110 : 135 } } }));
  let better = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const e = start({ teams: [] }, seed), owner = onClock(e).owner;
    better += choose(e, { board: pair, teamById: new Map([[owner, { ...t, id: owner, tendencies: { ...t.tendencies, traits: 10 } }]]) }).id === 'good';
  }
  assert.ok(better > 40, `better athlete taken ${better} of 60 times`);
});

test('a saved draft keeps only what it needs', () => assert.ok(JSON.stringify(start()).length < 50000));

test('200 seven-round drafts are complete, legal and believable', () => {
  const bad = [];
  let slid = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const d = advance(start({ teams: [] }, seed), ctx), got = {};
    assert.equal(d.picks.length, d.slots.length);
    assert.equal(new Set(d.picks.map((p) => p.prospect)).size, d.picks.length, 'a player was drafted twice');
    assert.equal(new Set(d.picks.map((p) => p.slot)).size, d.slots.length, 'a pick was used twice or lost');
    d.picks.forEach((x, i) => {
      const s = d.slots[i], p = byId.get(x.prospect), team = teamById.get(s.owner);
      assert.equal(x.slot, s.id);
      (got[s.owner] ??= []).push(p.position);
      if (s.overall <= 20 && p.rank > 60) bad.push(`${p.name} (${p.rank}) at ${s.overall}`);
      if (p.position === 'QB' && s.round <= 3 && settledQB(team)) bad.push(`${team.id} drafted a QB at ${s.overall}`);
      if (['K', 'P', 'LS'].includes(p.position) && s.round < 4) bad.push(`${p.position} at ${s.overall}`);
    });
    const at = new Map(d.picks.map((x, i) => [x.prospect, i + 1]));
    for (const p of board.slice(0, 5)) { const n = at.get(p.id) ?? 999; slid += n > 20; if (n > 40) bad.push(`${p.name} (${p.rank}) fell to ${n}`); }
    for (const [t, list] of Object.entries(got)) for (const q of ['QB', 'K', 'P', 'LS']) if (list.filter((x) => x === q).length > 1) bad.push(`${t} drafted two ${q}`);
  }
  assert.deepEqual(bad.slice(0, 10), []);
  assert.ok(slid <= 10, `a top-five prospect fell past pick 20 ${slid} times in 1,000`);
});
