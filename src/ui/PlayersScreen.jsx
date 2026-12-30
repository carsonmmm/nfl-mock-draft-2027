import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ageOn, POSITIONS } from '../engine/board.js';
import { search } from '../engine/names.js';
import { PRODUCTION } from '../engine/ratings.js';
import { PlayerProfile } from './PlayerProfile.jsx';
import { useRows } from './useRows.js';
import { plural } from './format.js';

const ROW = 46;
const COLUMNS = [['rating', 'Rating', 'p-rank', -1], ['name', 'Player', 'p-name', 1], ['position', 'Position', 'p-pos', 1], ['team', 'Team', 'p-school', 1], ['age', 'Age', 'p-ht', 1], ['exp', 'Exp.', 'p-wt', -1], ['cap', 'Cap hit', 'p-forty', -1], ['apy', 'Per year', 'p-range', -1], ['through', 'Through', 'p-round', 1]];
const NAMES = { QB: 'Quarterbacks', RB: 'Running backs', REC: 'Receivers and tight ends', OL: 'Offensive line', RUSH: 'Edge rushers and defensive tackles', LB: 'Linebackers', DB: 'Cornerbacks and safeties', K: 'Kickers', P: 'Punters' };

function Formula({ onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} class="compare formula" aria-label="How ratings work" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div class="cmp-in">
        <div class="page-head"><h2>How ratings work</h2><button class="btn" onClick={() => ref.current.close()}>Close</button></div>
        <p>These 0 to 99 ratings belong to this app. They do not use any other game’s or site’s grades. Each one compares a player with others at his position, where 70 is an average regular.</p>
        <dl class="explain">
          <div><dt>Production</dt><dd>Stats for the position, listed below, compared with regulars. This season counts 55%, last season 30% and the one before 15%, and each season counts less if he played less.</dd></div>
          <div><dt>Playing time</dt><dd>His share of snaps in the better of the last two seasons, so one injury does not make him a backup.</dd></div>
          <div><dt>Honors</dt><dd>All-Pro first team, All-Pro second team and Pro Bowl from 2023 to 2025. Recent years count more. Special teams honors are shown but not counted.</dd></div>
          <div><dt>Age</dt><dd>Nothing until the usual peak ends (27 for running backs, 30 for corners, 34 for quarterbacks), then a little more each year.</dd></div>
          <div><dt>Draft position</dt><dd>Used only while a player has little NFL playing time, and fades as he plays.</dd></div>
          <div><dt>Low confidence</dt><dd>Marked with a question mark. Used for players with little playing time, long snappers, and all offensive linemen, because public blocking stats describe the whole line.</dd></div>
        </dl>
        <h3>Production stats</h3>
        <dl class="explain">{Object.entries(NAMES).map(([k, name]) => { const total = PRODUCTION[k].reduce((s, x) => s + Math.abs(x[1]), 0); return <div key={k}><dt>{name}</dt><dd>{PRODUCTION[k].map(([l, w]) => `${l} ${Math.round((Math.abs(w) / total) * 100)}%${w < 0 ? ' (lower is better)' : ''}`).join(', ')}</dd></div>; })}</dl>
      </div>
    </dialog>
  );
}

export function PlayersScreen({ app }) {
  const { data, ratings, teamById, ratingEdits, setRatingEdits } = app;
  const [query, setQuery] = useState(''), [position, setPosition] = useState(''), [team, setTeam] = useState(''), [[key, dir], setSort] = useState(['rating', -1]);
  const [openId, setOpenId] = useState(null), [help, setHelp] = useState(false);
  const all = useMemo(() => data.players.players.map((p) => ({ p, rating: ratings.get(p.id).rating, name: p.name, position: POSITIONS.indexOf(p.position), team: teamById.get(p.team)?.nickname ?? p.team, age: ageOn(p.birthDate, data.meta.dataAsOf), exp: p.exp, cap: p.contract?.cap2026, apy: p.contract?.apy, through: p.contract?.through })), [data.players, ratings, teamById]);
  const { list: found, close } = useMemo(() => search(all, query, (x) => [x.name, x.team]), [all, query]);
  const list = useMemo(() => found.filter((x) => (!position || x.p.position === position) && (!team || x.p.team === team)).sort((a, b) => {
    const x = a[key], y = b[key];
    return x == null || y == null ? (x == null) - (y == null) : dir * (typeof x === 'string' ? x.localeCompare(y) : x - y) || b.rating - a.rating || a.name.localeCompare(b.name);
  }), [found, position, team, key, dir]);
  const { ref, start, end } = useRows(list.length, ROW);
  const at = list.findIndex((x) => x.p.id === openId), edits = Object.keys(ratingEdits).length;
  const money = (m) => (m == null ? '–' : `$${m.toFixed(1)}M`);
  return (
    <div class="bb">
      <div class="page-head"><div class="board-head"><h1>NFL players</h1><p class="sub">{all.length.toLocaleString('en-US')} players on active and reserve rosters. Ratings are compared within each position.</p></div>
        <div class="actions">{edits > 0 && <button class="btn" onClick={() => setRatingEdits({})}>Undo my {plural(edits, 'rating change')}</button>}<button class="btn" onClick={() => setHelp(true)}>How ratings work</button></div></div>
      <div class="controls filters">
        <label class="field grow">Search<input type="search" placeholder="Name or team" value={query} onInput={(e) => setQuery(e.currentTarget.value)} /></label>
        <label class="field">Position<select aria-label="Position" value={position} onChange={(e) => setPosition(e.currentTarget.value)}><option value="">All</option>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label class="field">Team<select aria-label="Team" value={team} onChange={(e) => setTeam(e.currentTarget.value)}><option value="">All</option>{[...teamById.values()].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      </div>
      <p class="count" role="status">{list.length.toLocaleString('en-US')} shown.{close && list.length > 0 && ' No exact match, so these are the closest names.'}</p>
      <div role="table" aria-label="NFL players" aria-rowcount={list.length + 1} class="bb-table nfl">
        <div role="row" aria-rowindex={1} class="p-cols">{COLUMNS.map(([k, label, cls, first]) => (
          <span role="columnheader" key={k} class={cls} aria-sort={key === k ? (dir > 0 ? 'ascending' : 'descending') : undefined}><button onClick={() => setSort(key === k ? [k, -dir] : [k, first])}>{label}<i aria-hidden="true">{key === k ? (dir > 0 ? '▲' : '▼') : ''}</i></button></span>
        ))}<span role="columnheader" class="p-status">Notes</span></div>
        <div class="rows p-rows" ref={ref} role="rowgroup" style={{ height: Math.max(1, list.length) * ROW + 2 + 'px' }}>
          {!list.length && <p class="empty">No players match. Try a different search or filter.</p>}
          {list.slice(start, end).map((x, i) => { const r = ratings.get(x.p.id); return (
            <div role="row" class="p-row" key={x.p.id} aria-rowindex={start + i + 2} style={{ top: (start + i) * ROW + 'px', height: ROW + 'px' }} onClick={() => setOpenId(x.p.id)}>
              <span role="cell" class="p-rank num">{x.rating}</span><span role="cell" class="p-name"><button aria-haspopup="dialog">{x.name}</button></span><span role="cell" class="p-pos">{x.p.position}</span><span role="cell" class="p-school">{x.team}</span>
              <span role="cell" class="p-ht">{x.age ?? '–'}</span><span role="cell" class="p-wt">{x.exp ?? '–'}</span><span role="cell" class="p-forty">{money(x.cap)}</span><span role="cell" class="p-range">{money(x.apy)}</span><span role="cell" class="p-round">{x.through ?? '–'}</span>
              <span role="cell" class="p-status">{[r.edited ? 'Edited' : r.low && 'Low confidence', x.p.injury?.status].filter(Boolean).join(', ')}</span>
            </div>); })}
        </div>
      </div>
      {help && <Formula onClose={() => setHelp(false)} />}
      {at >= 0 && <PlayerProfile p={list[at].p} app={app} onClose={() => setOpenId(null)} onPrev={at > 0 && (() => setOpenId(list[at - 1].p.id))} onNext={at < list.length - 1 && (() => setOpenId(list[at + 1].p.id))} />}
    </div>
  );
}
