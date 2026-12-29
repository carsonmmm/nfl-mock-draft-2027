import test from 'node:test';
import assert from 'node:assert/strict';
import { load, teams, mini } from './helpers.mjs';
import { buildTable, rankDivision, playoffSeeds } from '../src/engine/standings.js';
import { computeDraftOrder } from '../src/engine/draft-order.js';

for (const year of [2024, 2025]) {
  const season = load(`tests/fixtures/season-${year}.json`);
  const result = computeDraftOrder({ teams, games: season.games });
  for (let round = 1; round <= 7; round++) {
    test(`${year} season reproduces the official ${year + 1} draft order, round ${round}`, () => {
      const gone = season.forfeited?.[round] ?? [];
      assert.deepEqual(result.rounds[round].filter((t) => !gone.includes(t)), season.order[round]);
    });
  }
  test(`${year} season is labelled final`, () => assert.equal(result.status, 'final'));
}

test('the 2025 playoff field is seeded correctly', () => {
  const season = load('tests/fixtures/season-2025.json');
  const table = buildTable(teams, season.games);
  const field = [...playoffSeeds(table, 'AFC'), ...playoffSeeds(table, 'NFC')].sort();
  const actual = [...new Set(season.games.filter((g) => g.type !== 'REG').flatMap((g) => [g.away, g.home]))].sort();
  assert.deepEqual(field, actual);
});

test('a tie game counts as half a win and half a loss', () => {
  const table = buildTable(teams, mini([['BUF', 20, 'MIA', 20], ['BUF', 20, 'NE', 10]]));
  assert.equal(table.get('BUF').pct, 0.75);
});

test('head-to-head breaks a two-club division tie', () => {
  const table = buildTable(teams, mini([['BUF', 21, 'MIA', 10], ['BUF', 0, 'KC', 30], ['MIA', 40, 'KC', 3]]));
  assert.deepEqual(rankDivision(table, ['MIA', 'BUF']), ['BUF', 'MIA']);
});

test('an unfinished season is projected and still ranks all 32 teams once', () => {
  const season = load('tests/fixtures/season-2025.json');
  const r = computeDraftOrder({ teams, games: season.games.filter((g) => g.week <= 12) });
  assert.equal(r.status, 'projected');
  for (let i = 1; i <= 7; i++) assert.equal(new Set(r.rounds[i]).size, 32);
});

test('a chosen playoff winner overrides the projected one', () => {
  const games = load('tests/fixtures/season-2025.json').games.filter((g) => g.type === 'REG');
  const base = computeDraftOrder({ teams, games });
  const m = base.bracket.find((x) => x.round === 'SB');
  const r = computeDraftOrder({ teams, games, playoffPicks: { [m.key]: m.loser } });
  assert.equal(r.rounds[1][31], m.loser);
  assert.equal(r.rounds[1][30], m.winner);
});

test('an unusable playoff pick from an old matchup is ignored', () => {
  const games = load('tests/fixtures/season-2025.json').games.filter((g) => g.type === 'REG');
  const base = computeDraftOrder({ teams, games });
  const r = computeDraftOrder({ teams, games, playoffPicks: { 'SB:NYJ-TEN': 'NYJ' } });
  assert.deepEqual(r.rounds, base.rounds);
});

test('the 2026 season through Week 16 matches the published reference order', () => {
  const f = load('tests/fixtures/season-2026-week16.json');
  const r = computeDraftOrder({ teams, games: f.games });
  assert.deepEqual(r.first.map((x) => x.team), f.reference);
  assert.equal(r.status, 'projected');
});
