import test from 'node:test';
import assert from 'node:assert/strict';
import { load, teams } from './helpers.mjs';
import { parseCsv } from '../src/data/csv.js';
import { scheduleFromGames } from '../src/data/nflverse.js';
import { validateFile, validateAll } from '../src/data/validate.js';

test('CSV parsing handles quotes, commas and blank fields', () => {
  assert.deepEqual(parseCsv('a,b,c\n"x, y","say ""hi""",\n'), [{ a: 'x, y', b: 'say "hi"', c: '' }]);
});
test('unplayed games keep null scores, never zero', () => {
  const [g] = scheduleFromGames([{ game_id: '2026_18_DAL_WAS', season: '2026', game_type: 'REG', week: '18', gameday: '2027-01-10', gametime: '13:00', away_team: 'LA', home_team: 'WAS', away_score: '', home_score: '' }], 2026);
  assert.equal(g.homeScore, null);
  assert.equal(g.awayScore, null);
  assert.equal(g.away, 'LAR');
});
test('shipped data files are valid', () => {
  const files = Object.fromEntries(['teams', 'schedule', 'picks', 'prospects', 'players', 'meta'].map((n) => [n, load(`data/${n}.json`)]));
  assert.deepEqual(validateAll(files).errors, []);
});
test('validation reports an unknown team and a half-entered score', () => {
  const bad = { schemaVersion: 1, season: 2026, source: 'x', lastUpdated: '2026-12-29', games: [{ id: 'g', week: 1, type: 'REG', date: '2026-09-10', away: 'XXX', home: 'BUF', awayScore: 3, homeScore: null }] };
  const { errors } = validateFile('schedule', bad, { teams });
  assert.ok(errors.some((e) => e.includes('XXX')));
  assert.ok(errors.some((e) => e.includes('one score')));
});
test('validation reports a pick whose history does not reach its owner', () => {
  const picks = structuredClone(load('data/picks.json'));
  picks.picks[0].owner = 'NYG'; picks.picks[0].history = [];
  assert.ok(validateFile('picks', picks, { teams }).errors.some((e) => e.includes(picks.picks[0].id)));
});
test('validation survives input that is not a data file', () => {
  for (const junk of [null, [], 'text', { games: 5 }]) assert.ok(validateFile('schedule', junk, { teams }).errors.length);
});

test('team needs, tendencies and depth charts are checked', () => {
  const file = load('data/teams.json');
  assert.deepEqual(validateFile('teams', file).errors, []);
  const broken = structuredClone(file);
  broken.teams[0].needs.QB = 11; broken.teams[1].tendencies.tradeUp = null; broken.teams[2].depth.QB = [{}]; broken.teams[3].gm = null;
  assert.equal(validateFile('teams', broken).errors.length, 4);
});

test('player records are checked', () => {
  const file = load('data/players.json');
  assert.deepEqual(validateFile('players', file, { teams }).errors, []);
  const broken = structuredClone(file);
  broken.players[0].team = 'XXX'; broken.players[1].id = broken.players[2].id; broken.players[3].position = 'QQ'; broken.players[4].snaps = 7;
  broken.players.find((p) => p.contract).contract.through = 'soon';
  assert.equal(validateFile('players', broken, { teams }).errors.length, 5);
});
