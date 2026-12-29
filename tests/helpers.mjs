import { readFileSync } from 'node:fs';
export const load = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
export const teams = load('data/teams.json').teams;
export const mini = (rows) => rows.map(([away, awayScore, home, homeScore], i) => ({
  id: 'g' + i, week: 1 + i, type: 'REG', away, home, awayScore, homeScore,
}));
