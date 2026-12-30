// Works out every team's needs from data/sources/needs.json and the current rosters in players.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ratePlayers } from '../src/engine/ratings.js';
import { currentLists, teamNeeds } from '../src/engine/needs.js';

const at = (f) => new URL('../data/' + f, import.meta.url), read = (f) => JSON.parse(readFileSync(at(f), 'utf8'));

/** Fills in `needs` and `needsWhy` on the teams file. Nothing is saved. */
export function buildNeeds(teams, players, day, season) {
  const all = read('sources/needs.json').lists;
  const lists = currentLists(all, day), ratings = ratePlayers(players, season), changes = [];
  for (const t of teams.teams) {
    const { needs, why } = teamNeeds(t.id, players, ratings, lists, season);
    for (const k of Object.keys(needs)) if (Math.abs(needs[k] - t.needs[k]) >= 3) changes.push(`${t.id} ${k} ${t.needs[k]} to ${needs[k]}`);
    Object.assign(t, { needs, needsWhy: why });
  }
  teams.lastUpdated = day;
  return { lists, ignored: all.filter((l) => !lists.includes(l)), changes };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const teams = read('teams.json'), r = buildNeeds(teams, read('players.json').players, new Date().toISOString().slice(0, 10), read('meta.json').season);
  writeFileSync(at('teams.json'), JSON.stringify(teams).replace(/\{"id":"/g, '\n$&') + '\n');
  console.log(`Needs updated from ${r.lists.map((l) => `${l.name} (${l.date})`).join(', ') || 'rosters only'}. Too old to count: ${r.ignored.map((l) => l.name).join(', ') || 'none'}.`);
  console.log(`Changed by 3 or more: ${r.changes.length}. ${r.changes.join('; ')}`);
}
