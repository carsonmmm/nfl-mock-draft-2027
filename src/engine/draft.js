// Draft state. Plain data only, so it can be saved as text. Every function returns a new state.
export const TIMERS = { realistic: 'Realistic', 30: '30 seconds', 60: '60 seconds', 120: '2 minutes', off: 'Off' };
const REALISTIC = [480, 420, 300, 300, 300, 300, 240]; // 2026 NFL limits; 2027 limits are not published yet

export const pickSeconds = (timer, round) => (timer === 'off' ? null : timer === 'realistic' ? REALISTIC[round - 1] : Number(timer));

const slim = ({ id, round, overall, pickInRound, original, owner, label }) => ({ id, round, overall, pickInRound, original, owner, label });
/** `later` holds picks that can be traded but are not made in this draft: later rounds and next year's picks. */
export const createDraft = ({ slots, future = [], seed, config }) => ({
  version: 2, seed, config, picks: [], trades: [],
  slots: slots.filter((s) => s.round <= config.rounds).map(slim),
  later: [...slots.filter((s) => s.round > config.rounds).map(slim), ...future],
});
export const futurePicks = (file, season) => {
  const gone = new Set(file.forfeited);
  return file.picks.filter((p) => p.season === season && !gone.has(p.id)).map(({ id, round, original, owner }) => ({ id, season, round, overall: null, original, owner }));
};
export const onClock = (d) => d.slots[d.picks.length] ?? null;
export const isMine = (d, slot) => !!slot && d.config.teams.includes(slot.owner);
export const nextMine = (d) => d.slots.slice(d.picks.length).find((s) => isMine(d, s)) ?? null;
export const drafted = (d) => new Set(d.picks.map((p) => p.prospect));

export function makePick(d, prospect) {
  const slot = onClock(d);
  if (!slot) throw new Error('The draft is over');
  if (d.picks.some((p) => p.prospect === prospect)) throw new Error('That player was already drafted');
  return { ...d, picks: [...d.picks, { slot: slot.id, prospect }] };
}

/** Back to when `n` picks had been made. Trades made after that are returned. */
function rewind(d, n) {
  const owner = new Map();
  for (const t of d.trades.filter((x) => x.at > n).reverse()) {
    for (const x of t.gives) owner.set(x.id, t.a);
    for (const x of t.gets) owner.set(x.id, t.b);
  }
  const back = (s) => (owner.has(s.id) ? { ...s, owner: owner.get(s.id) } : s);
  return { ...d, picks: d.picks.slice(0, n), trades: d.trades.filter((x) => x.at <= n), slots: d.slots.map(back), later: d.later.map(back) };
}

/** The draft as it was when I last picked, or null when I have not picked yet. */
export function undoMyPick(d) {
  for (let i = d.picks.length - 1; i >= 0; i--) if (isMine(d, d.slots[i])) return rewind(d, i);
  return null;
}

/** Highly ranked players still available well past their consensus rank. */
export function slides(d, board) {
  const slot = onClock(d), gone = drafted(d);
  return slot ? board.filter((p) => p.rank && p.rank <= 100 && !gone.has(p.id) && slot.overall - p.rank >= Math.max(10, p.rank * 0.6)) : [];
}

/** Whether a stored draft still matches the loaded teams, prospects and players. */
export function fitsData(d, { board, teamById, playerById }) {
  if (d?.version !== 2) return false;
  const known = new Set(board.map((p) => p.id));
  return d.slots.every((s) => teamById.has(s.owner)) && d.picks.every((p) => known.has(p.prospect))
    && d.trades.every((t) => [...t.gives, ...t.gets].every((a) => a.type === 'pick' || playerById.has(a.id)));
}
