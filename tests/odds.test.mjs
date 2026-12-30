import test from 'node:test';
import assert from 'node:assert/strict';
import { load, teams, mini } from './helpers.mjs';
import { createOdds, percent, strengths, winChance } from '../src/engine/odds.js';
import { computeDraftOrder } from '../src/engine/draft-order.js';
import { applyPicks } from '../src/engine/scenario.js';

const { games } = load('tests/fixtures/season-2026-week16.json'), picks = load('data/picks.json'), last = load('tests/fixtures/season-2025.json').games;
const run = (o = {}, n = 300) => createOdds({ teams, games, picks, season: 2027, ...o }).step(n).read();
const sum = (list, k) => list.reduce((t, x) => t + x[k], 0), close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('better results give a higher strength, and blowouts count only so much', () => {
  const s = strengths(teams, mini([['BUF', 10, 'MIA', 27], ['NE', 0, 'NYJ', 70]]));
  assert.ok(s.get('MIA') > 0 && s.get('BUF') < 0); close(s.get('MIA'), s.get('NYJ')); assert.equal(s.get('KC'), 0);
});

test('a chosen winner without a score does not change strengths', () => {
  const g = mini([['BUF', 10, 'MIA', 27]]), more = [...g, { id: 'x', week: 2, type: 'REG', home: 'BUF', away: 'KC', homeScore: null, awayScore: null, pickedWinner: 'KC' }];
  assert.deepEqual([...strengths(teams, g)], [...strengths(teams, more)]);
});

test('even teams are a coin flip on neutral ground and home teams get a small edge', () => {
  close(winChance(0, 0, true), 0.5, 1e-6);
  assert.ok(winChance(0, 0) > 0.54 && winChance(0, 0) < 0.58); assert.ok(winChance(12, 0, true) > 0.8 && winChance(-12, 0, true) < 0.2);
});

test('the chances add up to the number of places', () => {
  const { runs, byPick, byTeam } = run();
  assert.equal(runs, 300); assert.equal(byPick.length, 32);
  close(sum(byPick, 'first'), 1); close(sum(byPick, 'top5'), 5); close(sum(byPick, 'top10'), 10); close(sum(byPick, 'playoffs'), 14);
  close(sum(byTeam, 'first'), 1); assert.ok(sum(byTeam, 'top5') <= 5 + 1e-9, 'a team with two top-5 picks counts once');
  for (const p of byPick) assert.ok(p.from <= p.to && p.average >= 1 && p.average <= 32 && p.from >= 1 && p.to <= 32 && p.first <= p.top5 && p.top5 <= p.top10);
});

test('owners are worked out in every run, so the conditional Jets pick can be either one', () => {
  const early = games.map((g) => (g.week > 9 ? { ...g, homeScore: null, awayScore: null } : g)); // by week 16 it can no longer switch
  const { byPick } = run({ games: early }), of = (t) => byPick.find((p) => p.original === t).owners;
  for (const t of ['DAL', 'GB']) { assert.ok(of(t).NYJ > 0 && of(t).DAL > 0, t); close(of(t).NYJ + of(t).DAL, 1); }
  close(of('DAL').NYJ + of('GB').NYJ, 1); assert.deepEqual(of('IND'), { NYJ: 1 });
});

test('the same data always gives the same odds', () => assert.deepEqual(run(), run()));

test('running in parts gives the same odds as running at once', () => {
  assert.deepEqual(createOdds({ teams, games, picks, season: 2027 }).step(100).step(200).read(), run());
});

test('chosen winners change the odds', () => {
  const lose = Object.fromEntries(games.filter((g) => g.homeScore == null && [g.home, g.away].includes('NYJ')).map((g) => [g.id, g.home === 'NYJ' ? g.away : g.home]));
  const win = Object.fromEntries(Object.keys(lose).map((id) => [id, 'NYJ'])), of = (p) => run({ games: applyPicks(games, p) }).byPick.find((x) => x.original === 'NYJ').average;
  assert.ok(of(lose) < of(win) - 2, `${of(lose)} ${of(win)}`);
});

test('a finished season has nothing left to chance', () => {
  const r = computeDraftOrder({ teams, games: last }), { byPick } = run({ games: last }, 20);
  assert.deepEqual([...byPick].sort((a, b) => a.average - b.average).map((p) => [p.original, p.from, p.to]), r.first.map((x, i) => [x.team, i + 1, i + 1]));
});

test('chosen playoff winners are kept', () => {
  const regular = last.filter((g) => g.type === 'REG'), sb = 'SB:NYJ-TEN';
  const m = computeDraftOrder({ teams, games: regular }).bracket.find((x) => x.round === 'WC');
  const { byPick } = run({ games: regular, playoffPicks: { [m.key]: m.loser, [sb]: 'NYJ' } }, 50), out = byPick.find((p) => p.original === m.winner);
  assert.ok(out.from >= 19 && out.to <= 24);
});

test('percentages never claim more certainty than the runs show', () => {
  assert.deepEqual([0, 0.0004, 0.004, 0.012, 0.5, 0.994, 0.9996, 1].map(percent), ['–', '<1%', '<1%', '1%', '50%', '99%', '>99%', '100%']);
});
