import { rankLine } from '../engine/trends.js';
import { DataTable, RankLine, Spread } from './charts.jsx';
import { useEffect, useRef } from 'preact/hooks';
import { ageOn, currentBoards } from '../engine/board.js';
import { careerTotals, statColumns } from '../engine/college-stats.js';
import { MEASUREMENTS, STATUSES, TYPES } from '../data/measurements.js';
import { CLASS, date, feet, plural, roundText } from './format.js';

const NONE = <span class="none">Not available</span>;
const Bullets = ({ items }) => (items.length ? <ul class="bullets">{items.map((x) => <li key={x}>{x}</li>)}</ul> : NONE);
const Fact = ({ label, children }) => <div><dt>{label}</dt><dd>{children}</dd></div>;

/** A source is either the id of a listed source or a link. */
function Source({ id, list }) {
  const known = list.find((s) => s.id === id), url = known?.url ?? id;
  if (!/^https?:/.test(url)) return <>{url}</>;
  return <a href={url} target="_blank" rel="noreferrer">{known?.name ?? new URL(url).hostname.replace(/^www\./, '')}</a>;
}

function Stats({ p }) {
  const cols = statColumns(p.position);
  if (!cols) return <p class="sub">Box scores do not track stats for this position.</p>;
  const missing = p.statsMissing ?? [];
  const rows = [...p.stats].reverse();
  return (
    <>
      {rows.length === 0 ? <p>{NONE}</p> : (
        <div class="scroll-x" tabIndex={0} role="region" aria-label="College stats">
          <table>
            <thead><tr><th scope="col">Season</th>{cols.map((c) => <th scope="col" key={c.label}><abbr title={c.title}>{c.label}</abbr></th>)}</tr></thead>
            <tbody>{rows.map((r) => <tr key={r.season}><th scope="row">{r.season}<small>{r.team}</small></th>{cols.map((c) => <td key={c.label}>{c.show(r)}</td>)}</tr>)}</tbody>
            {rows.length > 1 && <tfoot><tr><th scope="row">{missing.length ? 'Seasons shown' : 'Career'}</th>{cols.map((c) => <td key={c.label}>{c.show(careerTotals(rows))}</td>)}</tr></tfoot>}
          </table>
        </div>
      )}
      {missing.length > 0 && <p class="sub">Complete stats are not available for {missing.join(', ')}.</p>}
    </>
  );
}

/** Three round numbers that hold every rank in the line, best first. */
function rankTicks(line) {
  const all = line.map((x) => x.rank), step = [2, 5, 10, 25, 50, 100].find((s) => Math.ceil(Math.max(...all) / s) - Math.floor(Math.min(...all) / s) <= 3) ?? 200;
  const low = Math.floor(Math.min(...all) / step), high = Math.max(low + 1, Math.ceil(Math.max(...all) / step));
  return Array.from({ length: high - low + 1 }, (_, i) => Math.max(1, (low + i) * step));
}

export function ProspectProfile({ p, app, onClose, onPrev, onNext, actions }) {
  const ref = useRef(null);
  const { sources } = app.data.prospects, boards = currentBoards(app.data.prospects);
  const today = app.data.meta.dataAsOf;
  useEffect(() => {
    const dialog = ref.current, root = document.documentElement;
    dialog.showModal();
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = ''; };
  }, []);
  useEffect(() => { ref.current.scrollTop = 0; }, [p.id]);
  const age = ageOn(p.birthDate, today), trend = rankLine(app.rankHistory, p, today);
  const tests = Object.entries(MEASUREMENTS).map(([k, spec]) => ({ k, ...spec, m: p.measurements[k] }));
  const show = ({ k, m, unit }) => (k === 'height' ? feet(m.value) : `${m.value}${unit ? ' ' + unit : ''}`);

  return (
    <dialog ref={ref} class="profile" aria-labelledby="profile-name" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div class="pf-in">
        <header class="pf-head">
          <div class="pf-bar">
            {actions ?? (
              <>
                <button class="btn" disabled={!onPrev} onClick={onPrev || undefined}>Previous</button>
                <button class="btn" disabled={!onNext} onClick={onNext || undefined}>Next</button>
              </>
            )}
            <button class="btn close" onClick={() => ref.current.close()}>Close</button>
          </div>
          <h2 id="profile-name">{p.name}</h2>
          <p>{p.position}, {p.school}, {p.class ? CLASS[p.class].toLowerCase() : 'class not available'}</p>
          <p><span class="tag">{STATUSES[p.status]}</span>{p.statusSource && <small> {p.statusDate && date(p.statusDate) + ', '}<Source id={p.statusSource} list={sources} /></small>}</p>
        </header>

        <dl class="facts">
          <Fact label="Consensus rank">{p.rank ?? 'Not ranked'}</Fact>
          <Fact label="Position rank">{p.positionRank ? `${p.position} ${p.positionRank}` : 'Not ranked'}</Fact>
          <Fact label="Projected">{p.round ? roundText(p.round) : 'Not ranked'}</Fact>
          <Fact label="Age">{age ?? NONE}</Fact>
        </dl>

        <section>
          <h3>Scouting report</h3>
          {p.report ? (
            <>
              {p.report.summary && <p>{p.report.summary}</p>}
              <div class="two-col"><div><h4>Strengths</h4><Bullets items={p.report.strengths} /></div><div><h4>Weaknesses</h4><Bullets items={p.report.weaknesses} /></div></div>
              <p class="sub">Written in our own words from a published evaluation: <Source id={p.report.source} list={sources} /></p>
            </>
          ) : <p>{NONE}</p>}
        </section>

        <section><h3>College stats</h3><Stats p={p} /></section>

        <section>
          <h3>Measurements</h3>
          <dl class="lines">
            {tests.map((t) => (
              <div key={t.k}><dt>{t.label}</dt><dd>{t.m ? <>{show(t)} <span class="tag">{TYPES[t.m.type]}</span></> : <span class="none">{['height', 'weight'].includes(t.k) ? 'Not available' : 'Not yet tested'}</span>}</dd></div>
            ))}
          </dl>
        </section>

        <section>
          <h3>Board ranks</h3>
          <p>{p.boardCount ? `Ranked by ${plural(p.boardCount, 'board')}, from ${p.high} to ${p.low}.` : 'Not ranked by any current board.'}</p>
          {p.boardCount > 1 && <Spread line={p.rank} marks={boards.filter((b) => p.ranks[b.id]).map((b) => ({ id: b.id, name: b.name, value: p.ranks[b.id] }))} />}
          <dl class="lines">
            {boards.map((b) => <div key={b.id}><dt>{b.name} {b.date ? <small>{date(b.date)}</small> : b.after && <small>after {date(b.after)}</small>}</dt><dd>{p.ranks[b.id] ?? <span class="none">Not in its top {b.size}</span>}</dd></div>)}
          </dl>
        </section>

        {trend.length > 0 && <section>
          <h3>Consensus rank over time</h3>
          {trend.length > 1 ? <><RankLine points={trend.map((x) => ({ label: date(x.date), short: date(x.date).replace(/, \d+$/, ''), value: x.rank, time: Date.parse(x.date) }))} ticks={rankTicks(trend)} valueName="Rank" name={`Consensus rank of ${p.name} over time`} />
            <DataTable head={['Date', 'Rank']} rows={trend.map((x) => [date(x.date), x.rank])} /></>
            : <p class="sub">Ranked {trend[0].rank} since {date(trend[0].date)}, when tracking began. A chart appears here once a board update moves this rank.</p>}
        </section>}

        <section><h3>Pro comparison <small>Opinion</small></h3><p>{p.proComparison ? <>{p.proComparison.text} <small>(<Source id={p.proComparison.source} list={sources} />)</small></> : NONE}</p></section>
        <section><h3>Reported injuries</h3><p>{p.injuries ? <>{p.injuries.text} <small>(<Source id={p.injuries.source} list={sources} />)</small></> : NONE}</p></section>
        <section>
          <h3>Sources</h3>
          <p>{p.sources.map((s, i) => <>{i > 0 && ', '}<Source id={s} list={sources} /></>)}. Updated {date(p.lastUpdated)}.</p>
          {p.review && <p class="notice"><strong>Needs review:</strong> {p.review}</p>}
        </section>
      </div>
    </dialog>
  );
}
