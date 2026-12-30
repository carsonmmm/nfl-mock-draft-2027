import { useEffect, useMemo, useState } from 'preact/hooks';
import { compareBy, currentBoards, POSITIONS } from '../engine/board.js';
import { search } from '../engine/names.js';
import { STATUSES } from '../data/measurements.js';
import { ProspectProfile } from './ProspectProfile.jsx';
import { useRows } from './useRows.js';
import { feet, roundText } from './format.js';

// key, header, class, first sort direction
const COLUMNS = [
  ['rank', 'Rank', 'p-rank', 1], ['name', 'Prospect', 'p-name', 1], ['position', 'Position', 'p-pos', 1], ['school', 'School', 'p-school', 1],
  ['height', 'Height', 'p-ht', -1], ['weight', 'Weight', 'p-wt', -1], ['forty', '40 time', 'p-forty', 1],
];
const phone = matchMedia('(max-width: 860px)');
const usePhone = () => {
  const [is, set] = useState(phone.matches);
  useEffect(() => { const f = () => set(phone.matches); phone.addEventListener('change', f); return () => phone.removeEventListener('change', f); }, []);
  return is;
};

export function BoardScreen({ app }) {
  const { board, data } = app;
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState('');
  const [status, setStatus] = useState('');
  const [[key, dir], setSort] = useState(['rank', 1]);
  const [openId, setOpenId] = useState(null);
  const height = usePhone() ? 64 : 46;

  const { list: found, close } = useMemo(() => search(board, query), [board, query]);
  const list = useMemo(() => found
    .filter((p) => (status ? p.status === status : p.status !== 'returning') && (!position || p.position === position))
    .sort(compareBy(key, dir)), [found, position, status, key, dir]);
  const { ref, start, end } = useRows(list.length, height);
  const sortBy = (k, first) => setSort(key === k ? [k, -dir] : [k, first]);
  const live = board.filter((p) => p.rank).length;
  const at = list.findIndex((p) => p.id === openId);

  return (
    <div class="bb">
      <div class="board-head">
        <h1>Big board</h1>
        <p class="sub">{live} draft-eligible prospects, ranked by the average of {currentBoards(data.prospects).length} public boards. Boards more than a month old are left out.</p>
      </div>
      <div class="controls filters">
        <label class="field grow">Search<input type="search" placeholder="Name or school" value={query} onInput={(e) => setQuery(e.currentTarget.value)} /></label>
        <label class="field">Position
          <select aria-label="Position" value={position} onChange={(e) => setPosition(e.currentTarget.value)}><option value="">All</option>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select>
        </label>
        <label class="field">Status
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.currentTarget.value)}><option value="">All eligible</option>{Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label class="field phone-only">Sort by
          <select aria-label="Sort by" value={key} onChange={(e) => { const c = COLUMNS.find(([k]) => k === e.currentTarget.value); setSort([c[0], c[3]]); }}>{COLUMNS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
      </div>
      <p class="count" role="status">{list.length} shown.{close && list.length > 0 && ' No exact match, so these are the closest names.'}</p>

      <div role="table" aria-label="Prospects" aria-rowcount={list.length + 1} class="bb-table" data-sort={key}>
        <div role="row" aria-rowindex={1} class="p-cols">
          {COLUMNS.map(([k, label, cls, first]) => (
            <span role="columnheader" key={k} class={cls} aria-sort={key === k ? (dir > 0 ? 'ascending' : 'descending') : undefined}>
              <button onClick={() => sortBy(k, first)}>{label}<i aria-hidden="true">{key === k ? (dir > 0 ? '▲' : '▼') : ''}</i></button>
            </span>
          ))}
          <span role="columnheader" class="p-range">Range</span>
          <span role="columnheader" class="p-round">Projected</span>
          <span role="columnheader" class="p-status">Status</span>
        </div>
        <div class="rows p-rows" ref={ref} role="rowgroup" style={{ height: Math.max(1, list.length) * height + 2 + 'px' }}>
          {!list.length && <p class="empty">No prospects match. Try a different search or filter.</p>}
          {list.slice(start, end).map((p, i) => (
            <div role="row" class="p-row" key={p.id} aria-rowindex={start + i + 2} style={{ top: (start + i) * height + 'px', height: height + 'px' }} onClick={() => setOpenId(p.id)}>
              <span role="cell" class="p-rank num">{p.rank ?? '–'}</span>
              <span role="cell" class="p-name"><button aria-haspopup="dialog">{p.name}</button></span>
              <span role="cell" class="p-pos">{p.position}{p.positionRank && <small> {p.positionRank}</small>}</span>
              <span role="cell" class="p-school">{p.school}</span>
              <span role="cell" class="p-ht">{feet(p.measurements.height?.value) ?? '–'}</span>
              <span role="cell" class="p-wt">{p.measurements.weight?.value ?? '–'}</span>
              <span role="cell" class="p-forty">{p.measurements.forty?.value.toFixed(2) ?? '–'}</span>
              <span role="cell" class="p-range" aria-label={`Ranked ${p.high} to ${p.low} on ${p.boardCount} boards`}>{p.high === p.low ? p.high : `${p.high}–${p.low}`}</span>
              <span role="cell" class="p-round">{roundText(p.round)}</span>
              <span role="cell" class="p-status">{STATUSES[p.status]}</span>
            </div>
          ))}
        </div>
      </div>
      <p class="foot">Range shows the highest and lowest rank across boards. A board that leaves a player out counts as one spot past its last rank. Nobody has a 40 time until the combine or pro days.</p>
      {at >= 0 && <ProspectProfile p={list[at]} app={app} onClose={() => setOpenId(null)} onPrev={at > 0 && (() => setOpenId(list[at - 1].id))} onNext={at < list.length - 1 && (() => setOpenId(list[at + 1].id))} />}
    </div>
  );
}
