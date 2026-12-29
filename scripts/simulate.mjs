// npm run simulate [count]: automated seven-round drafts, with a report on where the top 32 prospects went.
import { readFileSync } from 'node:fs';
import { computeDraftOrder } from '../src/engine/draft-order.js';
import { resolveSlots } from '../src/engine/ownership.js';
import { buildBoard } from '../src/engine/board.js';
import { createDraft } from '../src/engine/draft.js';
import { advance } from '../src/engine/ai.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url), 'utf8'));
const count = Number(process.argv[2] ?? 200), teams = load('teams').teams, meta = load('meta');
const order = computeDraftOrder({ teams, games: load('schedule').games });
const slots = resolveSlots(load('picks'), order.rounds, { season: meta.draftYear });
const board = buildBoard(load('prospects')).filter((p) => p.rank), byId = new Map(board.map((p) => [p.id, p]));
const ctx = { board, teamById: new Map(teams.map((t) => [t.id, t])) };
const at = new Map(board.map((p) => [p.id, []])), qbR1 = [], first = new Map();
let reach = [], fall = [];
for (let seed = 1; seed <= count; seed++) {
  const d = advance(createDraft({ slots, seed, config: { teams: [], rounds: 7 } }), ctx);
  let q = 0;
  d.picks.forEach((x, i) => {
    const p = byId.get(x.prospect), n = i + 1, s = d.slots[i];
    at.get(p.id).push(n);
    if (s.round === 1) { q += p.position === 'QB'; if (p.rank > n * 1.6 + 12) reach.push(`${p.name} (ranked ${p.rank}) at ${n} to ${s.owner}, draft ${seed}`); }
    if (p.rank <= 32 && n > p.rank * 2 + 12) fall.push(`${p.name} (ranked ${p.rank}) at ${n}, draft ${seed}`);
    if (n <= 5) { const k = `${n} ${s.owner} ${p.name} ${p.position}`; first.set(k, (first.get(k) ?? 0) + 1); }
  });
  qbR1.push(q);
}
const mid = (a) => a[Math.floor(a.length / 2)];
console.log(`${count} drafts of ${slots.length} picks, no crashes.\n\nRank  Prospect                      Pos   Earliest  Median  Latest`);
for (const p of board.slice(0, 32)) {
  const a = at.get(p.id).sort((x, y) => x - y);
  console.log(String(p.rank).padStart(4), ' ' + p.name.padEnd(29), p.position.padEnd(5), String(a[0]).padStart(8), String(mid(a)).padStart(7), String(a.at(-1)).padStart(7), a.length < count ? `undrafted ${count - a.length} times` : '');
}
console.log(`\nQuarterbacks in round 1: ${Math.min(...qbR1)} to ${Math.max(...qbR1)}, median ${mid(qbR1.sort((a, b) => a - b))}`);
console.log(`Unusual reaches in round 1: ${reach.length}`, reach.slice(0, 8)); console.log(`Unusual falls from the top 32: ${fall.length}`, fall.slice(0, 8));
console.log('\nMost common top five picks:'); for (const [k, v] of [...first].sort((a, b) => a[0][0] - b[0][0] || b[1] - a[1]).filter(([, v]) => v >= count * 0.12)) console.log(`  ${k}: ${Math.round((100 * v) / count)}%`);
