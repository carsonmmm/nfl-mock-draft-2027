// Loose keys for matching the same person or school across sources.
const plain = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const nameKey = (s) => plain(s).replace(/[.'’`]/g, '').replace(/[^a-z ]/g, ' ').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/\s+/g, '');
const SAME = { pittsburgh: 'pitt', usc: 'southerncalifornia', mississippi: 'olemiss', brighamyoung: 'byu', centralflorida: 'ucf', connecticut: 'uconn', massachusetts: 'umass', louisianastate: 'lsu', texaschristian: 'tcu', southernmethodist: 'smu', miami: 'miamifl', northcarolinastate: 'ncstate', southflorida: 'usf' };
export const schoolKey = (s) => {
  const k = plain(s).replace(/\bst\./g, 'state').replace(/[^a-z]/g, '');
  return SAME[k] ?? k;
};
const words = (s) => plain(s).replace(/[.'’`]/g, '');
/** Every word of the query must appear in the name or school. */
export const textMatch = (query, ...fields) => {
  const hay = words(fields.join(' '));
  return words(query).split(/\s+/).every((w) => hay.includes(w));
};
