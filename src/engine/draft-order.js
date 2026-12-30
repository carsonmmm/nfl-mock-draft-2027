import { buildTable, playoffSeeds, selectsFirst, isPlayed, winnerOf } from './standings.js';

const EPS = 1e-9;
const ROUND_NAMES = { WC: 'Wild card', DIV: 'Divisional', CON: 'Conference championship', SB: 'Super Bowl' };
export const matchKey = (round, a, b) => `${round}:${[a, b].sort().join('-')}`;

/** Build the bracket. Winners come from real results, then editor picks, then the better record (better seed if level). */
function playBracket(table, seeds, games, picks, decide) {
  const bracket = [];
  const seedOf = new Map(Object.values(seeds).flatMap((s) => s.map((id, i) => [id, i + 1])));
  const actual = new Map(games.filter((g) => g.type !== 'REG' && isPlayed(g)).map((g) => [matchKey(g.type, g.home, g.away), winnerOf(g)]));
  const play = (round, conference, home, away) => {
    const key = matchKey(round, home, away);
    const real = actual.get(key);
    const picked = [home, away].includes(picks[key]) ? picks[key] : null;
    const [h, a] = [table.get(home), table.get(away)];
    let favorite;
    if (Math.abs(h.pct - a.pct) > EPS) favorite = h.pct > a.pct ? home : away;
    else if (round !== 'SB') favorite = home;
    else favorite = selectsFirst([h, a]).club.id === home ? away : home;
    const winner = real ?? picked ?? decide?.(round, home, away) ?? favorite;
    bracket.push({
      key, round, roundName: ROUND_NAMES[round], conference, home, away, homeSeed: seedOf.get(home), awaySeed: seedOf.get(away),
      winner, loser: winner === home ? away : home, source: real ? 'result' : picked ? 'pick' : 'projected',
    });
    return winner;
  };
  const champions = {};
  for (const conf of ['AFC', 'NFC']) {
    const s = seeds[conf];
    const alive = [s[0], play('WC', conf, s[1], s[6]), play('WC', conf, s[2], s[5]), play('WC', conf, s[3], s[4])]
      .sort((a, b) => seedOf.get(a) - seedOf.get(b));
    const final = [play('DIV', conf, alive[0], alive[3]), play('DIV', conf, alive[1], alive[2])]
      .sort((a, b) => seedOf.get(a) - seedOf.get(b));
    champions[conf] = play('CON', conf, final[0], final[1]);
  }
  play('SB', null, champions.AFC, champions.NFC);
  return bracket;
}

/** Split a playoff-result group into tied segments, worst record first, and order each one. */
function orderGroup(clubs) {
  const segments = [];
  for (const p of [...new Set(clubs.map((a) => a.pct.toFixed(9)))].sort((a, b) => a - b)) {
    const left = clubs.filter((a) => a.pct.toFixed(9) === p);
    const segment = [];
    while (left.length > 1) {
      const { club, by } = selectsFirst(left);
      segment.push({ team: club.id, tiebreak: by });
      left.splice(left.indexOf(club), 1);
    }
    segment.push({ team: left[0].id, tiebreak: segment.at(-1)?.tiebreak ?? null });
    segments.push(segment);
  }
  return segments;
}

/**
 * Selection order by original team for all seven rounds.
 * `decide(round, home, away)` can name the winner of playoff games that have no result or pick yet.
 * status is 'final' only when the Super Bowl has a real result.
 */
export function computeDraftOrder({ teams, games, playoffPicks = {}, sos = 'full', decide = null }) {
  const table = buildTable(teams, games, { sos });
  const seeds = { AFC: playoffSeeds(table, 'AFC'), NFC: playoffSeeds(table, 'NFC') };
  const bracket = playBracket(table, seeds, games, playoffPicks, decide);
  const inPlayoffs = new Set([...seeds.AFC, ...seeds.NFC]);
  const lost = (r) => bracket.filter((m) => m.round === r).map((m) => m.loser);
  const superBowl = bracket.at(-1);
  const groups = [
    ['Missed playoffs', teams.map((t) => t.id).filter((t) => !inPlayoffs.has(t))],
    ['Wild card loser', lost('WC')],
    ['Divisional loser', lost('DIV')],
    ['Conference championship loser', lost('CON')],
    ['Super Bowl loser', [superBowl.loser]],
    ['Super Bowl winner', [superBowl.winner]],
  ];
  const segments = groups.flatMap(([group, ids]) => orderGroup(ids.map((i) => table.get(i))).map((s) => s.map((x) => ({ ...x, group }))));
  const first = segments.flat().map((x, i) => {
    const { w, l, t, pct, sos: s } = table.get(x.team);
    return { ...x, position: i + 1, record: { w, l, t }, pct, sos: s };
  });
  // From round to round the top club of each tied segment drops to the bottom of it.
  const rounds = {};
  for (let r = 1; r <= 7; r++) {
    rounds[r] = segments.flatMap((s) => s.map((_, i) => s[(i + r - 1) % s.length].team));
  }
  const regular = games.filter((g) => g.type === 'REG');
  return {
    status: superBowl.source === 'result' && regular.every(isPlayed) ? 'final' : 'projected',
    first, rounds, bracket, seeds, table,
  };
}
