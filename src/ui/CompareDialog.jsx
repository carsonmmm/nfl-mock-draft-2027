import { useEffect, useRef } from 'preact/hooks';
import { ageOn } from '../engine/board.js';
import { careerTotals, statColumns } from '../engine/college-stats.js';
import { MEASUREMENTS } from '../data/measurements.js';
import { playerRows } from './PlayerProfile.jsx';
import { CLASS, feet, roundText } from './format.js';

const NONE = <span class="none">Not available</span>;
const list = (items) => (items?.length ? <ul class="bullets">{items.map((x) => <li key={x}>{x}</li>)}</ul> : NONE);

export function CompareDialog({ players, app, fantasy, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const rows = fantasy ? playerRows(app) : [
    ['Position', (p) => p.position], ['School', (p) => p.school], ['Class', (p) => CLASS[p.class] ?? NONE], ['Age', (p) => ageOn(p.birthDate, app.data.meta.dataAsOf) ?? NONE],
    ['Consensus rank', (p) => p.rank], ['Range across boards', (p) => `${p.high} to ${p.low}`], ['Position rank', (p) => p.positionRank], ['Projected', (p) => roundText(p.round)],
    ...Object.entries(MEASUREMENTS).filter(([k]) => ['height', 'weight'].includes(k) || players.some((p) => p.measurements[k])).map(([k, m]) => [m.label, (p) => {
      const v = p.measurements[k]?.value;
      return v == null ? NONE : k === 'height' ? feet(v) : `${v}${m.unit ? ' ' + m.unit : ''}`;
    }]),
    ['Career stats', (p) => {
      const cols = statColumns(p.position);
      if (!cols || !p.stats.length) return NONE;
      const total = careerTotals(p.stats);
      return <dl class="mini">{cols.map((c) => <div key={c.label}><dt><abbr title={c.title}>{c.label}</abbr></dt><dd>{c.show(total)}</dd></div>)}</dl>;
    }],
    ['Strengths', (p) => list(p.report?.strengths)], ['Weaknesses', (p) => list(p.report?.weaknesses)],
  ];
  return (
    <dialog ref={ref} class="compare" aria-label="Compare players" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div class="cmp-in">
        <div class="page-head"><h2>Compare players</h2><button class="btn" onClick={() => ref.current.close()}>Close</button></div>
        <table>
          <thead><tr><th scope="col"><span class="sr">Detail</span></th>{players.map((p) => <th scope="col" key={p.id}>{p.name}</th>)}</tr></thead>
          <tbody>{rows.map(([label, show]) => <tr key={label}><th scope="row">{label}</th>{players.map((p) => <td key={p.id}>{show(p)}</td>)}</tr>)}</tbody>
        </table>
        <p class="sub" hidden={fantasy}>No combine or pro day results exist yet, so test numbers appear here once they are imported.</p>
      </div>
    </dialog>
  );
}
