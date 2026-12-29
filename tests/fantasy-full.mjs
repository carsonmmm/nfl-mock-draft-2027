import assert from 'node:assert/strict';
import { context, ctx as plain, ids, start } from './fantasy-setup.mjs';
import { complete, rosters, rules } from '../src/engine/fantasy.js';

/** Every tenth draft adds the 2027 prospects, and every fifth uses the salary cap. */
export function fullDrafts(from, to) {
  const { need, max } = rules(53), withProspects = context(true);
  const trades = [];
  for (let seed = from; seed <= to; seed++) {
    const prospects = seed % 10 === 0, ctx = prospects ? withProspects : plain;
    const d = complete(start({ seed, prospects, cap: seed % 5 === 1, trades: ['few', 'normal', 'many'][seed % 3] }), ctx);
    assert.equal(d.picks.length, 1696); assert.equal(new Set(d.picks.map((p) => p.prospect)).size, 1696, 'a player was drafted twice'); assert.equal(new Set(d.slots.map((s) => s.id)).size, 1696);
    const r = rosters(d, ctx);
    for (const t of ids) {
      assert.equal(r.get(t).players.length, 53, t);
      for (const pos in need) assert.ok(r.get(t).by[pos] >= need[pos] && r.get(t).by[pos] <= max[pos], `seed ${seed} ${t} has ${r.get(t).by[pos]} ${pos}`);
    }
    // Trades can leave a team with its last picks a little earlier than round 53.
    d.picks.forEach((x, i) => { if (['K', 'P', 'LS'].includes(ctx.playerById.get(x.prospect).position)) assert.ok(d.slots[i].round >= 46 || d.slots.slice(i + 1).filter((s) => s.owner === d.slots[i].owner).length < 6, `specialist in round ${d.slots[i].round}`); });
    trades.push(d.trades.length);
  }
  console.log(`trades per draft: ${Math.min(...trades)} to ${Math.max(...trades)}`);
}
