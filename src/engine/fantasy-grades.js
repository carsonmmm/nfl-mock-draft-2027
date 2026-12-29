// Pick grades and results for the Fantasy Draft.
import { letter, ordinal } from './grades.js';
import { assetValue, depthOf, FULL, rosters, slotValue } from './fantasy.js';
import { STARTERS } from './roster.js';

const clamp = (x) => Math.max(0, Math.min(100, x)), SPECIAL = ['K', 'P', 'LS'], POS = Object.keys(STARTERS);
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const FANTASY_WEIGHTS = { starters: 50, value: 35, trades: 15 };

/** What a pick is judged against: the team's players just before it, and everyone drafted up to and including it. */
function situation(d, i, ctx) {
  const before = { ...d, picks: d.picks.slice(0, i), trades: d.trades.filter((t) => t.at <= i) };
  return { players: rosters(before, ctx).get(d.slots[i].owner).players, gone: new Set(d.picks.slice(0, i + 1).map((x) => x.prospect)) };
}
/** Every pick's situation in order, moving one roster forward instead of rebuilding all of them each time. */
function* situations(d, ctx) {
  const held = new Map([...ctx.teamById.keys()].map((t) => [t, new Set()])), at = new Map(), gone = new Set();
  let next = 0;
  for (let i = 0; i < d.picks.length; i++) {
    for (; next < d.trades.length && d.trades[next].at <= i; next++) {
      const t = d.trades[next], move = (l, from, to) => { for (const a of l) if (a.type === 'player') { held.get(from).delete(a.id); held.get(to).add(a.id); } };
      move(t.gives, t.a, t.b); move(t.gets, t.b, t.a);
    }
    const id = d.picks[i].prospect, team = held.get(d.slots[i].owner), players = [...team].sort((a, b) => at.get(a) - at.get(b));
    gone.add(id); at.set(id, i);
    yield { players, gone };
    team.add(id);
  }
}

export function gradeFantasyPick(d, i, ctx, now = situation(d, i, ctx)) {
  const slot = d.slots[i], p = ctx.playerById.get(d.picks[i].prospect), n = slot.overall, team = ctx.teamById.get(slot.owner);
  const mates = now.players.map((id) => ctx.playerById.get(id)).filter((x) => x.position === p.position).sort((a, b) => b.rating - a.rating), have = mates.length, role = have < STARTERS[p.position];
  const special = SPECIAL.includes(p.position), value = special ? 78 : clamp(76 + 46 * Math.log((n + 12) / (p.rank + 12))), need = role ? 88 : have < STARTERS[p.position] * 2 ? 72 : 58;
  const score = Math.round(value * 0.7 + need * 0.3), gone = now.gone, left = [];
  for (const x of ctx.board) if (!gone.has(x.id) && !SPECIAL.includes(x.position)) { left.push(x); if (left.length === 3) break; }
  const age = p.age, gap = n - p.rank, pos = FULL[p.position], near = Math.max(5, p.rank * 0.12);
  const first = special ? `${p.name} is rated ${p.rating} and is number ${p.positionRank} among ${pos}s.`
    : `${p.name}, rated ${p.rating}${age ? ` at age ${age}` : ''}, is ranked ${ordinal(p.rank)} in the pool and went ${ordinal(n)}${gap > near ? `, ${count(gap, 'spot')} later than expected` : gap < -near ? `, ${count(-gap, 'spot')} earlier than expected` : ', about where expected'}.`;
  const second = role ? (have ? `He joins ${mates[0].name} as a starting ${pos} for the ${team.nickname}.` : `He is the first ${pos} on the ${team.nickname} roster.`) : `The ${team.nickname} already had ${mates.slice(0, 2).map((x) => x.name).join(' and ')} at ${pos}, so he ${p.rating > mates[0].rating ? 'pushes for the top job' : 'adds depth'}.`;
  const h = p.honors?.find((x) => !x.st), s = !special && gap < -near && left[0]?.rank < p.rank ? `${left[0].name} (${left[0].position}, ranked ${ordinal(left[0].rank)}) was still available.`
    : h ? `He was ${h.h === 'PB' ? 'a Pro Bowl pick' : h.h === 'AP1' ? 'first-team All-Pro' : 'second-team All-Pro'} in ${h.y}.` : p.injury ? `${/reserve/i.test(p.injury.status) ? 'He is on' : 'He is listed as'} ${p.injury.status.toLowerCase().replace('reserve list', 'the reserve list')}${p.injury.part ? ` (${p.injury.part.toLowerCase()})` : ''}.` : null;
  return { score, grade: letter(score), parts: { value, needs: need }, text: [first, second, s].filter(Boolean), available: left };
}

const IMPORTANCE = { QB: 3, EDGE: 1.2, OT: 1.2, WR: 1.1, CB: 1.1, K: 0.3, P: 0.3, LS: 0.1 };

export function fantasyResults(d, ctx) {
  const each = situations(d, ctx), graded = d.picks.map((x, i) => ({ i, s: d.slots[i], p: ctx.playerById.get(x.prospect), ...gradeFantasyPick(d, i, ctx, each.next().value) }));
  const rows = [...ctx.teamById.keys()].map((team) => {
    const depth = depthOf(d, team, ctx), starters = POS.flatMap((pos) => depth[pos].slice(0, STARTERS[pos]));
    const w = (p) => IMPORTANCE[p.position] ?? 1, strength = starters.length ? starters.reduce((s, p) => s + p.rating * w(p), 0) / starters.reduce((s, p) => s + w(p), 0) : 0;
    const total = (l) => l.reduce((s, a) => s + assetValue(a, d, ctx), 0);
    const trades = d.trades.filter((t) => t.a === team || t.b === team).map((t) => { const [other, out, into] = t.a === team ? [t.b, t.gives, t.gets] : [t.a, t.gets, t.gives], gave = total(out), got = total(into); return { at: t.at, other, out, into, gave, got, net: got - gave }; });
    return { team, depth, starters, strength, trades, picks: graded.filter((x) => x.s.owner === team) };
  });
  const m = rows.reduce((s, r) => s + r.strength, 0) / rows.length, sd = Math.sqrt(rows.reduce((s, r) => s + (r.strength - m) ** 2, 0) / rows.length) || 1;
  const teams = rows.map((r) => {
    const net = r.trades.reduce((s, t) => s + t.net, 0), gave = r.trades.reduce((s, t) => s + t.gave, 0), w = (x) => slotValue(x.s.overall);
    const parts = [
      { key: 'starters', label: 'Starting lineup', weight: FANTASY_WEIGHTS.starters, score: r.starters.length ? clamp(76 + ((r.strength - m) / sd) * 9) : null, note: `Average starter rating ${r.strength.toFixed(1)}; the league average is ${m.toFixed(1)}` },
      { key: 'value', label: 'Value', weight: FANTASY_WEIGHTS.value, score: r.picks.length ? r.picks.reduce((s, x) => s + x.parts.value * w(x), 0) / r.picks.reduce((s, x) => s + w(x), 0) : null, note: `${r.picks.filter((x) => x.s.overall >= x.p.rank).length} of ${r.picks.length} picks went at or after their pool rank` },
      { key: 'trades', label: 'Trades', weight: FANTASY_WEIGHTS.trades, score: r.trades.length ? clamp(75 + (150 * net) / Math.max(1, gave)) : null, note: r.trades.length ? `${count(r.trades.length, 'trade')}, ${Math.abs(Math.round(net))} points ${net >= 0 ? 'gained' : 'lost'}` : 'No trades, so the other parts count for more' },
    ].map((x) => ({ ...x, score: x.score == null ? null : Math.round(x.score) }));
    const used = parts.filter((x) => x.score != null), score = r.starters.length ? Math.round(used.reduce((s, x) => s + x.score * x.weight, 0) / used.reduce((s, x) => s + x.weight, 0)) : null;
    return { ...r, parts, score, grade: score == null ? null : letter(score) };
  });
  const ranked = teams.filter((t) => t.score != null).sort((a, b) => b.score - a.score);
  ranked.forEach((t) => { t.place = ranked.findIndex((x) => x.score === t.score) + 1; });
  const moved = graded.filter((x) => !SPECIAL.includes(x.p.position)).map((x) => ({ ...x, diff: slotValue(x.p.rank) - slotValue(x.s.overall) })).filter((x) => Math.abs(x.s.overall - x.p.rank) >= 5);
  return { graded, teams, ranked, steals: moved.filter((x) => x.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 8), reaches: moved.filter((x) => x.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 8) };
}
