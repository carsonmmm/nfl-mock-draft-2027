// CSV templates for data that has to be entered by hand.
import { parseCsv } from './csv.js';
import { MEASUREMENTS, STATUSES, TYPES } from './measurements.js';
import { nameKey, schoolKey } from '../engine/names.js';

export const OWNERSHIP_HEADER = 'season,round,original,owner,date,source,note';
export const COMP_HEADER = 'season,round,order,owner,kind,note';
export const PROSPECT_HEADER = `name,school,status,statusDate,birthDate,${Object.keys(MEASUREMENTS).join(',')},measuredAt,proComparison,strengths,weaknesses,summary,injuries,source`;

export const RESULTS_HEADER = 'overall,round,team,player,school';

const read = (text, header) => {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('The file has no data rows.');
  const missing = header.split(',').filter((h) => !(h in rows[0]));
  if (missing.length) throw new Error(`Missing columns: ${missing.join(', ')}.`);
  return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.trim()])));
};
const today = () => new Date().toISOString().slice(0, 10);

/** Set the current owner of the listed picks. Unlisted picks are left alone. */
export function applyOwnershipCsv(picksData, text) {
  const out = structuredClone(picksData);
  read(text, OWNERSHIP_HEADER).forEach((r, i) => {
    const p = out.picks.find((x) => x.id === `${r.season}-${r.round}-${r.original}`);
    if (!p) throw new Error(`Row ${i + 2}: there is no ${r.season} round ${r.round} pick for "${r.original}".`);
    if (!r.owner || !r.source) throw new Error(`Row ${i + 2}: owner and source are required.`);
    if (r.owner !== p.owner) p.history.push({ from: p.owner, to: r.owner, date: r.date || null, detail: r.note || 'Entered from CSV', source: r.source });
    p.owner = r.owner;
    p.status = 'confirmed';
    p.note = r.note || null;
  });
  out.lastUpdated = today();
  return out;
}

/** Replace every compensatory pick of the listed seasons. */
export function applyCompCsv(picksData, text, { official }) {
  const rows = read(text, COMP_HEADER);
  const seasons = new Set(rows.map((r) => Number(r.season)));
  const out = structuredClone(picksData);
  out.compensatory = out.compensatory.filter((c) => !seasons.has(c.season)).concat(rows.map((r) => ({
    id: `${r.season}-${r.round}-C${r.order}`, season: Number(r.season), round: Number(r.round), order: Number(r.order),
    owner: r.owner, kind: r.kind || 'compensatory', status: official ? 'official' : 'projected', note: r.note || null,
  })));
  out.lastUpdated = today();
  return out;
}

const keyByLabel = (labels, text) => Object.keys(labels).find((k) => k === text.toLowerCase() || labels[k].toLowerCase().startsWith(text.toLowerCase()));
const inches = (v) => { const m = /^(\d)\D+(\d{1,2}(?:\.\d+)?)\D*$/.exec(v); return m ? m[1] * 12 + Number(m[2]) : Number(v); };
const finder = (prospects) => {
  const index = new Map(prospects.map((p) => [nameKey(p.name) + '|' + schoolKey(p.school), p]));
  return (name, school) => index.get(nameKey(name) + '|' + schoolKey(school));
};

/** Update listed prospects. Blank cells leave the current value alone. */
export function applyProspectCsv(file, text) {
  const out = structuredClone(file), find = finder(out.prospects), day = today();
  read(text, PROSPECT_HEADER).forEach((r, i) => {
    const fail = (m) => { throw new Error(`Row ${i + 2} (${r.name || 'no name'}): ${m}`); };
    const p = find(r.name, r.school) ?? fail(`no prospect named "${r.name}" at "${r.school}".`);
    if (!r.source) fail('a source is required.');
    if (r.status) {
      p.status = keyByLabel(STATUSES, r.status) ?? fail(`unknown status "${r.status}". Use Senior, Declared, Eligible or Returning.`);
      p.statusDate = r.statusDate || day;
      p.statusSource = r.source;
    }
    if (r.birthDate) p.birthDate = r.birthDate;
    const given = Object.keys(MEASUREMENTS).filter((k) => r[k]);
    const type = given.length ? r.measuredAt && keyByLabel(TYPES, r.measuredAt) : null;
    if (given.length && !type) fail('measuredAt must be Combine, Pro day, School listed or Reported.');
    for (const k of given) {
      const value = k === 'height' ? inches(r[k]) : Number(r[k]), { min, max } = MEASUREMENTS[k];
      if (!(value >= min && value <= max)) fail(`${k} "${r[k]}" is not a plausible number.`);
      p.measurements[k] = { value, type, source: r.source };
    }
    if (r.proComparison) p.proComparison = { text: r.proComparison, source: r.source };
    if (r.injuries) p.injuries = { text: r.injuries, source: r.source };
    if (r.strengths || r.weaknesses || r.summary) {
      const list = (v, old) => (v ? v.split('|').map((x) => x.trim()).filter(Boolean) : old ?? []);
      p.report = { summary: r.summary || (p.report?.summary ?? null), strengths: list(r.strengths, p.report?.strengths), weaknesses: list(r.weaknesses, p.report?.weaknesses), source: r.source };
    }
    p.lastUpdated = day;
  });
  out.lastUpdated = day;
  return out;
}

/** Fill in official combine numbers from the nflverse combine file. */
export function applyCombine(file, rows, year) {
  const data = structuredClone(file), find = finder(data.prospects), unmatched = [];
  let matched = 0;
  for (const r of rows.filter((x) => Number(x.season) === year)) {
    const p = find(r.player_name, r.school ?? '');
    if (!p) { unmatched.push(`${r.player_name} (${r.school})`); continue; }
    for (const [k, { combine }] of Object.entries(MEASUREMENTS)) {
      if (combine && r[combine]) p.measurements[k] = { value: k === 'height' ? inches(r[combine]) : Number(r[combine]), type: 'combine', source: 'nflverse-combine' };
    }
    p.lastUpdated = today();
    matched++;
  }
  if (matched) data.lastUpdated = today();
  return { data, matched, unmatched };
}

/** The real draft, once it has happened. */
export function applyResultsCsv(text, day = today()) {
  return { schemaVersion: 1, lastUpdated: day, picks: read(text, RESULTS_HEADER).map((r) => ({ overall: Number(r.overall), round: Number(r.round), team: r.team, player: r.player, school: r.school || null })) };
}
