// Refreshes the sources that can be updated automatically. Pass --file <games.csv> to use a local copy.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseCsv } from '../src/data/csv.js';
import { scheduleFromGames } from '../src/data/nflverse.js';
import { parquetReadObjects } from 'hyparquet';
import { contractsFrom, latestSnapshot, refreshContracts, refreshDepths, sameData } from '../src/data/roster-refresh.js';
import { refreshPlayers } from '../src/data/player-stats.js';
import { validateFile } from '../src/data/validate.js';
import { buildBoard, recent } from '../src/engine/board.js';
import { buildNeeds } from './build-needs.mjs';
import { addRanks } from '../src/engine/trends.js';
import { applyCombine } from '../src/data/templates.js';

const URL_COMBINE = 'https://github.com/nflverse/nflverse-data/releases/download/combine/combine.csv';
const URL_GAMES = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv';
const NFLVERSE = 'https://github.com/nflverse/nflverse-data/releases/download/';
const data = (f) => new URL('../data/' + f, import.meta.url);
const read = (f) => JSON.parse(readFileSync(data(f), 'utf8'));

const fetchText = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status} for ${url}`);
  return res.text();
};
const fetchBytes = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status} for ${url}`);
  return res.arrayBuffer();
};
const i = process.argv.indexOf('--file'), full = i < 0;
const today = new Date().toISOString().slice(0, 10), meta = read('meta.json'), year = meta.season;
const next = {}; // everything is worked out first and saved at the end, so a failed download changes nothing
const log = [];

const text = full ? await fetchText(URL_GAMES) : readFileSync(process.argv[i + 1], 'utf8');
const games = scheduleFromGames(parseCsv(text), year), regular = games.filter((g) => g.type === 'REG'), played = regular.filter((g) => g.homeScore != null);
if (regular.length !== 272) throw new Error(`Expected 272 regular season games, found ${regular.length}. Nothing was changed.`);
next['schedule.json'] = { schemaVersion: 1, season: year, source: 'nflverse nfldata games.csv', sourceUrl: URL_GAMES, lastUpdated: today, games };
log.push(`Schedule: ${played.length} of 272 regular season games final, through ${played.at(-1)?.date}.`);

if (full) {
  const files = { roster: `rosters/roster_${year}`, stats: `stats_player/stats_player_reg_${year}`, snaps: `snap_counts/snap_counts_${year}`, injuries: `injuries/injuries_${year}`, advDef: 'pfr_advstats/advstats_season_def', advPass: 'pfr_advstats/advstats_season_pass', advRush: 'pfr_advstats/advstats_season_rush' };
  const depthChart = async () => {
    const res = await fetch(`${NFLVERSE}depth_charts/depth_charts_${year}.csv`, { signal: AbortSignal.timeout(90000) });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status} for the depth charts`);
    return parseCsv(await latestSnapshot(res.body));
  };
  const [combine, depth, deals, ...csv] = await Promise.all([
    fetchText(URL_COMBINE), depthChart(), fetchBytes(NFLVERSE + 'contracts/historical_contracts.parquet'), ...Object.values(files).map((f) => fetchText(NFLVERSE + f + '.csv'))]);
  const rows = Object.fromEntries(Object.keys(files).map((k, n) => [k, parseCsv(csv[n])]));

  const c = applyCombine(read('prospects.json'), parseCsv(combine), meta.draftYear);
  if (c.matched) next['prospects.json'] = c.data;
  log.push(c.matched || c.unmatched.length ? `Combine: ${c.matched} prospects updated. Not on the board: ${c.unmatched.join(', ') || 'none'}.` : `Combine: no ${meta.draftYear} results published yet.`);

  const p = refreshPlayers(read('players.json'), rows, year, today);
  const contracts = contractsFrom(await parquetReadObjects({ file: deals, columns: ['is_active', 'gsis_id', 'year_signed', 'apy', 'guaranteed', 'season_history'] }), year);
  if (p.updated < 1500 || contracts.size < 2000) throw new Error(`The new player files look incomplete (${p.updated} players, ${contracts.size} contracts). Nothing was changed.`);
  const money = refreshContracts(p.data.players, contracts), players = next['players.json'] = { ...p.data, players: money.players };
  log.push(`Players: ${p.updated} with ${year} stats, ${p.moved} changed teams, ${money.changed} contracts changed. Injuries as of week ${p.data.injuryWeek}. No longer listed: ${p.missing.join(', ') || 'none'}.`);

  const old = read('teams.json'), d = refreshDepths(old.teams, depth, rows.roster, contracts), teams = next['teams.json'] = { ...old, teams: d.teams };
  log.push(`Depth charts: as of ${depth[0]?.dt.slice(0, 10)}.${d.kept.length ? ` Too little data, so not changed: ${d.kept.join(', ')}.` : ''}`);
  const n = buildNeeds(teams, players.players, today, year);
  log.push(`Team needs: from current rosters and ${n.lists.map((l) => l.name).join(', ') || 'no published list'}.${n.ignored.length ? ` More than a month old, so ignored: ${n.ignored.map((l) => l.name).join(', ')}. Add newer lists in data/sources/needs.json.` : ''}`);

  const { boards } = read('prospects.json'), aged = boards.filter((b) => !recent(b, today));
  if (aged.length) log.push(`Prospect boards more than a month old, which need new ranks: ${aged.map((b) => b.name).join(', ')}.`);
}

const history = read('rank-history.json'), ranks = addRanks(history, buildBoard(next['prospects.json'] ?? read('prospects.json')), today);
const changed = Object.keys(next).filter((f) => !sameData(next[f], read(f)));
const errors = changed.flatMap((f) => validateFile(f.replace('.json', ''), next[f], { teams: (next['teams.json'] ?? read('teams.json')).teams }).errors.map((e) => `${f}: ${e}`));
if (errors.length) throw new Error(`The new data has errors, so nothing was changed. ${errors.slice(0, 5).join(' ')}`);
for (const f of changed) {
  writeFileSync(data(f), f === 'schedule.json' ? JSON.stringify(next[f], null, 1) + '\n' : JSON.stringify(next[f]).replace(/\{"id":"/g, '\n$&') + '\n');
  meta.files[f].lastUpdated = today;
}
if (ranks !== history) { writeFileSync(data('rank-history.json'), JSON.stringify(ranks) + '\n'); changed.push('rank-history.json'); }
if (changed.length) { meta.dataAsOf = today; writeFileSync(data('meta.json'), JSON.stringify(meta, null, 1) + '\n'); }
console.log(log.map((l) => '- ' + l).join('\n'));
console.log(`\n${changed.length ? `Changed: ${changed.join(', ')}.` : 'Nothing changed.'}`);
console.log('\nNot refreshed automatically: general managers, published needs lists, picks, board ranks, prospect status, honors and newly signed players. Edit those by hand or import them in Settings.');
