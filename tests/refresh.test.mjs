import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshPlayers } from '../src/data/player-stats.js';
import { validateFile } from '../src/data/validate.js';
import { load } from './helpers.mjs';

const file = load('data/players.json'), teams = load('data/teams.json').teams, qb = file.players.find((p) => p.name === 'Josh Allen');
const rows = (o = {}) => ({
  roster: [{ gsis_id: qb.id, pfr_id: 'AlleJo02', team: 'NYJ', status: 'ACT', status_description_abbr: 'A01' }],
  stats: [{ player_id: qb.id, season_type: 'REG', recent_team: 'NYJ', games: '16', completions: '400', attempts: '500', passing_yards: '4500', passing_tds: '40', passing_interceptions: '9' }],
  snaps: [{ pfr_player_id: 'AlleJo02', game_type: 'REG', offense_snaps: '60', offense_pct: '1', defense_snaps: '0', defense_pct: '0' }],
  injuries: [{ gsis_id: qb.id, week: '17', report_status: 'Questionable', report_primary_injury: 'Foot', practice_primary_injury: '' }], advDef: [], advPass: [], advRush: [], ...o,
});

test('a refresh updates team, injury and this season, and keeps contract, honors and past seasons', () => {
  const r = refreshPlayers({ ...file, players: [qb] }, rows(), 2026, '2027-01-05'), p = r.data.players[0], before = qb.stats.find((s) => s.y === 2026);
  assert.deepEqual([r.updated, r.moved, r.missing.length], [1, 1, 0]);
  assert.equal(p.team, 'NYJ'); assert.deepEqual(p.injury, { status: 'Questionable', part: 'Foot' });
  assert.equal(p.stats[0].yds, 4500); assert.equal(p.career.yds, qb.career.yds - before.yds + 4500);
  assert.deepEqual(p.stats.slice(1), qb.stats.slice(1)); assert.deepEqual(p.contract, qb.contract); assert.deepEqual(p.honors, qb.honors);
  assert.deepEqual(validateFile('players', r.data, { teams }).errors, []);
});

test('a player missing from the new roster file is reported and left alone', () => {
  const r = refreshPlayers({ ...file, players: [qb] }, rows({ roster: [] }), 2026, '2027-01-05');
  assert.deepEqual(r.missing, ['Josh Allen']); assert.deepEqual(r.data.players[0], qb);
});

test('player files are checked for broken stats, honors, sizes and injuries', () => {
  const bad = (patch) => validateFile('players', { ...file, players: [{ ...qb, ...patch }] }, { teams }).errors.length;
  assert.equal(bad({}), 0);
  for (const patch of [{ stats: undefined }, { stats: [{ y: 2026, yds: 'many' }] }, { honors: null }, { honors: [{ y: 2025, h: 'MVP' }] }, { height: 'tall' }, { injury: 'knee' }, { contract: { ...qb.contract, cap2026: 'x' } }]) assert.equal(bad(patch), 1, JSON.stringify(patch));
});
