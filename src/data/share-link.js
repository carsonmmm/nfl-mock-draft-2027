// A finished draft packed into a web link. The order, picks and trades are all in the link, so it keeps working when
// the data changes. Players are stored as short codes made from their ids. Changing anything here breaks old links:
// raise VERSION and keep reading the old ones. Version 2 (Dec 30, 2026) stores who owned each pick before the draft's
// trades, not after, and uses fewer bits for picks and counts.
const VERSION = 2;
const TEAMS = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC', 'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS'];
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const CHARTS = ['modern', 'traditional'];
const EPOCH = Date.UTC(2026, 0, 1), PROSPECT = 24, PLAYER = 30; // bits per player code
const SLOT = 0, PERSON = 1, LATER = 2;
const BROKEN = 'This link is incomplete or damaged. Ask for it again, or check that all of it was copied.';

function code(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
export const playerCode = (id, bits) => code(id) >>> (32 - bits);
/** Letters and digits only, so apps that drop a final dash still copy the whole link. */
const checksum = (s) => (code(s) % 36 ** 5).toString(36).padStart(5, '0');

function writer() {
  const bits = [];
  return {
    put(n, size) { if (!(n >= 0 && n < 2 ** size)) throw new Error('This draft cannot be made into a link.'); for (let i = size - 1; i >= 0; i--) bits.push(Math.floor(n / 2 ** i) % 2); },
    text() { let s = ''; for (let i = 0; i < bits.length; i += 6) s += CHARS[parseInt(bits.slice(i, i + 6).join('').padEnd(6, '0'), 2)]; return s; },
  };
}
function reader(text) {
  let at = 0;
  return (size) => {
    if (at + size > text.length * 6) throw new Error(BROKEN);
    let n = 0;
    for (let i = 0; i < size; i++, at++) n = n * 2 + ((CHARS.indexOf(text[Math.floor(at / 6)]) >> (5 - (at % 6))) & 1);
    return n;
  };
}
/** Bits for a pick's place in the draft. A fantasy draft can have more than 512 picks. */
const spotBits = (version, fantasy) => (version > 1 && !fantasy ? 9 : 11);
/** Owners after the trades, or before them when `back` is set. */
function moveOwners(owners, trades, back) {
  for (const t of back ? [...trades].reverse() : trades) for (const [side, from, to] of [[t.gives, t.a, t.b], [t.gets, t.b, t.a]]) for (const x of side) if (x.type === 'pick' && owners.has(x.id)) owners.set(x.id, back ? from : to);
  return owners;
}
const byCode = (ids, bits) => { const m = new Map(); for (const id of ids) { const c = playerCode(id, bits); m.set(c, m.has(c) ? null : id); } return m; };

export function draftLink(d, ctx, day, page) {
  if (d.picks.length !== d.slots.length) throw new Error('Only a finished draft can be shared.');
  const fantasy = d.mode === 'fantasy', w = writer(), team = (t) => w.put(TEAMS.indexOf(t), 5), slotAt = new Map(d.slots.map((s, i) => [s.id, i])), spot = spotBits(VERSION, fantasy);
  const before = moveOwners(new Map(d.slots.map((s) => [s.id, s.owner])), d.trades, true);
  const pickBits = fantasy ? PLAYER : PROSPECT, picks = byCode(ctx.board.map((p) => p.id), pickBits), people = byCode(ctx.playerById.keys(), PLAYER);
  const person = (id, map, bits) => { const c = playerCode(id, bits); if (map.get(c) !== id) throw new Error('This draft cannot be made into a link.'); w.put(c, bits); };
  w.put(VERSION, 6);
  w.put(fantasy ? 1 : 0, 1); w.put(d.config.cap ? 1 : 0, 1); w.put(d.config.prospects ? 1 : 0, 1);
  w.put(Math.max(0, CHARTS.indexOf(d.config.chart)), 2); w.put(d.config.rounds, 6);
  w.put(Math.round((Date.parse(day) - EPOCH) / 864e5), 14);
  for (const t of TEAMS) w.put(d.config.teams.includes(t) ? 1 : 0, 1);
  if (fantasy) d.slots.slice(0, 32).forEach((s) => team(s.original)); // snake order, and trades move the owners
  else {
    for (let r = 1; r <= d.config.rounds; r++) w.put(d.slots.filter((s) => s.round === r).length, 7);
    for (const s of d.slots) { const owner = before.get(s.id); team(s.original); w.put(owner === s.original ? 0 : 1, 1); if (owner !== s.original) team(owner); }
  }
  for (const p of d.picks) person(p.prospect, picks, pickBits);
  w.put(d.trades.length, 10);
  for (const t of d.trades) {
    w.put(t.at, spot); team(t.a); team(t.b); w.put(t.target && d.picks[t.at]?.prospect === t.target ? 1 : 0, 1);
    for (const side of [t.gives, t.gets]) {
      if (side.length < 7) w.put(side.length, 3); else { w.put(7, 3); w.put(side.length, 6); }
      for (const a of side) {
        if (a.type === 'player') { w.put(1, 1); w.put(0, 1); person(a.id, people, PLAYER); continue; }
        if (slotAt.has(a.id)) { w.put(0, 1); w.put(slotAt.get(a.id), spot); continue; }
        const s = d.later.find((x) => x.id === a.id);
        w.put(3, 2); w.put(s.round, 3); w.put(s.overall ?? 0, 9); w.put(s.season ? s.season - 2026 : 0, 4); team(s.original); team(s.owner);
      }
    }
  }
  const body = w.text();
  return `${page}#d=${body}${checksum(body)}`;
}

/** The draft part of a web address, or null when there is none. */
export const sharedCode = (url) => /#d=([\w-]*)/.exec(url)?.[1] ?? null;

/** { draft, made }. `ctxFor(draft)` gives the players to look the codes up in. Throws an Error with a message to show. */
export function readLink(text, ctxFor) {
  const body = text.slice(0, -5);
  if (!body || checksum(body) !== text.slice(-5)) throw new Error(BROKEN);
  const get = reader(body), flag = () => get(1) === 1, team = () => TEAMS[get(5)];
  const version = get(6);
  if (version < 1 || version > VERSION) throw new Error('This link was made with a newer version. Reload the page and try again.');
  const fantasy = flag(), cap = flag(), prospects = flag(), chart = CHARTS[get(2)] ?? CHARTS[0], rounds = get(6), made = new Date(EPOCH + get(14) * 864e5).toISOString().slice(0, 10);
  const config = { teams: TEAMS.filter(flag), rounds, trades: 'normal', ...(fantasy ? { cap, prospects } : { chart }) }, slots = [], later = new Map(), id = (n) => (fantasy ? 'f' : 'p') + n;
  if (!config.teams.length) throw new Error(BROKEN);
  if (fantasy) {
    const order = Array.from({ length: 32 }, team);
    for (let r = 1; r <= rounds; r++) (r % 2 ? order : [...order].reverse()).forEach((t, i) => slots.push({ id: id(slots.length + 1), round: r, overall: slots.length + 1, pickInRound: i + 1, original: t, owner: t }));
  } else {
    const sizes = Array.from({ length: rounds }, () => get(7));
    sizes.forEach((n, r) => { for (let i = 1; i <= n; i++) { const original = team(); slots.push({ id: id(slots.length + 1), round: r + 1, overall: slots.length + 1, pickInRound: i, original, owner: flag() ? team() : original, label: null }); } });
  }
  const draft = { version: 2, ...(fantasy && { mode: 'fantasy' }), seed: 0, config, picks: [], trades: [], slots, later: [] }, ctx = ctxFor(draft);
  const bits = fantasy ? PLAYER : PROSPECT, picks = byCode(ctx.board.map((p) => p.id), bits), people = byCode(ctx.playerById.keys(), PLAYER);
  let lost = 0;
  const person = (map, size) => { const x = map.get(get(size)); if (!x) lost++; return x; };
  for (const s of slots) draft.picks.push({ slot: s.id, prospect: person(picks, bits) });
  const spot = spotBits(version, fantasy), kind = () => (version === 1 ? get(2) : !flag() ? SLOT : flag() ? LATER : PERSON), count = () => { const n = get(version === 1 ? 5 : 3); return version > 1 && n === 7 ? get(6) : n; };
  const asset = () => {
    const type = kind();
    if (type === PERSON) return { type: 'player', id: person(people, PLAYER) };
    if (type === SLOT) return { type: 'pick', id: slots[get(spot)]?.id };
    const round = get(3), overall = get(9) || null, year = get(4), original = team(), owner = team(), key = `l${year}-${round}-${overall ?? ''}-${original}`;
    later.set(key, { id: key, ...(year && { season: 2026 + year }), round, overall, original, owner });
    return { type: 'pick', id: key };
  };
  for (let n = get(10); n > 0; n--) {
    const at = get(spot), a = team(), b = team(), aimed = flag();
    const [gives, gets] = [0, 1].map(() => Array.from({ length: count() }, asset));
    draft.trades.push({ at, a, b, gives, gets, target: aimed ? draft.picks[at]?.prospect ?? null : null });
  }
  if (lost) throw new Error(`This draft includes ${lost} ${lost === 1 ? 'player' : 'players'} no longer in the data, so it cannot be shown.`);
  draft.later = [...later.values()];
  if (fantasy || version > 1) {
    const owners = moveOwners(new Map(slots.map((s) => [s.id, s.owner])), draft.trades);
    for (const s of slots) s.owner = owners.get(s.id);
  }
  return { draft, made };
}

/** The board, with prospects no current board ranks placed just past the end, so older drafts can still be shown. */
export function withUnranked(board, prospects) {
  const known = new Set(board.map((p) => p.id)), rank = board.filter((p) => p.rank).length + 1, last = { rank, positionRank: null, round: 'UDFA' };
  return [...board.map((p) => (p.rank ? p : { ...p, ...last })), ...prospects.filter((p) => !known.has(p.id)).map((p) => ({ ...p, ...last, score: rank, high: null, low: null, boardCount: 0 }))];
}
