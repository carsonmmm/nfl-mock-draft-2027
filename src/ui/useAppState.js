import { useEffect, useMemo, useState } from 'preact/hooks';
import teams from '../../data/teams.json';
import schedule from '../../data/schedule.json';
import picks from '../../data/picks.json';
import prospects from '../../data/prospects.json';
import players from '../../data/players.json';
import tradeCharts from '../../data/trade-charts.json';
import rankHistory from '../../data/rank-history.json';
import meta from '../../data/meta.json';
import { createStore } from '../data/storage.js';
import { validateFile } from '../data/validate.js';
import { computeDraftOrder } from '../engine/draft-order.js';
import { resolveSlots } from '../engine/ownership.js';
import { buildBoard } from '../engine/board.js';
import { applyRatings } from '../engine/ratings.js';
import { buildPool } from '../engine/fantasy.js';
import { createHistory } from '../data/history.js';
import { applyPicks } from '../engine/scenario.js';

const BUILT_IN = { teams, schedule, picks, prospects, players, meta };
export const store = createStore();
const history = createHistory(store);

function loadImported() {
  const saved = store.get('imported', {});
  const teamList = (saved.teams ?? BUILT_IN.teams).teams;
  // A file saved by an older version may no longer be valid. Use the built-in one instead of failing to start.
  return Object.fromEntries(Object.entries(saved).filter(([n, d]) => !validateFile(n, d, { teams: teamList }).errors.length));
}

const useSaved = (key, initial) => {
  const [value, setValue] = useState(() => (typeof initial === 'function' ? initial() : store.get(key, initial)));
  const save = (next) => setValue((old) => {
    const v = typeof next === 'function' ? next(old) : next;
    store.set(key, v);
    return v;
  });
  return [value, save];
};

const DEFAULTS = { teams: [], rounds: 7, timer: 'realistic', speed: 'normal', alerts: true, trades: 'normal', chart: 'modern', analysis: 'each', mode: 'real' };
const FANTASY = { teams: [], rounds: 53, order: 'current', custom: null, prospects: false, cap: false };

export function useAppState() {
  const [imported, saveImported] = useSaved('imported', loadImported);
  const [settings, setSettings] = useSaved('settings', { theme: 'system', comp: true });
  const [scenario, setScenario] = useSaved('scenario', { games: {}, playoffs: {} });
  const [savedOptions, setOptions] = useSaved('draft-options', DEFAULTS);
  const options = { ...DEFAULTS, ...savedOptions };
  const [draft, setDraft] = useSaved('draft', null);
  const [startPaused, setStartPaused] = useState(false);
  const [real, setReal] = useSaved('real-draft', null);
  const [saves, setSaves] = useState(history.list);
  const touch = (result) => { setSaves(history.list()); return result; };
  const saved = {
    list: saves, open: history.open,
    save: (d) => touch(history.save(d, saves.some((x) => x.id === d.id) ? undefined : saveName(d))),
    rename: (id, name) => touch(history.rename(id, name)), remove: (id) => touch(history.remove(id)),
  };
  const [queue, setQueue] = useSaved('queue', []);
  const [ranks, setRanks] = useSaved('ranks', []);
  const [fantasy, setFantasy] = useSaved('fantasy-options', FANTASY);
  const [fQueue, setFQueue] = useSaved('fantasy-queue', []);
  const [fRanks, setFRanks] = useSaved('fantasy-ranks', []);
  const [ratingEdits, setRatingEdits] = useSaved('rating-edits', {});
  const [gmEdits, setGmEdits] = useSaved('gm-edits', {});
  // A new teams file brings its own GM values, so it replaces any edits.
  const setImported = (next) => saveImported((old) => {
    const v = typeof next === 'function' ? next(old) : next;
    if (v.teams !== old.teams) setGmEdits({});
    return v;
  });
  const data = useMemo(() => {
    const all = { ...BUILT_IN, ...imported };
    if (Object.keys(gmEdits).length) all.teams = { ...all.teams, teams: all.teams.teams.map((t) => (gmEdits[t.id] ? { ...t, tendencies: { ...t.tendencies, ...gmEdits[t.id] } } : t)) };
    return all;
  }, [imported, gmEdits]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') delete root.dataset.theme; else root.dataset.theme = settings.theme;
  }, [settings.theme]);

  const saveName = (d) => { const t = d.config.teams; return `${d.mode === 'fantasy' ? 'Fantasy: ' : ''}${t.length > 2 ? `${t.length} teams` : t.map((id) => data.teams.teams.find((x) => x.id === id)?.nickname ?? id).join(' and ')}, ${d.config.rounds} ${d.config.rounds > 1 ? 'rounds' : 'round'}`; };
  const teamById = useMemo(() => new Map(data.teams.teams.map((t) => [t.id, t])), [data.teams]);
  const current = useMemo(() => computeDraftOrder({ teams: data.teams.teams, games: data.schedule.games }), [data.teams, data.schedule]);
  const order = useMemo(() => computeDraftOrder({
    teams: data.teams.teams, games: applyPicks(data.schedule.games, scenario.games), playoffPicks: scenario.playoffs,
  }), [data.teams, data.schedule, scenario]);
  const slots = useMemo(() => resolveSlots(data.picks, order.rounds, { season: data.meta.draftYear, comp: settings.comp }),
    [data.picks, data.meta, order, settings.comp]);

  const season = data.meta.season;
  const ratings = useMemo(() => applyRatings(data.players.players, ratingEdits, season), [data.players, ratingEdits, season]);
  const playerById = useMemo(() => new Map(data.players.players.map((p) => { const r = ratings.get(p.id); return [p.id, { ...p, rating: r.rating, low: r.low }]; })), [data.players, ratings]);
  const board = useMemo(() => {
    const ends = [];
    for (const s of slots) ends[s.round - 1] = s.overall;
    return buildBoard(data.prospects, ends);
  }, [data.prospects, slots]);

  const charts = tradeCharts.charts;
  /** What the engine needs for a draft: the board and people of its mode. Pools are built when first used. */
  const ctxFor = useMemo(() => {
    const real = { board, teamById, playerById, charts, season }, pools = {};
    return (d) => {
      if (d?.mode !== 'fantasy') return real;
      const key = d.config.prospects ? 'all' : 'pros';
      if (!pools[key]) { const pool = buildPool({ players: data.players.players, ratings, teamById, season, prospects: d.config.prospects ? board : null }); pools[key] = { board: pool, teamById, playerById: new Map(pool.map((p) => [p.id, p])), charts, season }; }
      return pools[key];
    };
  }, [board, teamById, playerById, ratings, season, data.players]);

  return { ctxFor, ratings, ratingEdits, setRatingEdits, fantasy: { ...FANTASY, ...fantasy }, setFantasy, fQueue, setFQueue, fRanks, setFRanks, data, imported, setImported, settings, setSettings, scenario, setScenario, teamById, current, order, slots, board, playerById, charts, rankHistory,
    options, setOptions, startPaused, setStartPaused, draft, setDraft, saved, real, setReal, queue, setQueue, ranks, setRanks, gmEdits, setGmEdits };
}
