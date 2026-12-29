import test from 'node:test';
import assert from 'node:assert/strict';
import { load, teams } from './helpers.mjs';
import { applyPicks, countPicks } from '../src/engine/scenario.js';
import { computeDraftOrder } from '../src/engine/draft-order.js';
import { resolveSlots } from '../src/engine/ownership.js';

const { games } = load('tests/fixtures/season-2026-week16.json');
const picks = load('data/picks.json');

test('picking winners changes the order, and clearing them restores it', () => {
  const base = computeDraftOrder({ teams, games }).first.map((x) => x.team);
  const chosen = { '2026_17_BUF_MIA': 'MIA', '2026_18_MIA_NE': 'MIA' };
  const changed = computeDraftOrder({ teams, games: applyPicks(games, chosen) }).first.map((x) => x.team);
  assert.notDeepEqual(changed, base);
  assert.deepEqual(computeDraftOrder({ teams, games: applyPicks(games, {}) }).first.map((x) => x.team), base);
});
test('a pick never overrides a real result', () => {
  const g = games.find((x) => x.homeScore != null);
  const loser = g.homeScore > g.awayScore ? g.away : g.home;
  assert.equal(applyPicks(games, { [g.id]: loser }).find((x) => x.id === g.id).pickedWinner, undefined);
});
test('a pick for a team not in the game is ignored', () => {
  const out = applyPicks(games, { '2026_17_BUF_MIA': 'DAL' });
  assert.equal(countPicks(games, { '2026_17_BUF_MIA': 'DAL' }), 0);
  assert.equal(out.find((x) => x.id === '2026_17_BUF_MIA').pickedWinner, undefined);
});
test('real schedule scenario: Dallas winning out and Green Bay losing out switches the Jets pick', () => {
  const chosen = {};
  for (const g of games.filter((x) => x.homeScore == null)) {
    if ([g.home, g.away].includes('DAL')) chosen[g.id] = 'DAL';
    if ([g.home, g.away].includes('GB')) chosen[g.id] = g.home === 'GB' ? g.away : g.home;
  }
  const owner = (gs) => {
    const s = resolveSlots(picks, computeDraftOrder({ teams, games: gs }).rounds, { season: 2027 });
    return Object.fromEntries(['DAL', 'GB'].map((t) => { const x = s.find((y) => y.round === 1 && y.original === t); return [t, { owner: x.owner, at: x.overall }]; }));
  };
  const now = owner(games);
  assert.equal(now.DAL.owner, 'NYJ'); assert.equal(now.GB.owner, 'DAL');
  // Dallas can only reach 7-10 and Green Bay can only fall to 8-9, so also flip earlier Packers wins.
  const what = applyPicks(games, chosen).map((g) => ({ ...g }));
  let flips = 0;
  for (const g of what) if (flips < 4 && g.homeScore != null && [g.home, g.away].includes('GB') && (g.home === 'GB') === (g.homeScore > g.awayScore) && g.homeScore !== g.awayScore) { [g.homeScore, g.awayScore] = [g.awayScore, g.homeScore]; flips++; }
  const then = owner(what);
  assert.ok(then.GB.at < then.DAL.at);
  assert.equal(then.GB.owner, 'NYJ'); assert.equal(then.DAL.owner, 'DAL');
});
