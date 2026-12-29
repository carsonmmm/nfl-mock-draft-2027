// Standings and the official NFL tie-breaking procedures.
// Rules: https://www.nfl.com/standings/tie-breaking-procedures

const EPS = 1e-9;
const blank = () => ({ w: 0, l: 0, t: 0 });
export const pct = (r) => {
  const n = r.w + r.l + r.t;
  return n ? (r.w + r.t / 2) / n : null;
};
const add = (a, b) => { a.w += b.w; a.l += b.l; a.t += b.t; return a; };

/** A game counts when it has scores, or a winner chosen in the order editor. */
export const isPlayed = (g) => g.pickedWinner != null || (g.homeScore != null && g.awayScore != null);
export const winnerOf = (g) => {
  if (g.pickedWinner != null) return g.pickedWinner === 'TIE' ? null : g.pickedWinner;
  return g.homeScore === g.awayScore ? null : g.homeScore > g.awayScore ? g.home : g.away;
};

/**
 * sos 'full': average the records of every scheduled opponent, played or not.
 * sos 'played': only opponents already faced. The two are identical once the season ends.
 */
export function buildTable(teams, games, { sos = 'full' } = {}) {
  const table = new Map(teams.map((t) => [t.id, {
    id: t.id, conference: t.conference, division: t.division,
    ...blank(), pct: null, div: blank(), conf: blank(), pf: 0, pa: 0,
    confNet: 0, games: [], scheduled: [],
  }]));
  for (const g of games) {
    if (g.type !== 'REG') continue;
    const played = isPlayed(g);
    const win = played ? winnerOf(g) : null;
    for (const [me, op, mine, theirs] of [[g.home, g.away, g.homeScore, g.awayScore], [g.away, g.home, g.awayScore, g.homeScore]]) {
      const a = table.get(me), b = table.get(op);
      if (!a || !b) throw new Error(`Unknown team in game ${g.id}`);
      a.scheduled.push(op);
      if (!played) continue;
      const r = { w: +(win === me), l: +(win === op), t: +(win === null) };
      add(a, r);
      if (a.division === b.division) add(a.div, r);
      if (a.conference === b.conference) add(a.conf, r);
      // Games decided by an editor pick have no score, so they add no points.
      const scored = g.pickedWinner == null;
      const net = scored ? mine - theirs : 0;
      if (scored) { a.pf += mine; a.pa += theirs; }
      if (a.conference === b.conference) a.confNet += net;
      a.games.push({ op, ...r, net });
    }
  }
  for (const a of table.values()) a.pct = pct(a) ?? 0;
  for (const a of table.values()) {
    const sum = (ids) => pct(ids.reduce((acc, id) => add(acc, table.get(id)), blank())) ?? 0;
    a.sos = sum(sos === 'full' ? a.scheduled : a.games.map((g) => g.op));
    a.sov = sum(a.games.filter((g) => g.w).map((g) => g.op));
  }
  const all = [...table.values()];
  const rank = (pool, a) => 1 + pool.filter((b) => b.pf > a.pf).length + 1 + pool.filter((b) => b.pa < a.pa).length;
  for (const a of all) {
    a.confRank = rank(all.filter((b) => b.conference === a.conference), a);
    a.leagueRank = rank(all, a);
  }
  return table;
}

const versus = (a, ids) => {
  const gs = a.games.filter((g) => ids.has(g.op));
  return { n: gs.length, pct: pct(gs.reduce(add, blank())), net: gs.reduce((s, g) => s + g.net, 0) };
};
const commonOpponents = (group) => new Set(
  group[0].games.map((g) => g.op).filter((op) => group.every((a) => a.games.some((g) => g.op === op))));

// Each step returns one value per club (higher is better), or null when it does not apply.
const headToHead = (group) => {
  const ids = new Set(group.map((a) => a.id));
  const v = group.map((a) => versus(a, ids));
  return v.every((x) => x.n) ? v.map((x) => x.pct) : null;
};
const sweep = (group) => {
  if (group.length === 2) return headToHead(group);
  const results = group.map((a) => group.filter((b) => b !== a).map((b) => versus(a, new Set([b.id])).pct));
  const beatAll = results.map((r) => r.every((x) => x === 1));
  if (beatAll.includes(true)) return beatAll.map(Number);
  const lostAll = results.map((r) => r.every((x) => x === 0));
  return lostAll.includes(true) ? lostAll.map((x) => -Number(x)) : null;
};
const common = (min, key) => (group) => {
  const v = group.map((a) => versus(a, commonOpponents(group)));
  return v.every((x) => x.n >= Math.max(1, min)) ? v.map((x) => x[key]) : null;
};
const stat = (f) => (group) => group.map(f);

const S = {
  h2h: ['head-to-head', headToHead],
  sweep: ['head-to-head', sweep],
  div: ['division record', stat((a) => pct(a.div) ?? 0)],
  conf: ['conference record', stat((a) => pct(a.conf) ?? 0)],
  sov: ['strength of victory', stat((a) => a.sov)],
  sos: ['strength of schedule', stat((a) => a.sos)],
  confRank: ['conference points ranking', stat((a) => -a.confRank)],
  leagueRank: ['league points ranking', stat((a) => -a.leagueRank)],
  net: ['net points', stat((a) => a.pf - a.pa)],
};
const DIVISION = [S.h2h, S.div, ['common games', common(0, 'pct')], S.conf, S.sov, S.sos, S.confRank, S.leagueRank,
  ['net points in common games', common(0, 'net')], S.net];
const CONFERENCE = [S.sweep, S.conf, ['common games', common(4, 'pct')], S.sov, S.sos, S.confRank, S.leagueRank,
  ['net points in conference games', stat((a) => a.confNet)], S.net];
const INTERCONFERENCE = [S.sweep, ['common games', common(4, 'pct')], S.sov, S.leagueRank, S.net];

/** Advance one club from a tied group. Whenever a step thins the group, restart at step one. */
function bestOf(group, steps) {
  if (group.length === 1) return { club: group[0], by: null };
  for (const [name, f] of steps) {
    const v = f(group);
    if (!v) continue;
    const top = Math.max(...v);
    const left = group.filter((_, i) => v[i] > top - EPS);
    if (left.length === 1) return { club: left[0], by: name };
    if (left.length < group.length) return bestOf(left, steps);
  }
  // Net touchdowns are not in the schedule source, so the last resort is a fixed stand-in for the coin toss.
  return { club: [...group].sort((a, b) => a.id.localeCompare(b.id))[0], by: 'coin toss (not decided)' };
}

function rank(clubs, pickBest) {
  const left = [...clubs], out = [];
  while (left.length) {
    const top = Math.max(...left.map((a) => a.pct));
    const { club } = pickBest(left.filter((a) => a.pct > top - EPS));
    out.push(club);
    left.splice(left.indexOf(club), 1);
  }
  return out;
}
const rankDiv = (clubs) => rank(clubs, (g) => bestOf(g, DIVISION));

function rankConf(clubs) {
  // Order inside a division is fixed once, then only each division's best remaining club is compared.
  const seat = new Map();
  for (const d of new Set(clubs.map((a) => a.division))) {
    rankDiv(clubs.filter((a) => a.division === d)).forEach((a, i) => seat.set(a.id, i));
  }
  return rank(clubs, (g) => {
    const leaders = g.filter((a) => !g.some((b) => b.division === a.division && seat.get(b.id) < seat.get(a.id)));
    return bestOf(leaders, CONFERENCE);
  });
}

export const rankDivision = (table, ids) => rankDiv(ids.map((i) => table.get(i))).map((a) => a.id);

/** Seven playoff clubs for a conference, best seed first. */
export function playoffSeeds(table, conference) {
  const clubs = [...table.values()].filter((a) => a.conference === conference);
  const winners = [...new Set(clubs.map((a) => a.division))].map((d) => rankDiv(clubs.filter((a) => a.division === d))[0]);
  const rest = clubs.filter((a) => !winners.includes(a));
  return [...rankConf(winners), ...rankConf(rest).slice(0, 3)].map((a) => a.id);
}

/**
 * Of clubs with the same record, find the one that selects first (the lowest ranked),
 * and the rule that separated it.
 */
export function selectsFirst(group) {
  const low = Math.min(...group.map((a) => a.sos));
  const easiest = group.filter((a) => a.sos < low + EPS);
  if (easiest.length === 1) return { club: easiest[0], by: 'strength of schedule' };
  const lowestPerConference = ['AFC', 'NFC'].map((c) => easiest.filter((a) => a.conference === c))
    .filter((g) => g.length).map((g) => rankConf(g).at(-1));
  if (lowestPerConference.length === 2) {
    const { club, by } = bestOf(lowestPerConference, INTERCONFERENCE);
    return { club: lowestPerConference.find((a) => a !== club), by };
  }
  const club = lowestPerConference[0];
  const rival = rankConf(easiest).at(-2);
  const { by } = bestOf([rival, club], rival.division === club.division ? DIVISION : CONFERENCE);
  return { club, by };
}
