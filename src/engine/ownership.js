// Turns a selection order (by original team) into numbered draft slots with current owners.

/** Work out conditional picks from the order. Returns Map(pickId -> extra history step). */
function settleConditions(conditions, order, season) {
  const moves = new Map();
  for (const c of conditions) {
    if (c.season !== season) continue;
    if (c.type !== 'earlier-of') throw new Error(`Unknown condition type "${c.type}" on ${c.id}`);
    const sorted = [...c.originals].sort((a, b) => order[c.round].indexOf(a) - order[c.round].indexOf(b));
    sorted.forEach((team, i) => moves.set(`${c.season}-${c.round}-${team}`, { to: i === 0 ? c.earlierTo : c.laterTo, condition: c }));
  }
  return moves;
}

export const compLabel = (c) => {
  const word = c.kind === 'special' ? 'special comp' : 'comp';
  return c.status === 'official' ? word[0].toUpperCase() + word.slice(1) : `Projected ${word}`;
};

/**
 * @param picksData contents of picks.json
 * @param rounds    {1: [team ids], ...} selection order by original team
 */
export function resolveSlots(picksData, rounds, { season, comp = true }) {
  const byId = new Map(picksData.picks.map((p) => [p.id, p]));
  const conditional = settleConditions(picksData.conditions, rounds, season);
  const forfeited = new Set(picksData.forfeited);
  const slots = [];
  for (const round of Object.keys(rounds).map(Number).sort((a, b) => a - b)) {
    const inRound = [];
    for (const original of rounds[round]) {
      const id = `${season}-${round}-${original}`;
      if (forfeited.has(id)) continue;
      const pick = byId.get(id);
      if (!pick) throw new Error(`picks.json has no entry for ${id}`);
      const move = conditional.get(id);
      const history = [...pick.history];
      if (move && move.to !== pick.owner) {
        const { date, detail, source } = move.condition;
        history.push({ from: pick.owner, to: move.to, date, detail, source });
      }
      inRound.push({
        id, season, round, original, owner: move ? move.to : pick.owner, history, kind: 'regular', label: null,
        status: pick.status, note: pick.note, condition: move?.condition.text ?? null,
      });
    }
    if (comp) {
      const extra = picksData.compensatory.filter((c) => c.season === season && c.round === round).sort((a, b) => a.order - b.order);
      for (const c of extra) {
        inRound.push({
          id: c.id, season, round, original: c.owner, owner: c.owner, history: [], kind: c.kind, label: compLabel(c),
          status: c.status, note: c.note, condition: null,
        });
      }
    }
    inRound.forEach((s, i) => slots.push({ ...s, pickInRound: i + 1, overall: slots.length + 1 }));
  }
  return slots;
}
