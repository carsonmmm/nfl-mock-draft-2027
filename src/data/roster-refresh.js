// Daily refresh of contracts and depth charts from nflverse files.
const round = (v) => (v == null ? null : Math.round(v * 100) / 100);
const whole = (v) => (/^\d+$/.test(v ?? '') ? Number(v) : null);

/** Map of player id to contract, from Over The Cap rows. Only the newest active deal counts. */
export function contractsFrom(rows, season) {
  const best = new Map(), out = new Map();
  for (const r of rows) if (r.is_active && r.gsis_id && (r.year_signed ?? 0) > (best.get(r.gsis_id)?.year_signed ?? -1)) best.set(r.gsis_id, r);
  for (const [id, r] of best) {
    const all = (r.season_history ?? []).filter((h) => /^\d+$/.test(h.year ?? '') && Number(h.year) >= season).map((h) => ({ ...h, year: Number(h.year) }));
    const last = all.reduce((a, h) => (!a || h.year > a.year ? h : a), null), years = all.filter((h) => h.team === last.team), paid = years.filter((h) => h.cash_paid > 0).map((h) => h.year);
    if (!paid.length) continue;
    const through = Math.max(...paid), later = years.filter((h) => h.year > season), next = later.find((h) => h.year === season + 1);
    const real = through > season && next?.cap_number != null, option = later.some((h) => h.option_bonus); // option bonuses make dead money unknowable
    const now = all.findLast((h) => h.year === season && h.cap_number);
    out.set(id, {
      signed: r.year_signed, through, apy: round(r.apy), guaranteed: round(r.guaranteed), cap2027: real ? round(next.cap_number) : null,
      dead2027: real && !option ? round(later.reduce((t, h) => t + (h.prorated_bonus ?? 0), 0)) : null,
      newTeamCap2027: real && !option ? round(next.cap_number - (next.prorated_bonus ?? 0)) : null, cap2026: now ? round(now.cap_number) : null,
    });
  }
  return out;
}

export function refreshContracts(players, contracts) {
  let changed = 0;
  const next = players.map((p) => {
    const found = contracts.get(p.id), contract = found && { ...found, cap2026: found.cap2026 ?? p.contract?.cap2026 ?? null };
    if (!contract || JSON.stringify(contract) === JSON.stringify(p.contract)) return p;
    changed++;
    return { ...p, contract };
  });
  return { players: next, changed };
}

const MAP = { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', LT: 'OT', RT: 'OT', LG: 'OG', RG: 'OG', C: 'C', LCB: 'CB', RCB: 'CB', NB: 'CB', SS: 'S', FS: 'S', PK: 'K', P: 'P', LS: 'LS', NT: 'DT' };
const FRONT34 = { LDE: 'DT', RDE: 'DT', WLB: 'EDGE', SLB: 'EDGE', LILB: 'LB', RILB: 'LB' };
const FRONT43 = { LDE: 'EDGE', RDE: 'EDGE', LDT: 'DT', RDT: 'DT', WLB: 'LB', MLB: 'LB', SLB: 'LB' };
const SIZE = { QB: 3, RB: 4, WR: 6, TE: 4, OT: 4, OG: 4, C: 2, EDGE: 6, DT: 6, LB: 6, CB: 6, S: 4, K: 1, P: 1, LS: 1 };

/** The team with a new depth chart. */
export function refreshDepth(team, rows, roster, contracts) {
  const known = new Map(roster.map((r) => [r.gsis_id, r])), depth = Object.fromEntries(Object.keys(SIZE).map((k) => [k, []])), seen = new Set();
  const mine = rows.filter((r) => (r.team === 'LA' ? 'LAR' : r.team) === team.id).sort((a, b) => a.pos_rank - b.pos_rank || a.pos_slot - b.pos_slot);
  for (const r of mine) {
    const pos = { ...MAP, ...(r.pos_grp.includes('3-4') ? FRONT34 : FRONT43) }[r.pos_abb];
    if (!pos || depth[pos].length >= SIZE[pos] || seen.has(pos + r.player_name)) continue;
    seen.add(pos + r.player_name);
    const q = known.get(r.gsis_id);
    depth[pos].push({ id: r.gsis_id, name: r.player_name, birthDate: q?.birth_date || null, exp: whole(q?.years_exp), through: contracts.get(r.gsis_id)?.through ?? null, pick: whole(q?.draft_number), out: q?.status === 'RES' });
  }
  return { ...team, depth };
}

const ENOUGH = 40; // a full chart has about 56 names
/** Every team with a new depth chart. A nearly empty chart is a gap in the source, so that team keeps its old one. */
export function refreshDepths(teams, rows, roster, contracts) {
  const kept = [];
  const next = teams.map((t) => {
    const n = refreshDepth(t, rows, roster, contracts);
    if (Object.values(n.depth).flat().length >= ENOUGH) return n;
    kept.push(t.id);
    return t;
  });
  return { teams: next, kept };
}

/** The file holds a year of daily charts, newest first. Reads the first day and stops. */
export async function latestSnapshot(chunks) {
  const decode = new TextDecoder();
  let text = '', day = null, from = 0;
  for await (const c of chunks) {
    text += decode.decode(c, { stream: true });
    for (let end; (end = text.indexOf('\n', from)) >= 0; from = end + 1) {
      if (!from) continue; // header
      const d = text.slice(from, text.indexOf(',', from));
      day ??= d;
      if (d !== day) return text.slice(0, from);
    }
  }
  return text;
}

const plain = (v) => JSON.stringify(v, (k, x) => (k === 'lastUpdated' || k === 'dataAsOf' ? undefined : x));
export const sameData = (a, b) => plain(a) === plain(b);
