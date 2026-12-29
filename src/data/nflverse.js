// nflverse uses LA for the Rams. Everything here uses LAR.
export const teamId = (a) => (a === 'LA' ? 'LAR' : a);
const num = (v) => (v === '' || v == null || v === 'NA' ? null : Number(v));

export function scheduleFromGames(rows, season) {
  return rows.filter((r) => Number(r.season) === season).map((r) => ({
    id: r.game_id, week: Number(r.week), type: r.game_type, date: r.gameday, time: r.gametime || null,
    away: teamId(r.away_team), home: teamId(r.home_team), awayScore: num(r.away_score), homeScore: num(r.home_score),
  }));
}
