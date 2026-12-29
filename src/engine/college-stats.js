// College stat lines: totals, and the columns that make sense for each position.
const LONGEST = ['fgLong', 'puntLong'];

export function careerTotals(seasons) {
  const out = {};
  for (const { season: _s, team: _t, ...line } of seasons) for (const [k, v] of Object.entries(line)) {
    out[k] = LONGEST.includes(k) ? Math.max(out[k] ?? 0, v) : Math.round(((out[k] ?? 0) + v) * 10) / 10;
  }
  return out;
}

const n = (key) => (r) => (r[key] ?? 0).toLocaleString('en-US');
const rate = (top, bottom, scale = 1) => (r) => (r[bottom] ? ((r[top] ?? 0) * scale / r[bottom]).toFixed(1) : '–');
const both = (a, b) => (r) => `${r[a] ?? 0}/${r[b] ?? 0}`;
const col = (label, title, show) => ({ label, title, show });

const rushing = [col('Car', 'Carries', n('car')), col('Rush yds', 'Rushing yards', n('rushYds')), col('Rush TD', 'Rushing touchdowns', n('rushTD'))];
const receiving = [col('Rec', 'Receptions', n('rec')), col('Yds', 'Receiving yards', n('recYds')), col('Avg', 'Yards per catch', rate('recYds', 'rec')), col('TD', 'Receiving touchdowns', n('recTD'))];
const defense = [
  col('Tkl', 'Total tackles', n('tkl')), col('Solo', 'Solo tackles', n('solo')), col('TFL', 'Tackles for loss', n('tfl')), col('Sacks', 'Sacks', n('sacks')),
  col('Int', 'Interceptions', n('defInt')), col('PD', 'Passes defended', n('pd')), col('TD', 'Defensive touchdowns', n('defTD')),
];
const COLUMNS = {
  QB: [
    col('Cmp/Att', 'Completions and attempts', both('cmp', 'att')), col('Pct', 'Completion percentage', rate('cmp', 'att', 100)), col('Yds', 'Passing yards', n('passYds')),
    col('Y/A', 'Yards per attempt', rate('passYds', 'att')), col('TD', 'Passing touchdowns', n('passTD')), col('Int', 'Interceptions thrown', n('int')), ...rushing.slice(1),
  ],
  RB: [col('Car', 'Carries', n('car')), col('Yds', 'Rushing yards', n('rushYds')), col('Avg', 'Yards per carry', rate('rushYds', 'car')), col('TD', 'Rushing touchdowns', n('rushTD')), col('Rec', 'Receptions', n('rec')), col('Rec yds', 'Receiving yards', n('recYds')), col('Rec TD', 'Receiving touchdowns', n('recTD'))],
  WR: [...receiving, ...rushing.slice(1)],
  TE: receiving,
  K: [col('FG', 'Field goals made and attempted', both('fgm', 'fga')), col('Pct', 'Field goal percentage', rate('fgm', 'fga', 100)), col('Long', 'Longest field goal', n('fgLong')), col('XP', 'Extra points made and attempted', both('xpm', 'xpa'))],
  P: [col('Punts', 'Punts', n('punts')), col('Avg', 'Yards per punt', rate('puntYds', 'punts')), col('In 20', 'Punts inside the 20', n('in20')), col('Long', 'Longest punt', n('puntLong'))],
  EDGE: defense, DT: defense, LB: defense, CB: defense, S: defense,
};
/** Null for positions with no box-score stats (offensive line and long snapper). */
export const statColumns = (position) => COLUMNS[position] ?? null;
