// Loose keys for matching the same person or school across sources.
const plain = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const nameKey = (s) => plain(s).replace(/[.'’`]/g, '').replace(/[^a-z ]/g, ' ').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/\s+/g, '');
const SAME = { pittsburgh: 'pitt', usc: 'southerncalifornia', mississippi: 'olemiss', brighamyoung: 'byu', centralflorida: 'ucf', connecticut: 'uconn', massachusetts: 'umass', louisianastate: 'lsu', texaschristian: 'tcu', southernmethodist: 'smu', miami: 'miamifl', northcarolinastate: 'ncstate', southflorida: 'usf' };
export const schoolKey = (s) => {
  const k = plain(s).replace(/\bst\./g, 'state').replace(/[^a-z]/g, '');
  return SAME[k] ?? k;
};
const words = (s) => plain(s).replace(/[.'’`]/g, '');
const known = new Map(); // cleaning up text is the slow part, and the same names are searched on every key press
const cleaned = (fields) => { const s = fields.join(' '); let x = known.get(s); if (!x) { if (known.size > 20000) known.clear(); const hay = words(s), parts = hay.split(/[^a-z0-9&]+/).filter(Boolean); known.set(s, x = { hay, parts, joined: parts.join('') }); } return x; };
/** Every word of the query must appear in the name or school. */
export const textMatch = (query, ...fields) => {
  const { hay } = cleaned(fields);
  return words(query).split(/\s+/).every((w) => hay.includes(w));
};

/** Letters to change, add, drop or swap to turn `q` into the start of `word`. Stops counting past `max`. */
function typos(q, word, max) {
  let before = null, row = Array.from({ length: word.length + 1 }, (_, j) => j);
  for (let i = 1; i <= q.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (q[i - 1] === word[j - 1] ? 0 : 1));
      if (before && q[i - 1] === word[j - 2] && q[i - 2] === word[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    if (Math.min(...next) > max) return Infinity;
    before = row; row = next;
  }
  const least = Math.min(...row);
  return least > max ? Infinity : least;
}
const allowed = (w) => (w.length < 4 ? 0 : w.length < 7 ? 1 : 2);

/**
 * Searches names and schools. Returns { list, close }. `close` is true when nothing matched exactly and the list
 * holds the names with the fewest typos instead. Filter by position or availability afterward, so that an exact
 * match that is filtered out does not turn into guesses.
 */
export function search(list, query, fields = (p) => [p.name, p.school]) {
  const need = words(query.trim()).split(/\s+/), exact = list.filter((p) => { const { hay } = cleaned(fields(p)); return need.every((w) => hay.includes(w)); });
  if (exact.length) return { list: exact, close: false };
  const asked = words(query).split(/[^a-z0-9&]+/).filter(Boolean), joined = asked.join('');
  let best = Infinity, found = [];
  for (const p of list) {
    const { parts, joined: whole } = cleaned(fields(p));
    let total = 0;
    if (joined.length < 4 || !whole.includes(joined)) for (const w of asked) {
      total += parts.reduce((least, h) => (least && Math.min(least, h.includes(w) ? 0 : typos(w, h, allowed(w)))), Infinity);
      if (total > best) break;
    }
    if (total === Infinity || total > best) continue;
    if (total < best) { best = total; found = []; }
    found.push(p);
  }
  return { list: found, close: found.length > 0 };
}
