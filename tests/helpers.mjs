import { readFileSync } from 'node:fs';
// Tests use the data as it was on December 30, 2026, so a daily refresh cannot break them. live.test.mjs checks today's data.
export const load = (p) => JSON.parse(readFileSync(new URL('../' + p.replace(/^data\//, 'tests/fixtures/data/'), import.meta.url), 'utf8'));
export const teams = load('data/teams.json').teams;
export const mini = (rows) => rows.map(([away, awayScore, home, homeScore], i) => ({
  id: 'g' + i, week: 1 + i, type: 'REG', away, home, awayScore, homeScore,
}));
