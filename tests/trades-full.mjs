import assert from 'node:assert/strict';
import { baseTeams, board, ctx, slots, start } from './trades-setup.mjs';
import { advance, settledQB } from '../src/engine/ai.js';
import { assetValue } from '../src/engine/trades.js';

/** 100 automated drafts with AI trades. */
export function tradeDrafts(label, seeds, chart, trades) {
  let slid = 0;
  const bad = [], counts = [], ids = slots.map((s) => s.id).sort().join();
  for (let seed = seeds[0]; seed <= seeds[1]; seed++) {
    const d = advance(start({ teams: [], seed, chart, trades }), ctx);
    counts.push(d.trades.length);
    assert.equal(d.picks.length, d.slots.length); assert.equal(new Set(d.picks.map((p) => p.prospect)).size, d.picks.length);
    assert.equal(d.slots.map((s) => s.id).sort().join(), ids, 'a pick was lost or repeated');
    assert.equal(new Set(d.later.map((s) => s.id)).size, d.later.length);
    const at = new Map(d.picks.map((x, i) => [x.prospect, i + 1]));
    for (const p of board.slice(0, 5)) { const n = at.get(p.id) ?? 999; slid += n > 20; if (n > 40) bad.push(`${p.name} fell to ${n}`); }
    d.picks.forEach((x, i) => { const p = board.find((y) => y.id === x.prospect); if (i < 20 && p.rank > 60) bad.push(`${p.name} at ${i + 1}`); if (p.position === 'QB' && d.slots[i].round <= 3 && settledQB(baseTeams.get(d.slots[i].owner))) bad.push(`${d.slots[i].owner} QB`); });
    for (const t of d.trades) for (const [who, out, inn] of [[t.a, t.gives, t.gets], [t.b, t.gets, t.gives]]) {
      const v = (l) => l.reduce((s, a) => s + assetValue(a, d, ctx), 0);
      if (v(inn) < v(out) * 0.75) bad.push(`${who} got ${Math.round(v(inn))} for ${Math.round(v(out))}, seed ${seed}`);
    }
  }
  counts.sort((a, b) => a - b);
  assert.deepEqual(bad.slice(0, 8), []);
  assert.ok(slid <= 8, `a top-five prospect fell past pick 20 ${slid} times`);
  const mid = counts[50]; console.log(`${label}: ${counts[0]} to ${counts.at(-1)} trades, median ${mid}`);
  assert.ok(trades === 'normal' ? mid >= 26 && mid <= 42 : mid >= 35 && mid <= 65, `median ${mid} trades`);
}
