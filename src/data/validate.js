// Shared by `npm run validate-data` and the Settings import screen.
import { currentBoards, POSITIONS } from '../engine/board.js';
import { MEASUREMENTS, STATUSES, TYPES } from './measurements.js';

const CLASSES = ['SR', 'RSR', 'JR', 'RJR', 'RSO'];
const TENDENCIES = ['tradeDown', 'tradeUp', 'qbReach', 'traits', 'premium', 'bpa', 'dealing'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HEX = /^#[0-9A-F]{6}$/i;
const isDate = (v) => DATE.test(v) && !Number.isNaN(Date.parse(v));
const isInt = Number.isInteger;

const checks = {
  teams(d, err) {
    if (d.teams.length !== 32) err(`expected 32 teams, found ${d.teams.length}`);
    const ids = new Set(), divisions = {};
    for (const t of d.teams) {
      if (ids.has(t.id)) err(`team ${t.id} appears twice`);
      ids.add(t.id);
      divisions[t.division] = (divisions[t.division] ?? 0) + 1;
      for (const k of ['id', 'name', 'location', 'nickname', 'conference', 'division']) if (!t[k]) err(`team ${t.id}: ${k} is missing`);
      for (const k of ['primary', 'secondary']) if (!HEX.test(t.colors?.[k] ?? '')) err(`team ${t.id}: ${k} color is not a hex value`);
      if (!POSITIONS.every((p) => t.needs?.[p] >= 0 && t.needs[p] <= 10)) err(`team ${t.id}: needs must give every position a value from 0 to 10`);
      if (!TENDENCIES.every((k) => isInt(t.tendencies?.[k]) && t.tendencies[k] >= 0 && t.tendencies[k] <= 10) || !t.tendencies.note) err(`team ${t.id}: GM tendencies must be whole numbers from 0 to 10 with a note`);
      if (!t.gm?.name) err(`team ${t.id}: general manager is missing`);
      if (!POSITIONS.every((p) => Array.isArray(t.depth?.[p]) && t.depth[p].every((x) => x.name))) err(`team ${t.id}: depth chart is missing a position or a name`);
    }
    for (const [name, n] of Object.entries(divisions)) if (n !== 4) err(`${name} has ${n} teams`);
  },
  schedule(d, err, warn, known) {
    if (!isInt(d.season)) err('season is missing');
    const ids = new Set(), count = {};
    for (const g of d.games) {
      if (ids.has(g.id)) err(`game ${g.id} appears twice`);
      ids.add(g.id);
      for (const t of [g.away, g.home]) {
        if (!known.has(t)) err(`game ${g.id}: unknown team "${t}"`);
        if (g.type === 'REG') count[t] = (count[t] ?? 0) + 1;
      }
      if (g.away === g.home) err(`game ${g.id}: a team cannot play itself`);
      if (!['REG', 'WC', 'DIV', 'CON', 'SB'].includes(g.type)) err(`game ${g.id}: unknown type "${g.type}"`);
      if (!isInt(g.week)) err(`game ${g.id}: week is missing`);
      if (!isDate(g.date)) err(`game ${g.id}: date is not YYYY-MM-DD`);
      if ((g.homeScore == null) !== (g.awayScore == null)) err(`game ${g.id}: only one score is entered`);
      for (const s of [g.homeScore, g.awayScore]) if (s != null && (!isInt(s) || s < 0)) err(`game ${g.id}: score must be a whole number`);
      if (g.type !== 'REG' && g.homeScore != null && g.homeScore === g.awayScore) err(`game ${g.id}: a playoff game cannot end tied`);
    }
    for (const t of known) if (count[t] !== 17) err(`${t} has ${count[t] ?? 0} regular season games, expected 17`);
  },
  picks(d, err, warn, known) {
    const ids = new Set();
    for (const p of [...d.picks, ...d.compensatory]) {
      if (ids.has(p.id)) err(`pick ${p.id} appears twice`);
      ids.add(p.id);
      if (!known.has(p.owner)) err(`pick ${p.id}: unknown owner "${p.owner}"`);
      if (!isInt(p.round) || p.round < 1 || p.round > 7) err(`pick ${p.id}: round must be 1 to 7`);
    }
    for (const season of new Set(d.picks.map((p) => p.season))) {
      const n = d.picks.filter((p) => p.season === season).length;
      if (n !== 224) err(`${season} has ${n} regular picks, expected 224`);
    }
    for (const p of d.picks) {
      if (p.id !== `${p.season}-${p.round}-${p.original}`) err(`pick ${p.id}: id does not match season, round and original team`);
      if (!known.has(p.original)) err(`pick ${p.id}: unknown original team "${p.original}"`);
      let at = p.original;
      for (const h of p.history) {
        if (h.from !== at) err(`pick ${p.id}: history jumps from ${at} to ${h.from}`);
        if (!known.has(h.to)) err(`pick ${p.id}: unknown team "${h.to}" in history`);
        if (h.date != null && !isDate(h.date)) err(`pick ${p.id}: history date is not YYYY-MM-DD`);
        if (!h.source) err(`pick ${p.id}: a history step has no source`);
        at = h.to;
      }
      if (at !== p.owner) err(`pick ${p.id}: history ends at ${at} but the owner is ${p.owner}`);
      if (p.status === 'review') warn(`pick ${p.id} needs review: ${p.note}`);
    }
    for (const c of d.compensatory) {
      if (c.round < 3) err(`pick ${c.id}: compensatory picks start in round 3`);
      if (!isInt(c.order) || c.order < 1) err(`pick ${c.id}: order must be a whole number from 1`);
      if (!['compensatory', 'special'].includes(c.kind)) err(`pick ${c.id}: kind must be compensatory or special`);
      if (!['projected', 'official'].includes(c.status)) err(`pick ${c.id}: status must be projected or official`);
    }
    for (const c of d.conditions) {
      if (c.type !== 'earlier-of') err(`condition ${c.id}: unknown type "${c.type}"`);
      for (const t of [...(c.originals ?? []), c.earlierTo, c.laterTo]) if (!known.has(t)) err(`condition ${c.id}: unknown team "${t}"`);
    }
    for (const id of d.forfeited) if (!ids.has(id)) err(`forfeited pick ${id} does not exist`);
  },
  prospects(d, err, warn) {
    if (!d.prospects.length) return warn('no prospects');
    const size = new Map(d.boards.map((b) => [b.id, b.size])), known = new Set(d.sources.map((s) => s.id));
    const ok = (s) => known.has(s) || /^https?:/.test(s);
    const now = currentBoards(d);
    for (const b of d.boards) if (!now.includes(b)) warn(`board ${b.name} is more than a month old or has no date, so it is not counted`);
    const ids = new Set(), used = new Set();
    for (const p of d.prospects) {
      const bad = (m) => err(`${p.name ?? p.id}: ${m}`);
      if (ids.has(p.id)) bad(`id ${p.id} appears twice`);
      ids.add(p.id);
      for (const k of ['id', 'name', 'school']) if (!p[k]) bad(`${k} is missing`);
      if (!POSITIONS.includes(p.position)) bad(`unknown position "${p.position}"`);
      if (p.class != null && !CLASSES.includes(p.class)) bad(`class "${p.class}" is not three years out of high school`);
      if (!STATUSES[p.status]) bad(`unknown status "${p.status}"`);
      for (const k of ['statusDate', 'birthDate']) if (p[k] != null && !isDate(p[k])) bad(`${k} is not YYYY-MM-DD`);
      if (!isDate(p.lastUpdated)) bad('lastUpdated is missing');
      if (!p.sources.length || !p.sources.every(ok)) bad('needs at least one listed source');
      if (!Object.keys(p.ranks).length) bad('is on no board');
      for (const [b, r] of Object.entries(p.ranks)) {
        if (!size.has(b)) bad(`unknown board "${b}"`);
        else if (!isInt(r) || r < 1 || r > size.get(b)) bad(`rank ${r} is outside board ${b}`);
        else if (used.has(b + r)) err(`board ${b} has two players at rank ${r}`);
        used.add(b + r);
      }
      for (const [k, m] of Object.entries(p.measurements)) {
        const spec = MEASUREMENTS[k];
        if (!spec) bad(`unknown measurement "${k}"`);
        else if (!(m.value >= spec.min && m.value <= spec.max)) bad(`${k} ${m.value} is not plausible`);
        else if (!TYPES[m.type] || !m.source) bad(`${k} needs a type and a source`);
      }
      if (p.report && !p.report.source) bad('scouting report has no source');
      if (p.review) warn(`${p.name}: ${p.review}`);
    }
  },
  players(d, err, warn, known) {
    if (!d.players.length) return warn('no players, so only picks can be traded');
    if (!isDate(d.lastUpdated)) err('lastUpdated is not YYYY-MM-DD');
    const ids = new Set(), money = (v) => v == null || (typeof v === 'number' && Number.isFinite(v));
    for (const p of d.players) {
      if (!p.id || !p.name) { err(`a player has no id or name (${p.name ?? p.id})`); continue; }
      if (ids.has(p.id)) err(`${p.name}: id ${p.id} appears twice`);
      ids.add(p.id);
      if (!known.has(p.team)) err(`${p.name}: unknown team "${p.team}"`);
      if (!POSITIONS.includes(p.position)) err(`${p.name}: unknown position "${p.position}"`);
      if (p.birthDate != null && !isDate(p.birthDate)) err(`${p.name}: birthDate is not YYYY-MM-DD`);
      if (p.snaps != null && !(p.snaps >= 0 && p.snaps <= 1)) err(`${p.name}: snaps must be from 0 to 1`);
      if (p.rating != null && !(p.rating >= 0 && p.rating <= 99)) err(`${p.name}: rating must be from 0 to 99`);
      const c = p.contract;
      if (c && (!isInt(c.through) || typeof c.apy !== 'number' || !['guaranteed', 'cap2026', 'cap2027', 'dead2027', 'newTeamCap2027'].every((k) => money(c[k])))) err(`${p.name}: contract has a value that is not a number`);
      if (!Array.isArray(p.stats) || !p.stats.every((s) => isInt(s?.y) && Object.entries(s).every(([k, v]) => k === 'team' || money(v)))) err(`${p.name}: stats must be a list of seasons with numbers`);
      if (!Array.isArray(p.honors) || !p.honors.every((h) => isInt(h?.y) && ['AP1', 'AP2', 'PB'].includes(h.h))) err(`${p.name}: honors must be a list of AP1, AP2 or PB with a year`);
      if (!money(p.height) || !money(p.weight)) err(`${p.name}: height and weight must be numbers`);
      if (p.injury != null && !p.injury.status) err(`${p.name}: injury needs a status`);
    }
  },
  meta(d, err) {
    if (!isDate(d.dataAsOf)) err('dataAsOf is not YYYY-MM-DD');
    if (!d.files || typeof d.files !== 'object') err('files is missing');
  },
};
const LISTS = { teams: ['teams'], schedule: ['games'], picks: ['picks', 'conditions', 'forfeited', 'compensatory'], prospects: ['prospects', 'boards', 'sources'], players: ['players'], meta: [] };
export const FILES = Object.keys(checks);

export function validateFile(name, data, { teams = [] } = {}) {
  const errors = [], warnings = [];
  const err = (m) => errors.push(`${name}.json: ${m}`);
  const warn = (m) => warnings.push(`${name}.json: ${m}`);
  if (!checks[name]) return { errors: [`${name}: unknown data file`], warnings };
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { errors: [`${name}.json: not a data file`], warnings };
  if (data.schemaVersion !== 1) err(`unsupported schemaVersion ${data.schemaVersion}`);
  const missing = LISTS[name].filter((k) => !Array.isArray(data[k]));
  if (missing.length) { err(`missing list: ${missing.join(', ')}`); return { errors, warnings }; }
  try {
    checks[name](data, err, warn, new Set(teams.map((t) => t.id)));
  } catch (e) {
    err(`an entry is malformed (${e.message})`);
  }
  return { errors, warnings };
}

export function validateAll(files) {
  const teams = files.teams?.teams ?? [];
  const results = FILES.map((n) => validateFile(n, files[n], { teams }));
  return { errors: results.flatMap((r) => r.errors), warnings: results.flatMap((r) => r.warnings) };
}

/** Problems in an imported set of real draft results. */
export function validateResults(d, teams) {
  const known = new Set(teams.map((t) => t.id)), seen = new Set(), errors = [];
  d.picks.forEach((p, i) => {
    const at = `Row ${i + 2}`;
    if (!isInt(p.overall) || p.overall < 1 || seen.has(p.overall)) errors.push(`${at}: overall must be a pick number used once`);
    seen.add(p.overall);
    if (!isInt(p.round) || p.round < 1 || p.round > 7) errors.push(`${at}: round must be 1 to 7`);
    if (!known.has(p.team)) errors.push(`${at}: unknown team "${p.team}"`);
    if (!p.player) errors.push(`${at}: player is missing`);
  });
  return errors;
}
