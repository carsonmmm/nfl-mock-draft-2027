// Weekly refresh of data/players.json from nflverse files: team, roster status, injury and this season's stats.
import { teamId } from './nflverse.js';
import { GROUP } from '../engine/ratings.js';

const num = (v) => (v === '' || v == null || v === 'NA' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100) / 100);
const RESERVE = { R01: 'Injured reserve', R48: 'Injured reserve, designated to return', R04: 'Physically unable to perform' };
const TEAMS = { GNB: 'GB', KAN: 'KC', LVR: 'LV', NOR: 'NO', NWE: 'NE', SFO: 'SF', TAM: 'TB' };
const D = { tfl: 'def_tackles_for_loss', sk: 'def_sacks', hit: 'def_qb_hits', int: 'def_interceptions', pd: 'def_pass_defended', ff: 'def_fumbles_forced' };
const COLS = {
  QB: { cmp: 'completions', att: 'attempts', yds: 'passing_yards', td: 'passing_tds', int: 'passing_interceptions', sk: 'sacks_suffered', epa: 'passing_epa', ra: 'carries', ry: 'rushing_yards', rtd: 'rushing_tds', repa: 'rushing_epa', fum: 'fumbles_lost_total' },
  RB: { ra: 'carries', ry: 'rushing_yards', rtd: 'rushing_tds', rec: 'receptions', yds: 'receiving_yards', td: 'receiving_tds', fum: 'fumbles_lost_total', repa: 'rushing_epa', epa: 'receiving_epa' },
  REC: { tgt: 'targets', rec: 'receptions', yds: 'receiving_yards', td: 'receiving_tds', ra: 'carries', ry: 'rushing_yards', epa: 'receiving_epa' },
  OL: { pen: 'penalties' }, RUSH: D, LB: D, DB: D,
  K: { fgm: 'fg_made', fga: 'fg_att', xpm: 'pat_made', xpa: 'pat_att', lng: 'fg_long' }, P: { punts: 'pt_att', yds: 'pt_yards', net: 'pt_net_yards', in20: 'pt_inside_20' }, LS: {},
};
const sumBy = (rows, season, key, a, b) => { const m = new Map(); for (const r of rows) if (Number(r.season) === season && num(r[a]) != null && num(r[b])) { const t = TEAMS[r[key]] ?? teamId(r[key]), x = m.get(t) ?? [0, 0]; x[0] += num(r[a]); x[1] += num(r[b]); m.set(t, x); } return m; };

/** Rows are parsed CSV files. Players keep their contract, honors and past seasons. Returns { data, updated, moved, missing }. */
export function refreshPlayers(file, { roster, stats, snaps, injuries, advDef, advPass, advRush }, season, today) {
  const onRoster = new Map(roster.map((r) => [r.gsis_id, r])), statOf = new Map(stats.filter((r) => r.season_type === 'REG').map((r) => [r.player_id, r]));
  const snapOf = new Map(), injury = new Map(), defOf = new Map(advDef.filter((r) => Number(r.season) === season).map((r) => [r.pfr_id, r]));
  for (const r of snaps) if (r.game_type === 'REG') { const o = Math.max(Number(r.offense_snaps) || 0, Number(r.defense_snaps) || 0), x = snapOf.get(r.pfr_player_id) ?? [0, 0, 0]; x[0] += o; x[1] += Math.max(Number(r.offense_pct) || 0, Number(r.defense_pct) || 0); x[2]++; snapOf.set(r.pfr_player_id, x); }
  const week = Math.max(...injuries.map((r) => Number(r.week)));
  for (const r of injuries) if (Number(r.week) >= Number(injury.get(r.gsis_id)?.week ?? 0)) injury.set(r.gsis_id, r);
  const line = sumBy(advPass, season, 'team', 'times_pressured', 'pass_attempts'), rush = sumBy(advRush, season, 'tm', 'ybc', 'att');
  const missing = [];
  let updated = 0, moved = 0;
  const players = file.players.map((p) => {
    const r = onRoster.get(p.id);
    if (!r) { missing.push(p.name); return p; }
    const g = GROUP[p.position], w = statOf.get(p.id), s = snapOf.get(r.pfr_id), team = teamId(r.team), reserve = r.status === 'RES', x = injury.get(p.id);
    let part = x ? (x.report_primary_injury || x.practice_primary_injury).trim() || null : null;
    if (part && /^not injury/i.test(part)) part = null;
    const out = { ...p, team, reserve, injury: reserve ? { status: RESERVE[r.status_description_abbr] ?? 'Reserve list', part } : x?.report_status && Number(x.week) === week ? { status: x.report_status, part } : null };
    if (team !== p.team) moved++;
    if (!s && !w) return out;
    const row = { y: season, team: w ? teamId(w.recent_team) : null, g: Math.max(num(w?.games) ?? 0, s?.[2] ?? 0), sn: s ? Math.round(s[0]) : null, pct: s ? Math.round((s[1] / s[2]) * 100) / 100 : null };
    for (const [k, c] of Object.entries(COLS[g])) row[k] = num(w?.[c]) ?? 0;
    if (COLS[g] === D) {
      row.tkl = ['def_tackles_solo', 'def_tackles_with_assist', 'def_tackle_assists'].reduce((n, c) => n + (num(w?.[c]) ?? 0), 0);
      const a = defOf.get(r.pfr_id);
      if (a) Object.assign(row, { prs: num(a.prss), ctgt: num(a.tgt), cyds: num(a.yds), mt: num(a.m_tkl) });
    }
    if (g === 'OL' && row.team) { const a = line.get(row.team), c = rush.get(row.team); row.prs = a ? Math.round((1000 * a[0]) / a[1]) / 10 : null; row.ybc = c ? Math.round((100 * c[0]) / c[1]) / 100 : null; }
    const old = p.stats.find((y) => y.y === season);
    if (p.career) out.career = Object.fromEntries(Object.keys(p.career).map((k) => [k, k === 'lng' ? Math.max(p.career[k], row[k] ?? 0) : Math.round((p.career[k] + (row[k] ?? 0) - (old?.[k] ?? 0)) * 10) / 10]));
    else if (w && !['OL', 'LS'].includes(g)) out.career = Object.fromEntries([...Object.keys(COLS[g]), ...(COLS[g] === D ? ['tkl'] : [])].map((k) => [k, row[k]]));
    if (s) { const played = s[1] > 0 ? snaps.filter((q) => q.pfr_player_id === r.pfr_id && q.game_type === 'REG' && Math.max(Number(q.offense_pct) || 0, Number(q.defense_pct) || 0) > 0) : []; out.games = played.length; out.snaps = played.length ? Math.round((s[1] / played.length) * 100) / 100 : 0; }
    out.stats = [row, ...p.stats.filter((y) => y.y !== season)];
    updated++;
    return out;
  });
  return { data: { ...file, lastUpdated: today, injuryWeek: week, players }, updated, moved, missing };
}
