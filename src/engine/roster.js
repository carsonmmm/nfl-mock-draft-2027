// Depth charts and needs after player trades. The data files themselves are never changed.
export const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, OG: 2, C: 1, EDGE: 2, DT: 2, LB: 2, CB: 3, S: 2, K: 1, P: 1, LS: 1 };

const entry = (p) => ({ id: p.id, name: p.name, birthDate: p.birthDate, exp: p.exp, through: p.contract?.through ?? null, pick: p.pick, out: p.reserve, acquired: true });
const worth = (x) => (x?.contract?.apy ?? 0) + (x?.snaps ?? 0) * 10;

/** Every team as it stands after the trades in this draft. */
export function teamsNow({ teamById, playerById }, d) {
  const moves = d.trades.flatMap((t) => [...t.gives.map((a) => [a, t.a, t.b]), ...t.gets.map((a) => [a, t.b, t.a])]).filter(([a]) => a.type === 'player');
  if (!moves.length) return teamById;
  const now = new Map(teamById);
  const edit = (id) => { const t = now.get(id); const copy = { ...t, needs: { ...t.needs }, depth: { ...t.depth } }; now.set(id, copy); return copy; };
  for (const [asset, from, to] of moves) {
    const p = playerById.get(asset.id), pos = p.position, n = STARTERS[pos];
    const old = edit(from), at = old.depth[pos].findIndex((x) => x.id === p.id);
    old.depth[pos] = old.depth[pos].filter((x) => x.id !== p.id);
    if (at >= 0 && at < n) old.needs[pos] = Math.min(10, Math.max(old.needs[pos] + 3, 6.5));
    const next = edit(to), list = next.depth[pos];
    let spot = list.findIndex((x) => worth(playerById.get(x.id)) < worth(p));
    if (spot < 0) spot = list.length;
    next.depth[pos] = [...list.slice(0, spot), entry(p), ...list.slice(spot)];
    if (spot < n) next.needs[pos] *= 0.5;
  }
  return now;
}
