// Shared by the trade tests.
import { load } from './helpers.mjs';
import { computeDraftOrder } from '../src/engine/draft-order.js';
import { resolveSlots } from '../src/engine/ownership.js';
import { buildBoard } from '../src/engine/board.js';
import { createDraft, futurePicks } from '../src/engine/draft.js';
import { applyRatings } from '../src/engine/ratings.js';

export const teams = load('data/teams.json').teams, baseTeams = new Map(teams.map((t) => [t.id, t]));
export const players = load('data/players.json').players, picks = load('data/picks.json'), charts = load('data/trade-charts.json').charts;
export const order = computeDraftOrder({ teams, games: load('data/schedule.json').games });
export const slots = resolveSlots(picks, order.rounds, { season: 2027 });
export const board = buildBoard(load('data/prospects.json')).filter((p) => p.rank);
export const raw = new Map(players.map((p) => [p.id, p]));
// Rated the same way as in the app.
export const playerById = new Map([...applyRatings(players, {}, 2026)].map(([id, r]) => [id, { ...raw.get(id), rating: r.rating, low: r.low }]));
export const ctx = { board, teamById: baseTeams, playerById, charts, season: 2026 };
export const start = ({ seed = 1, ...config } = {}) => createDraft({ slots, future: futurePicks(picks, 2028), seed, config: { teams: ['NYJ'], rounds: 7, trades: 'normal', chart: 'modern', ...config } });
export const pick = (id) => ({ type: 'pick', id });
