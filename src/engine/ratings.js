// The app's own 0 to 99 ratings. The formula is explained in the app (Players screen) and in the README.
export const SEASON_WEIGHT = [0.55, 0.3, 0.15]; // this season, last season, the one before
const HONOR = { AP1: 1, AP2: 0.75, PB: 0.4 };
const HONOR_YEAR = [1, 0.8, 0.5, 0.3];
const PRIME = { QB: 34, RB: 27, WR: 30, TE: 31, OT: 32, OG: 32, C: 33, EDGE: 31, DT: 31, LB: 30, CB: 30, S: 30, K: 41, P: 41, LS: 41 };
export const GROUP = { QB: 'QB', RB: 'RB', WR: 'REC', TE: 'REC', OT: 'OL', OG: 'OL', C: 'OL', EDGE: 'RUSH', DT: 'RUSH', LB: 'LB', CB: 'DB', S: 'DB', K: 'K', P: 'P', LS: 'LS' };
const per = (a, b) => (b > 0 && Number.isFinite(a) ? a / b : null);

// What counts at each position: [label, weight, value for one season]. Negative weight means lower is better.
export const PRODUCTION = {
  QB: [['Points added per dropback', 0.4, (s) => per(s.epa, s.att + s.sk)], ['Passing yards per attempt', 0.15, (s) => per(s.yds, s.att)], ['Passing touchdown rate', 0.12, (s) => per(s.td, s.att)], ['Interception rate', -0.1, (s) => per(s.int, s.att)], ['Points added running, per game', 0.13, (s) => per(s.repa, s.g)], ['Passing yards per game', 0.1, (s) => per(s.yds, s.g)]],
  RB: [['Total yards per game', 0.4, (s) => per(s.ry + s.yds, s.g)], ['Points added per touch', 0.2, (s) => per(s.repa + s.epa, s.ra + s.rec)], ['Yards per carry', 0.15, (s) => per(s.ry, s.ra)], ['Touchdowns per game', 0.15, (s) => per(s.rtd + s.td, s.g)], ['Receiving yards per game', 0.1, (s) => per(s.yds, s.g)]],
  REC: [['Receiving yards per snap', 0.4, (s) => per(s.yds, s.sn)], ['Receiving yards per game', 0.3, (s) => per(s.yds, s.g)], ['Points added per target', 0.15, (s) => per(s.epa, s.tgt)], ['Touchdowns per game', 0.15, (s) => per(s.td, s.g)]],
  OL: [['Pressure rate allowed by the whole line', -0.45, (s) => s.prs], ['Yards before contact per carry, whole line', 0.3, (s) => s.ybc], ['Penalties per 100 snaps', -0.25, (s) => per(s.pen * 100, s.sn)]],
  RUSH: [['Pressures per 100 snaps', 0.35, (s) => per(s.prs * 100, s.sn)], ['Sacks per 100 snaps', 0.25, (s) => per(s.sk * 100, s.sn)], ['Quarterback hits per 100 snaps', 0.1, (s) => per(s.hit * 100, s.sn)], ['Tackles for loss per 100 snaps', 0.2, (s) => per(s.tfl * 100, s.sn)], ['Tackles per 100 snaps', 0.1, (s) => per(s.tkl * 100, s.sn)]],
  LB: [['Tackles per 100 snaps', 0.3, (s) => per(s.tkl * 100, s.sn)], ['Tackles for loss per 100 snaps', 0.25, (s) => per(s.tfl * 100, s.sn)], ['Pressures per 100 snaps', 0.15, (s) => per(s.prs * 100, s.sn)], ['Passes defended and interceptions per 100 snaps', 0.2, (s) => per((s.pd + s.int * 2) * 100, s.sn)], ['Missed tackle rate', -0.1, (s) => per(s.mt, s.tkl + s.mt)]],
  DB: [['Yards allowed per target', -0.35, (s) => (s.ctgt >= 12 ? per(s.cyds, s.ctgt) : null)], ['Passes defended per 100 snaps', 0.25, (s) => per(s.pd * 100, s.sn)], ['Interceptions per 100 snaps', 0.2, (s) => per(s.int * 100, s.sn)], ['Tackles per 100 snaps', 0.1, (s) => per(s.tkl * 100, s.sn)], ['Missed tackle rate', -0.1, (s) => per(s.mt, s.tkl + s.mt)]],
  K: [['Field goal percentage', 0.7, (s) => (s.fga >= 5 ? per(s.fgm, s.fga) : null)], ['Extra point percentage', 0.15, (s) => (s.xpa >= 5 ? per(s.xpm, s.xpa) : null)], ['Longest field goal', 0.15, (s) => s.lng || null]],
  P: [['Net yards per punt', 0.7, (s) => (s.punts >= 10 ? per(s.net, s.punts) : null)], ['Punts inside the 20', 0.3, (s) => (s.punts >= 10 ? per(s.in20, s.punts) : null)]],
  LS: [],
};
const FULL_SEASON = { K: null, P: null, LS: null }; // specialists are judged by games, not snaps
const share = (s, pos) => Math.min(1, pos in FULL_SEASON ? s.g / 15 : (s.sn ?? 0) / 600);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

/** Expected level before a player has shown much: early draft picks start higher. */
const prior = (p) => (p.exp != null && p.exp <= 3 ? clamp(0.75 - 0.27 * Math.log(p.pick ?? 300), -0.8, 0.75) : -0.6);

/** Map of id to { rating, low, why, parts: [[label, points]] } for every player. */
export function ratePlayers(players, season) {
  const out = new Map(), byPos = {};
  for (const p of players) (byPos[p.position] ??= []).push(p);
  for (const [pos, list] of Object.entries(byPos)) {
    const spec = PRODUCTION[GROUP[pos]];
    // Average and spread of each stat among regulars at the position, over all three seasons.
    const regular = list.flatMap((p) => p.stats.filter((s) => share(s, pos) >= 0.5));
    const scale = spec.map(([, , f]) => { const v = regular.map(f).filter((x) => x != null), m = v.length ? mean(v) : 0; return { m, sd: Math.sqrt(v.length ? mean(v.map((x) => (x - m) ** 2)) : 0) || 1 }; });
    const raw = list.map((p) => {
      let total = 0, weight = 0;
      for (const s of p.stats) {
        const w = SEASON_WEIGHT[season - s.y] * share(s, pos);
        let z = 0, used = 0;
        spec.forEach(([, k, f], i) => { const v = f(s); if (v == null) return; z += k * clamp((v - scale[i].m) / scale[i].sd, -2.5, 2.5); used += Math.abs(k); });
        if (!w || used < 0.3) continue;
        total += w * (z / used); weight += w;
      }
      // Line stats belong to five players, so they count for less.
      const know = weight / (weight + 0.18), production = know * (weight ? total / weight : 0) * (GROUP[pos] === 'OL' ? 0.7 : 1.25), start = (1 - know) * prior(p);
      // Best of the last two seasons, so a player hurt this year is not treated as a backup.
      const use = Math.max(0, ...p.stats.filter((s) => s.y >= season - 1).map((s) => (pos in FULL_SEASON ? s.g / 17 : s.pct ?? 0) * Math.min(1, s.g / 8) * (s.y === season ? 1 : 0.92)));
      const playing = pos in FULL_SEASON ? 0.8 * use - 0.4 : 1.5 * use - 0.75;
      const honors = Math.min(1.7, p.honors.reduce((t, h) => t + (h.st ? 0 : HONOR[h.h] * (HONOR_YEAR[season - h.y] ?? 0)), 0));
      const age = p.birthDate ? season - Number(p.birthDate.slice(0, 4)) : null, old = age == null ? 0 : -0.14 * Math.max(0, age - PRIME[pos]);
      return { p, weight, parts: { production, start, playing, honors, age: old }, sum: production + start + playing + honors + old };
    });
    // Same spread at every position: the average regular is 70.
    const regulars = raw.filter((r) => r.parts.playing > 0.1 || (pos in FULL_SEASON && r.weight > 0.25)), m = mean((regulars.length ? regulars : raw).map((r) => r.sum));
    const top = [...raw].sort((a, b) => b.sum - a.sum).slice(0, 3), k = (pos === 'LS' ? 8 : 25) / Math.max(0.8, mean(top.map((r) => r.sum)) - m); // long snappers have no stats to separate them
    for (const { p, weight, parts, sum } of raw) {
      const x = sum - m, rating = Math.round(clamp(70 + x * (x > 0 ? k : Math.min(k, 13)), 20, 99)), why = [];
      if (GROUP[pos] === 'OL') why.push('Public stats for blockers cover the whole line, not one player');
      if (pos === 'LS') why.push('There are no public stats for long snappers');
      if (weight < 0.3) why.push(p.exp != null && p.exp <= 3 ? 'Little playing time so far, so draft position counts for more' : 'Little playing time in the last three seasons');
      const pts = (v) => Math.round(v * (x > 0 ? k : Math.min(k, 13)));
      out.set(p.id, { rating, low: why.length > 0, why, parts: [['Production', pts(parts.production)], ['Playing time', pts(parts.playing)], ['Honors', pts(parts.honors)], ['Age', pts(parts.age)], ['Draft position', pts(parts.start)]] });
    }
  }
  return out;
}

/** Calculated ratings, replaced by ratings in the data file and then by my own edits. */
export function applyRatings(players, edits, season) {
  const calc = ratePlayers(players, season);
  return new Map(players.map((p) => { const c = calc.get(p.id), own = edits[p.id] ?? p.rating; return [p.id, { ...c, calculated: c.rating, rating: own ?? c.rating, edited: own != null }]; }));
}
