// Small charts drawn by hand: one highlight color, a readout on hover or arrow keys, and a table behind each one.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

function useWidth() {
  const ref = useRef(null), [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const see = () => setWidth(ref.current.clientWidth), o = new ResizeObserver(see);
    see(); o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, width];
}

const Tip = ({ x, y, width, value, label }) => (
  <div class="tip" style={{ left: Math.max(75, Math.min(width - 75, x)) + 'px', ...(y != null && { top: (y > 85 ? y - 64 : y + 14) + 'px' }) }}><strong>{value}</strong><span>{label}</span></div>
);

export const DataTable = ({ head, rows }) => (
  <details class="as-table"><summary>Show as a table</summary>
    <div class="as-scroll" tabIndex={0} role="region" aria-label={`Table: ${head.join(', ')}`}><table><thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r[0]}><th scope="row">{r[0]}</th>{r.slice(1).map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table></div>
  </details>
);

const HEIGHT = 230, PAD = { top: 16, right: 44, bottom: 26, left: 34 };
/** A line of ranks, best (1) at the top. points: [{ label, short, value, time }], spaced by `time` when given; ticks: values for the side axis, lowest first. */
export function RankLine({ points, ticks, name, valueName }) {
  const [ref, width] = useWidth(), [at, setAt] = useState(null);
  const [low, high] = [ticks[0], ticks.at(-1)], n = points.length;
  const part = (i) => (points[0].time == null ? i / (n - 1) : (points[i].time - points[0].time) / (points[n - 1].time - points[0].time)), x = (i) => PAD.left + part(i) * (width - PAD.left - PAD.right), y = (v) => PAD.top + ((v - low) / (high - low || 1)) * (HEIGHT - PAD.top - PAD.bottom);
  const near = (e) => { const px = e.clientX - ref.current.getBoundingClientRect().left; setAt(points.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0)); };
  const key = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); setAt((i) => Math.max(0, Math.min(n - 1, (i ?? n - 1) + d))); } };
  const end = points[n - 1], named = new Set(); // names under the axis, from the newest back, leaving out any that would touch
  for (let i = n - 1, free = Infinity; i >= 0; i--) if (x(i) <= free) { named.add(i); free = x(i) - 58; }
  return (
    <div class="chart" ref={ref} tabIndex={0} role="group" aria-label={`${name}. Use the left and right arrow keys to read each point.`}
      onPointerMove={near} onPointerDown={near} onPointerLeave={() => setAt(null)} onFocus={() => setAt((i) => i ?? n - 1)} onBlur={() => setAt(null)} onKeyDown={key}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {ticks.map((t) => <g key={t}><line class="grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} /><text x={PAD.left - 8} y={y(t) + 4} text-anchor="end">{t}</text></g>)}
          {points.map((p, i) => named.has(i) && <text key={i} x={x(i)} y={HEIGHT - 6} text-anchor="middle">{p.short}</text>)}
          {at != null && <line class="cross" x1={x(at)} x2={x(at)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
          <polyline class="line" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} />
          <circle class="dot" cx={x(at ?? n - 1)} cy={y(points[at ?? n - 1].value)} r="5" />
          <text class="end" x={x(n - 1) + 11} y={y(end.value) + 5}>{end.value}</text>
        </svg>
      )}
      {at != null && <Tip x={x(at)} y={y(points[at].value)} width={width} value={`${valueName} ${points[at].value}`} label={points[at].label} />}
      <span class="sr" role="status">{at != null && `${points[at].label}: ${valueName} ${points[at].value}`}</span>
    </div>
  );
}

/** Columns that can be clicked to choose one. items: [{ id, short, name, value, note }]; value labels go on the chosen and the highest. */
export function Columns({ items, chosen, onChoose, name, unit }) {
  const [ref, width] = useWidth(), [over, setOver] = useState(null), max = Math.max(...items.map((x) => x.value), 1);
  const step = [100, 200, 250, 500, 1000, 2000, 2500, 5000].find((s) => max / s <= 5) ?? 10000, top = Math.ceil(max / step) * step;
  const text = (v) => Math.round(v).toLocaleString('en-US'), i = items.findIndex((x) => x.id === over);
  return (
    <div class="columns" ref={ref} role="group" aria-label={name}>
      <div class="col-plot">
        {Array.from({ length: Math.round(top / step) + 1 }, (_, k) => <div key={k} class="col-grid" style={{ bottom: (100 * k * step) / top + '%' }} aria-hidden="true"><span>{text(k * step)}</span></div>)}
        <div class="col-bars">{items.map((x, k) => (
          <button key={x.id} class="col" aria-pressed={x.id === chosen} onClick={() => onChoose(x.id)}
            onPointerEnter={() => setOver(x.id)} onPointerLeave={() => setOver(null)} onFocus={() => setOver(x.id)} onBlur={() => setOver(null)}>
            <span class="sr">{`${x.name}: ${text(x.value)} ${unit}, ${x.note}, `}</span>
            <span class="col-area" aria-hidden="true">{(x.id === chosen || (!k && items[1]?.id !== chosen)) && <b style={{ bottom: `calc(${(100 * x.value) / top}% + 3px)` }}>{text(x.value)}</b>}<i style={{ height: (100 * x.value) / top + '%' }} /></span>
            <span class="col-name">{x.short}</span></button>
        ))}</div>
      </div>
      {i >= 0 && <Tip x={48 + ((i + 0.5) * (width - 48)) / items.length} width={width} value={`${text(items[i].value)} ${unit}`} label={`${items[i].name}, ${items[i].note}`} />}
    </div>
  );
}

/** One dot per board on a shared scale, with the consensus as a dashed line. The list below it holds the same numbers. */
export function Spread({ marks, line }) {
  const [ref, width] = useWidth(), [over, setOver] = useState(null), W = Math.max(1, width - 28);
  const top = Math.max(...marks.map((m) => m.value), line ?? 1), step = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => top / s <= 6) ?? 200, max = Math.max(step, Math.ceil(top / step) * step);
  const x = (v) => 14 + ((v - 1) / Math.max(1, max - 1)) * W, rows = [];
  // Dots that would touch are stacked.
  const placed = [...marks].sort((a, b) => a.value - b.value).map((m) => { const px = x(m.value); let r = rows.findIndex((end) => px - end >= 14); if (r < 0) r = rows.length; rows[r] = px; return { ...m, px, r }; });
  const base = 24 + Math.max(1, rows.length) * 15, ticks = [1, ...Array.from({ length: Math.round(max / step) }, (_, k) => (k + 1) * step).filter((t) => t > 1 && x(t) - x(1) > 20)];
  return (
    <div class="chart spread" ref={ref} aria-hidden="true">
      {width > 0 && (
        <svg width={width} height={base + 22}>
          <line class="grid" x1={x(1)} x2={x(max)} y1={base} y2={base} />
          {ticks.map((t) => <text key={t} x={x(t)} y={base + 17} text-anchor="middle">{t}</text>)}
          {line != null && <><line class="ref" x1={x(line)} x2={x(line)} y1="18" y2={base} /><text x={x(line)} y="12" text-anchor={x(line) < 60 ? 'start' : x(line) > width - 60 ? 'end' : 'middle'}>Consensus {line}</text></>}
          {placed.map((m) => <g key={m.id} onPointerEnter={() => setOver(m)} onPointerLeave={() => setOver(null)}><circle cx={m.px} cy={base - 9 - m.r * 15} r="12" fill="transparent" /><circle class="dot" cx={m.px} cy={base - 9 - m.r * 15} r="5" /></g>)}
        </svg>
      )}
      {over && <Tip x={over.px} width={width} value={`Ranked ${over.value}`} label={over.name} />}
    </div>
  );
}
