// Refreshes the sources that can be updated automatically. Pass --file <games.csv> to use a local copy.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseCsv } from '../src/data/csv.js';
import { scheduleFromGames } from '../src/data/nflverse.js';
import { refreshPlayers } from '../src/data/player-stats.js';
import { validateFile } from '../src/data/validate.js';
import { currentBoards } from '../src/engine/board.js';
import { buildNeeds } from './build-needs.mjs';
import { applyCombine } from '../src/data/templates.js';

const URL_COMBINE = 'https://github.com/nflverse/nflverse-data/releases/download/combine/combine.csv';
const URL_GAMES = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv';
const NFLVERSE = 'https://github.com/nflverse/nflverse-data/releases/download/';
const data = (f) => new URL('../data/' + f, import.meta.url);
const read = (f) => JSON.parse(readFileSync(data(f), 'utf8'));
const write = (f, v) => writeFileSync(data(f), JSON.stringify(v, null, 1) + '\n');

const fetchText = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status} for ${url}`);
  return res.text();
};
const i = process.argv.indexOf('--file');
const text = i > 0 ? readFileSync(process.argv[i + 1], 'utf8') : await fetchText(URL_GAMES);
const today = new Date().toISOString().slice(0, 10);
const games = scheduleFromGames(parseCsv(text), 2026);
const regular = games.filter((g) => g.type === 'REG');
if (regular.length !== 272) throw new Error(`Expected 272 regular season games, found ${regular.length}. Nothing was changed.`);
write('schedule.json', { schemaVersion: 1, season: 2026, source: 'nflverse nfldata games.csv', sourceUrl: URL_GAMES, lastUpdated: today, games });
const meta = read('meta.json');
meta.dataAsOf = today;
meta.files['schedule.json'].lastUpdated = today;
write('meta.json', meta);
const played = regular.filter((g) => g.homeScore != null);
console.log(`schedule.json updated: ${played.length} of 272 regular season games final, through ${played.at(-1)?.date}.`);
if (i < 0) {
  const year = meta.draftYear;
  const { data: prospects, matched, unmatched } = applyCombine(read('prospects.json'), parseCsv(await fetchText(URL_COMBINE)), year);
  if (matched) write('prospects.json', prospects);
  console.log(matched || unmatched.length ? `Combine: ${matched} prospects updated. Not on the board: ${unmatched.join(', ') || 'none'}.` : `Combine: no ${year} results published yet.`);
}
if (i < 0) {
  const year = meta.season, files = { roster: `rosters/roster_${year}`, stats: `stats_player/stats_player_reg_${year}`, snaps: `snap_counts/snap_counts_${year}`, injuries: `injuries/injuries_${year}`, advDef: 'pfr_advstats/advstats_season_def', advPass: 'pfr_advstats/advstats_season_pass', advRush: 'pfr_advstats/advstats_season_rush' };
  const rows = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([k, f]) => [k, parseCsv(await fetchText(NFLVERSE + f + '.csv'))])));
  const r = refreshPlayers(read('players.json'), rows, year, today), { errors } = validateFile('players', r.data, { teams: read('teams.json').teams });
  if (errors.length || r.updated < 1500) throw new Error(`The new player files look wrong, so players.json was not changed. ${errors.slice(0, 5).join(' ')}`);
  writeFileSync(data('players.json'), JSON.stringify(r.data) + '\n');
  meta.files['players.json'].lastUpdated = today;
  write('meta.json', meta);
  console.log(`players.json updated: ${r.updated} players with ${year} stats, ${r.moved} changed teams. Injuries as of week ${r.data.injuryWeek}. No longer listed: ${r.missing.join(', ') || 'none'}.`);
}
if (i < 0) {
  const n = buildNeeds(today), boards = currentBoards({ ...read('prospects.json'), lastUpdated: today });
  meta.files['teams.json'].lastUpdated = today;
  write('meta.json', meta);
  console.log(`teams.json updated: needs from current rosters and ${n.lists.map((l) => l.name).join(', ') || 'no published list'}.${n.ignored.length ? ` More than a month old, so ignored: ${n.ignored.map((l) => l.name).join(', ')}. Add newer lists in data/sources/needs.json.` : ''}`);
  const old = read('prospects.json').boards.filter((b) => !boards.some((x) => x.id === b.id));
  if (old.length) console.log(`These prospect boards are more than a month old and need new ranks: ${old.map((b) => b.name).join(', ')}.`);
}
console.log('Not refreshed automatically: general managers, depth charts, published needs lists, picks, board ranks, prospect status, contracts, honors and newly signed players. Edit those by hand or import them in Settings.');
