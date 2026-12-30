// Plays out the rest of the season many times to see where each pick can land.
// Team strength comes only from this season's scores. The settings were fitted on the last weeks and playoffs of 2010-2025.
import { computeDraftOrder } from './draft-order.js';
import { resolveSlots } from './ownership.js';
import { isPlayed } from './standings.js';

const HOME = 1.8; // points for playing at home
const CAP = 17; // a bigger win than this counts as this
const PRIOR = 4; // pulls every team toward average, like four extra games against average teams
const SPREAD = 12; // how far results usually land from the expected margin

/** Map of team to points better than an average team, adjusted for opponents. */
export function strengths(teams, games) {
  const s = new Map(teams.map((t) => [t.id, 0])), played = games.filter((g) => g.homeScore != null && g.awayScore != null);
  const margin = (g) => Math.max(-CAP, Math.min(CAP, g.homeScore - g.awayScore)) - (g.type === 'SB' ? 0 : HOME);
  const list = new Map(teams.map((t) => [t.id, []]));
  for (const g of played) { const m = margin(g); list.get(g.home).push([g.away, m]); list.get(g.away).push([g.home, -m]); }
  for (let i = 0; i < 100; i++) for (const [t, l] of list) s.set(t, l.reduce((sum, [other, m]) => sum + m + s.get(other), 0) / (l.length + PRIOR));
  return s;
}

function normal(z) { // chance that a normal value is below z
  const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989422804 * Math.exp((-z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}
export const winChance = (home, away, neutral = false) => normal((home - away + (neutral ? 0 : HOME)) / SPREAD);

function random(seed) { // mulberry32, so the same data always gives the same odds
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** step(n) adds n runs and read() gives the odds so far, so a screen can work in small parts. */
export function createOdds({ teams, games, playoffPicks = {}, picks, season, seed = 2027 }) {
  const s = strengths(teams, games), next = random(seed), left = new Map(games.filter((g) => g.type === 'REG' && !isPlayed(g)).map((g) => [g.id, winChance(s.get(g.home), s.get(g.away))]));
  const firsts = { ...picks, conditions: picks.conditions.filter((c) => c.round === 1) };
  const decide = (round, home, away) => (next() < winChance(s.get(home), s.get(away), round === 'SB') ? home : away);
  const byPick = new Map(teams.map((t) => [t.id, { at: Array(33).fill(0), playoffs: 0, owners: {} }])), byTeam = new Map(teams.map((t) => [t.id, { first: 0, top5: 0, top10: 0 }]));
  let runs = 0;
  const api = {
    step(n) {
      for (let i = 0; i < n; i++, runs++) {
        const played = games.map((g) => (left.has(g.id) ? { ...g, pickedWinner: next() < left.get(g.id) ? g.home : g.away } : g));
        const { first } = computeDraftOrder({ teams, games: played, playoffPicks, decide }), best = new Map();
        const owner = new Map(resolveSlots(firsts, { 1: first.map((x) => x.team) }, { season, comp: false }).map((x) => [x.original, x.owner]));
        for (const { team, position, group } of first) {
          const p = byPick.get(team), o = owner.get(team);
          p.at[position]++;
          if (group !== 'Missed playoffs') p.playoffs++;
          if (!o) continue; // forfeited
          p.owners[o] = (p.owners[o] ?? 0) + 1;
          if (!best.has(o)) best.set(o, position);
        }
        for (const [t, position] of best) { const x = byTeam.get(t); if (position === 1) x.first++; if (position <= 5) x.top5++; if (position <= 10) x.top10++; }
      }
      return api;
    },
    read() {
      const upTo = (at, n) => at.slice(1, n + 1).reduce((a, b) => a + b, 0) / runs;
      const place = (at, share) => { let n = 0; for (let i = 1; i <= 32; i++) { n += at[i]; if (n >= share * runs) return i; } return 32; };
      return {
        runs,
        // from and to leave out the lowest and highest 10% of runs
        byPick: [...byPick].map(([original, p]) => ({ original, first: upTo(p.at, 1), top5: upTo(p.at, 5), top10: upTo(p.at, 10), playoffs: p.playoffs / runs, average: p.at.reduce((a, n, i) => a + n * i, 0) / runs,
          from: place(p.at, 0.1), to: place(p.at, 0.9), owners: Object.fromEntries(Object.entries(p.owners).map(([t, n]) => [t, n / runs])) })).sort((a, b) => a.average - b.average),
        byTeam: [...byTeam].map(([team, x]) => ({ team, first: x.first / runs, top5: x.top5 / runs, top10: x.top10 / runs })),
      };
    },
  };
  return api;
}

export const percent = (x) => (x <= 0 ? '–' : x >= 1 ? '100%' : x < 0.01 ? '<1%' : x > 0.99 && x * 100 >= 99.5 ? '>99%' : `${Math.round(x * 100)}%`);
