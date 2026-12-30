// Grades and draft results. Everything is worked out from the picks, the board and the real rosters. See README "How grades work".
import { POSITIONS } from './board.js';
import { needsNow, POSITION_VALUE } from './ai.js';
import { STARTERS, teamsNow } from './roster.js';
import { assetValue, pickValue, playerValue } from './trades.js';

const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
const LETTERS = [[94, 'A+'], [89, 'A'], [85, 'A-'], [81, 'B+'], [76, 'B'], [72, 'B-'], [68, 'C+'], [63, 'C'], [58, 'C-'], [45, 'D'], [0, 'F']];
export const letter = (score) => LETTERS.find(([min]) => score >= min)[1];
export const WEIGHTS = { value: 40, needs: 30, position: 15, trades: 15 };
const SPECIAL = ['K', 'P', 'LS'];
const FULL = { QB: 'quarterback', RB: 'running back', WR: 'wide receiver', TE: 'tight end', OT: 'offensive tackle', OG: 'guard', C: 'center', EDGE: 'edge rusher', DT: 'defensive tackle', LB: 'linebacker', CB: 'cornerback', S: 'safety', K: 'kicker', P: 'punter', LS: 'long snapper' };
export const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
const Cap = (s) => s[0].toUpperCase() + s.slice(1);
const an = (word) => (/^[aeiou]/i.test(word) ? 'an ' : 'a ') + word;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const maps = new WeakMap();
const indexed = (board) => { if (!maps.has(board)) maps.set(board, new Map(board.map((p) => [p.id, p]))); return maps.get(board); };
const picksBy = (d, team, byId, end = d.picks.length) => d.picks.slice(0, end).flatMap((x, i) => (d.slots[i].owner === team ? [{ i, s: d.slots[i], p: byId.get(x.prospect) }] : []));
const taken = (list) => list.map((x) => ({ position: x.p.position, round: x.s.round }));

/** Teams as they stood when pick `i` was made. */
const teamsAt = (d, i, ctx) => teamsNow(ctx, { trades: d.trades.filter((t) => t.at <= i) });

/** 75 is exactly on schedule. `better` is how many higher-ranked players were still available. */
const valueScore = (rank, overall, better) => clamp(75 + 62 * Math.log((overall + 6) / (rank + 6)) + (better === 0 ? 12 : better <= 2 ? 6 : 0));
const needScore = (need) => clamp(42 + need * 6.5);
const positionScore = (pos, round) => clamp(72 + (SPECIAL.includes(pos) ? (round < 6 ? -25 : 0) : POSITION_VALUE[pos] * 18));

/** Grade, parts and two or three sentences for pick `i`. */
export function gradePick(d, i, ctx) {
  const byId = indexed(ctx.board), slot = d.slots[i], p = byId.get(d.picks[i].prospect), rank = p.rank ?? ctx.board.length;
  const team = teamsAt(d, i, ctx).get(slot.owner), earlier = picksBy(d, slot.owner, byId, i), needs = needsNow(team, taken(earlier));
  const gone = new Set(d.picks.slice(0, i + 1).map((x) => x.prospect)), left = ctx.board.filter((x) => x.rank && !gone.has(x.id));
  const need = needs[p.position], special = SPECIAL.includes(p.position), parts = { value: special ? 75 : valueScore(rank, slot.overall, left.filter((x) => x.rank < rank).length), needs: needScore(need), position: positionScore(p.position, slot.round) };
  // Only one quarterback plays, so a second one drafted has little use however good the value.
  const spare = p.position === 'QB' && earlier.some((x) => x.p.position === 'QB');
  if (spare) { parts.value = Math.min(parts.value, 75); parts.needs = Math.min(parts.needs, 42); parts.position = 50; }
  const score = Math.round(parts.value * 0.6 + parts.needs * 0.28 + parts.position * 0.12);
  return { score, grade: letter(score), parts, text: explain({ p, rank, slot, team, needs, earlier, left, season: ctx.season }), available: left.slice(0, 3) };
}

function explain({ p, rank, slot, team, needs, earlier, left, season }) {
  const n = slot.overall, gap = n - rank, pos = FULL[p.position], name = team.nickname, near = Math.max(4, rank * 0.15);
  const where = `${p.name} is ranked ${ordinal(rank)} and went ${ordinal(n)}`;
  const best = left.length > 0 && rank < left[0].rank;
  const value = SPECIAL.includes(p.position) ? `${p.name} went ${ordinal(n)}. Boards rank few kickers, punters and long snappers, so value is graded as neutral.` : gap > near ? `${where}, ${count(gap, 'spot')} later than the consensus${best ? ' and the highest-ranked player left' : ''}.`
    : gap < -near ? `${where}, ${count(-gap, 'spot')} earlier than the consensus.`
      : best ? `${where}, the highest-ranked player left on the board.` : `${where}, close to where the consensus has the ${p.school} ${pos}.`;

  const order = POSITIONS.filter((x) => !SPECIAL.includes(x)).sort((a, b) => needs[b] - needs[a]), at = order.indexOf(p.position), top = order[0];
  const chart = team.depth[p.position], starters = chart.slice(0, STARTERS[p.position]), ending = starters.filter((x) => x.through === season), staying = starters.filter((x) => x.through > season);
  const same = earlier.filter((x) => x.p.position === p.position);
  let need;
  if (same.length) need = `The ${name} already drafted ${same.map((x) => x.p.name).join(' and ')} at ${pos}, so this adds depth more than it fills a hole.`;
  else if (ending.length && needs[p.position] >= 4) need = `${Cap(pos)} is ${at === 0 ? `the ${name}' biggest need` : `${an(needs[p.position] >= 7 ? 'high' : 'medium')} need for the ${name}`}, and ${ending.map((x) => x.name).join(' and ')} ${ending.length > 1 ? 'have contracts' : 'has a contract'} ending in ${season}.`;
  else if (needs[p.position] >= 7 || at === 0) need = `${Cap(pos)} is ${at === 0 ? `the ${name}' biggest need` : `a high need for the ${name}`}${starters[0] ? `, where ${starters[0].name} leads the current depth chart` : ''}.`;
  else if (needs[p.position] >= 4) need = `${Cap(pos)} is a medium need for the ${name}, behind ${FULL[top]}.`;
  else if (staying.length) need = `The ${name} have ${staying.slice(0, 2).map((x) => x.name).join(' and ')} signed past ${season} at ${pos}, and ${FULL[top]} is a bigger need.`;
  else need = `${Cap(pos)} is a low need for the ${name}; ${FULL[top]} is their biggest.`;

  const better = left.find((x) => x.position === top && x.rank <= n + 10);
  let fit = null;
  if (SPECIAL.includes(p.position)) fit = p.positionRank ? `${p.name} is the ${ordinal(p.positionRank)}-ranked ${pos} in this class.` : null;
  else if (gap < -near && left[0] && left[0].rank < rank - 3) fit = `${left[0].name} (${left[0].position}, ranked ${ordinal(left[0].rank)}) was still available.`;
  else if (needs[p.position] < 4 && better) fit = `${better.name}, ranked ${ordinal(better.rank)}, was there at ${FULL[top]}.`;
  else if (p.report?.strengths?.length) fit = `A listed strength: ${p.report.strengths[0][0].toLowerCase() + p.report.strengths[0].slice(1)}.`;
  else if (p.positionRank && p.positionRank <= 12) fit = `${p.name} is the ${ordinal(p.positionRank)}-ranked ${pos} in this class${p.boardCount > 1 ? `, with board ranks from ${p.high} to ${p.low}` : ''}.`;
  return [value, need, fit].filter(Boolean);
}

const weighted = (list, f, w) => list.reduce((s, x) => s + f(x) * w(x), 0) / list.reduce((s, x) => s + w(x), 0);

/** Share of the most need relief these picks could have given, from 0 to 1. */
function needsFilled(start, list) {
  const relief = (choose) => {
    let needs = { ...start }, total = 0;
    for (const x of list) {
      const pos = choose(needs, x), next = needsNow({ needs }, [{ position: pos, round: x.s.round }]);
      total += Math.max(0, needs[pos] - 2) * (1 - next[pos] / Math.max(0.01, needs[pos]));
      needs = next;
    }
    return total;
  };
  const best = relief((needs) => Object.keys(needs).filter((k) => !SPECIAL.includes(k)).sort((a, b) => needs[b] - needs[a])[0]);
  return best > 0 ? relief((_, x) => x.p.position) / best : 1;
}

export function tradesOf(d, team, ctx) {
  const total = (l) => l.reduce((s, a) => s + assetValue(a, d, ctx), 0);
  return d.trades.filter((t) => t.a === team || t.b === team).map((t) => {
    const [other, out, into] = t.a === team ? [t.b, t.gives, t.gets] : [t.a, t.gets, t.gives], gave = total(out), got = total(into);
    return { at: t.at, other, out, into, gave, got, net: got - gave };
  });
}

export function results(d, ctx) {
  const byId = indexed(ctx.board), chart = ctx.charts.find((c) => c.id === 'modern'), now = teamsNow(ctx, d);
  const graded = d.picks.map((x, i) => ({ i, s: d.slots[i], p: byId.get(x.prospect), ...gradePick(d, i, ctx) }));
  const worth = (x) => pickValue(x.s.overall, chart);
  const teams = [...ctx.teamById.keys()].map((team) => {
    const picks = graded.filter((x) => x.s.owner === team), trades = tradesOf(d, team, ctx);
    const gave = trades.reduce((s, t) => s + t.gave, 0), net = trades.reduce((s, t) => s + t.net, 0);
    const filled = picks.length ? needsFilled(now.get(team).needs, picks) : null;
    const parts = [
      { key: 'value', label: 'Value', weight: WEIGHTS.value, score: picks.length ? weighted(picks, (x) => x.parts.value, worth) : null, note: picks.length ? `${picks.filter((x) => x.s.overall - x.p.rank >= 0).length} of ${picks.length} picks went at or after their consensus rank` : 'No picks' },
      { key: 'needs', label: 'Needs filled', weight: WEIGHTS.needs, score: filled == null ? null : clamp(20 + 80 * filled ** 2.2), note: filled == null ? 'No picks' : `Picks covered ${Math.round(clamp(filled * 100))}% of the need they could have` },
      { key: 'position', label: 'Positional value', weight: WEIGHTS.position, score: picks.length ? weighted(picks, (x) => x.parts.position, worth) : null, note: picks.length ? `${picks.filter((x) => POSITION_VALUE[x.p.position] >= 0.8).length} of ${picks.length} picks at premium positions` : 'No picks' },
      { key: 'trades', label: 'Trades', weight: WEIGHTS.trades, score: trades.length ? clamp(75 + (150 * net) / Math.max(1, gave)) : null, note: trades.length ? `${count(trades.length, 'trade')}, ${Math.abs(Math.round(net))} points ${net >= 0 ? 'gained' : 'lost'}` : 'No trades, so the other parts count for more' },
    ].map((x) => ({ ...x, score: x.score == null ? null : Math.round(x.score) }));
    const used = parts.filter((x) => x.score != null);
    const score = picks.length ? Math.round(weighted(used, (x) => x.score, (x) => x.weight)) : null;
    const needs = needsNow(now.get(team), taken(picks));
    return { team, picks, trades, parts, score, grade: score == null ? null : letter(score), needs, remaining: POSITIONS.filter((k) => !SPECIAL.includes(k) && needs[k] >= 5).sort((a, b) => needs[b] - needs[a]) };
  });
  const ranked = teams.filter((t) => t.score != null).sort((a, b) => b.score - a.score);
  ranked.forEach((t) => { t.place = ranked.findIndex((x) => x.score === t.score) + 1; });
  const diff = (x) => pickValue(x.p.rank ?? 256, chart) - worth(x);
  const moved = graded.map((x) => ({ ...x, diff: diff(x) })).filter((x) => Math.abs(x.s.overall - x.p.rank) >= 5 && !SPECIAL.includes(x.p.position));
  return {
    graded, teams, ranked,
    steals: moved.filter((x) => x.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 8),
    reaches: moved.filter((x) => x.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 8),
  };
}

/** Depth charts by position: this season, and next season with expiring players gone and new ones added. */
export function depthChange(d, team, ctx) {
  const byId = indexed(ctx.board), before = ctx.teamById.get(team).depth, now = teamsNow(ctx, d).get(team).depth, chart = ctx.charts.find((c) => c.id === 'modern');
  const drafted = picksBy(d, team, byId), known = (x) => { const p = ctx.playerById.get(x.id); return p ? playerValue(p, ctx, 'modern') : 0; };
  return Object.fromEntries(POSITIONS.map((pos) => {
    const after = now[pos].filter((x) => x.through !== ctx.season).map((x) => ({ ...x, how: x.acquired ? 'trade' : null, worth: known(x) }));
    // A current starter keeps the job unless the new player is worth clearly more.
    for (const x of after.slice(0, STARTERS[pos] ?? 1)) x.worth *= 1.5;
    for (const x of drafted.filter((y) => y.p.position === pos)) {
      const w = pickValue(x.s.overall, chart), spot = after.findIndex((y) => y.worth < w);
      after.splice(spot < 0 ? after.length : spot, 0, { id: x.p.id, name: x.p.name, how: 'draft', overall: x.s.overall, worth: w });
    }
    return [pos, { before: before[pos], after, leaving: now[pos].filter((x) => x.through === ctx.season), traded: before[pos].filter((x) => !now[pos].some((y) => y.id === x.id)) }];
  }));
}
