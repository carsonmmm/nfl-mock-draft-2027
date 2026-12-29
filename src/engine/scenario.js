// Order editor choices: { gameId: teamId | 'TIE' }. Real results always win.
const usable = (g, pick) => g.type === 'REG' && g.homeScore == null && [g.home, g.away, 'TIE'].includes(pick);

export const applyPicks = (games, picks) =>
  games.map((g) => (usable(g, picks[g.id]) ? { ...g, pickedWinner: picks[g.id] } : g));

export const countPicks = (games, picks) => games.filter((g) => usable(g, picks[g.id])).length;
