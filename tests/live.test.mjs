// Runs on the current files in data/, which change every day, so it checks rules and never names or numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FILES, validateAll } from '../src/data/validate.js';
import { computeDraftOrder } from '../src/engine/draft-order.js';
import { resolveSlots } from '../src/engine/ownership.js';
import { buildBoard } from '../src/engine/board.js';
import { createDraft, futurePicks } from '../src/engine/draft.js';
import { advance } from '../src/engine/ai.js';
import { applyRatings, ratePlayers } from '../src/engine/ratings.js';
import { buildPool, complete, createFantasy, rosters, rules } from '../src/engine/fantasy.js';
import { playerCode } from '../src/data/share-link.js';
import { createOdds } from '../src/engine/odds.js';
import { currentLists, teamNeeds } from '../src/engine/needs.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const files = Object.fromEntries(FILES.map((n) => [n, load(n)])), { teams } = files.teams, { players } = files.players, { season, draftYear } = files.meta;
const teamById = new Map(teams.map((t) => [t.id, t])), ratings = applyRatings(players, {}, season), charts = load('trade-charts').charts;
const playerById = new Map(players.map((p) => [p.id, { ...p, rating: ratings.get(p.id).rating, low: ratings.get(p.id).low }]));
const order = computeDraftOrder({ teams, games: files.schedule.games });

test('current data files are valid', () => assert.deepEqual(validateAll(files).errors, []));

test('the current draft order lists all 32 teams once', () => assert.equal(new Set(order.first.map((x) => x.team)).size, 32));

test('current needs match the current rosters and lists', () => {
  const r = ratePlayers(players, season), lists = currentLists(load('sources/needs').lists, files.teams.lastUpdated);
  for (const t of teams) assert.deepEqual(t.needs, teamNeeds(t.id, players, r, lists, season).needs, t.id);
});

test('seven-round drafts finish on the current data', () => {
  const slots = resolveSlots(files.picks, order.rounds, { season: draftYear }), board = buildBoard(files.prospects).filter((p) => p.rank), ctx = { board, teamById, playerById, charts, season };
  assert.ok(board.length >= 300, `${board.length} ranked prospects`);
  for (let seed = 1; seed <= 10; seed++) {
    const d = advance(createDraft({ slots, future: futurePicks(files.picks, draftYear + 1), seed, config: { teams: [], rounds: 7, trades: 'normal', chart: 'modern' } }), ctx);
    assert.equal(d.picks.length, slots.length);
    assert.equal(new Set(d.picks.map((p) => p.prospect)).size, slots.length);
  }
});

test('full fantasy drafts on the current data end with legal rosters', () => {
  const pool = buildPool({ players, ratings, teamById, season, prospects: null }), ctx = { board: pool, teamById, playerById: new Map(pool.map((p) => [p.id, p])), charts, season }, { need, max } = rules(53);
  for (const cap of [false, true]) {
    const d = complete(createFantasy({ order: teams.map((t) => t.id), seed: 1, config: { teams: [], rounds: 53, trades: 'normal', cap, prospects: false } }), ctx), all = rosters(d, ctx);
    assert.equal(new Set(d.picks.map((p) => p.prospect)).size, 53 * 32);
    for (const t of teams) for (const pos in need) assert.ok(all.get(t.id).by[pos] >= need[pos] && all.get(t.id).by[pos] <= max[pos], `${t.id} ${pos}`);
  }
});

test('every player has his own code for share links', () => {
  const ids = [...players.map((p) => p.id), ...files.prospects.prospects.map((p) => p.id)], own = files.prospects.prospects.map((p) => p.id);
  assert.equal(new Set(ids.map((id) => playerCode(id, 30))).size, ids.length);
  assert.equal(new Set(own.map((id) => playerCode(id, 24))).size, own.length);
});

test('draft odds can be worked out from the current results', () => {
  const { byPick } = createOdds({ teams, games: files.schedule.games, picks: files.picks, season: draftYear }).step(50).read();
  assert.ok(Math.abs(byPick.reduce((t, p) => t + p.top5, 0) - 5) < 1e-9);
});
