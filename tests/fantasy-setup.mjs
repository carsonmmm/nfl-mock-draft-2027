import { load } from './helpers.mjs';
import { applyRatings } from '../src/engine/ratings.js';
import { buildPool, createFantasy } from '../src/engine/fantasy.js';
import { buildBoard } from '../src/engine/board.js';

export const teams = load('data/teams.json').teams, players = load('data/players.json').players, ids = teams.map((t) => t.id);
export const teamById = new Map(teams.map((t) => [t.id, t])), ratings = applyRatings(players, {}, 2026);
export const context = (prospects = false) => {
  const pool = buildPool({ players, ratings, teamById, season: 2026, prospects: prospects ? buildBoard(load('data/prospects.json')) : null });
  return { board: pool, teamById, playerById: new Map(pool.map((p) => [p.id, p])), charts: load('data/trade-charts.json').charts, season: 2026 };
};
export const ctx = context();
export const start = ({ seed = 1, order = ids, ...config } = {}) => createFantasy({ order, seed, config: { teams: [], rounds: 53, trades: 'normal', cap: false, prospects: false, ...config } });
