// The targets come from the drafts of 2015 to 2018 and 2026. See README "How AI teams pick".
import test from 'node:test';
import assert from 'node:assert/strict';
import { board, ctx, start, teams } from './trades-setup.mjs';
import { advance, choose } from '../src/engine/ai.js';
import { isMine, makePick, onClock } from '../src/engine/draft.js';
import { gradePick, results } from '../src/engine/grades.js';

const N = 40, SPECIAL = ['K', 'P', 'LS'], byId = new Map(board.map((p) => [p.id, p])), picks = [];
for (let seed = 1; seed <= N; seed++) { const d = advance(start({ seed, teams: [], trades: 'off' }), ctx); d.picks.forEach((x, i) => picks.push({ p: byId.get(x.prospect), at: i + 1, round: d.slots[i].round, seed, i })); }
const share = (list, f) => (100 * list.filter(f).length) / list.length, ranked = (a, b) => picks.filter((x) => x.p.rank >= a && x.p.rank <= b);
const between = (x, a, b, what) => assert.ok(x >= a && x <= b, `${what}: ${x.toFixed(1)}, expected ${a} to ${b}`);
const near = (n) => (x) => Math.abs(x.at - x.p.rank) <= n, fell = (n) => (x) => x.at - x.p.rank > n, rose = (n) => (x) => x.p.rank - x.at > n;

test('top prospects rarely fall far', () => {
  between(share(ranked(1, 10), near(25)), 95, 100, 'top 10 within 25 spots');
  between(share(ranked(1, 5), (x) => x.at > 20), 0, 2, 'top five gone after pick 20');
  between(share(ranked(21, 32), near(10)), 40, 70, 'rank 21 to 32 within 10 spots');
});
test('the middle of the draft holds real surprises', () => {
  between(share(ranked(33, 63), near(10)), 22, 45, 'rank 33 to 63 within 10 spots');
  between(share(ranked(33, 63), fell(25)), 14, 30, 'rank 33 to 63 falling more than 25');
  between(share(ranked(64, 127), near(25)), 34, 54, 'rank 64 to 127 within 25 spots');
  between(share(ranked(64, 127), fell(25)), 26, 45, 'rank 64 to 127 falling more than 25');
  between(share(ranked(128, 255), rose(25)), 35, 60, 'rank 128 to 255 rising more than 25');
});
test('teams draft some players the boards had going undrafted', () => between(share(picks, (x) => x.p.rank > 255), 13, 24, 'share ranked past 255'));

test('kickers, punters and long snappers go late and about as often as in real drafts', () => {
  const s = picks.filter((x) => SPECIAL.includes(x.p.position));
  between(s.length / N, 3, 6.5, 'specialists a draft'); assert.ok(s.every((x) => x.round >= 4));
});
test('AI teams trade about as often as real teams', () => {
  let all = 0, first = 0;
  for (let seed = 1; seed <= 12; seed++) { const { trades } = advance(start({ seed, teams: [], trades: 'normal' }), ctx); all += trades.length / 12; first += trades.filter((t) => t.at < 32).length / 12; }
  between(all, 26, 42, 'trades a draft'); between(first, 4, 9, 'trades in round 1');
});
test('a team I control is never handed a specialist when my time runs out', () => {
  for (let seed = 1; seed <= 6; seed++) { let d = start({ seed, teams: teams.map((t) => t.id), trades: 'off' }); while (onClock(d)) { assert.ok(isMine(d, onClock(d))); const p = choose(d, ctx); assert.ok(!SPECIAL.includes(p.position)); d = makePick(d, p.id); } }
});
test('teams share a view of a player, so one who falls is passed by most of them', () => {
  // The same player's fall differs from draft to draft, and stays the same within one.
  const p = board[49], at = Array.from({ length: N }, (_, k) => picks.find((x) => x.seed === k + 1 && x.p.id === p.id)?.at ?? 999);
  assert.ok(Math.max(...at) - Math.min(...at) > 30);
});
test('a specialist is not graded or listed as a reach, because boards rarely rank them', () => {
  const x = picks.find((y) => SPECIAL.includes(y.p.position)), d = advance(start({ seed: x.seed, teams: [], trades: 'off' }), ctx), g = gradePick(d, x.i, ctx);
  assert.equal(g.parts.value, 75); assert.doesNotMatch(g.text.join(' '), /earlier than the consensus/); assert.match(g.text[0], /Boards rank few/);
  assert.ok(results(d, ctx).reaches.every((y) => !SPECIAL.includes(y.p.position)));
});
