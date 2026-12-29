import { useEffect, useRef, useState } from 'preact/hooks';
import { ageOn } from '../engine/board.js';
import { GROUP } from '../engine/ratings.js';
import { date, feet } from './format.js';

const NONE = <span class="none">Not available</span>;
const money = (m) => (m == null ? NONE : `$${m.toFixed(1)}M`);
const HONOR = { AP1: 'First-team All-Pro', AP2: 'Second-team All-Pro', PB: 'Pro Bowl' };
const num = (k) => (s) => (s[k] == null ? '–' : s[k].toLocaleString('en-US'));
const rate = (a, b, digits = 1, times = 1) => (s) => (s[b] > 0 && s[a] != null ? ((s[a] / s[b]) * times).toFixed(digits) : '–');
const RUSHER = [['Tackles', num('tkl')], ['Sacks', num('sk')], ['Hits on QB', num('hit')], ['Pressures', num('prs')], ['For loss', num('tfl')], ['Forced fumbles', num('ff')]];
const COVER = [['Tackles', num('tkl')], ['Interceptions', num('int')], ['Passes defended', num('pd')], ['Targets', num('ctgt')], ['Yards allowed', num('cyds')], ['Missed tackles', num('mt')]];
// [header, value for one season or a career]
const STATS = {
  QB: [['Completions', num('cmp')], ['Attempts', num('att')], ['Yards', num('yds')], ['TD', num('td')], ['INT', num('int')], ['Rush yards', num('ry')], ['Rush TD', num('rtd')]],
  RB: [['Carries', num('ra')], ['Rush yards', num('ry')], ['Per carry', rate('ry', 'ra')], ['Rush TD', num('rtd')], ['Catches', num('rec')], ['Rec. yards', num('yds')], ['Rec. TD', num('td')]],
  REC: [['Targets', num('tgt')], ['Catches', num('rec')], ['Yards', num('yds')], ['Per catch', rate('yds', 'rec')], ['TD', num('td')]],
  OL: [['Penalties', num('pen')], ['Line pressure rate', (s) => (s.prs == null ? '–' : s.prs + '%')], ['Line yards before contact', num('ybc')]],
  RUSH: RUSHER, LB: [...RUSHER.slice(0, 2), ['Pressures', num('prs')], ['For loss', num('tfl')], ['Interceptions', num('int')], ['Passes defended', num('pd')]], DB: COVER,
  K: [['FG made', num('fgm')], ['FG tried', num('fga')], ['FG %', rate('fgm', 'fga', 1, 100)], ['XP made', num('xpm')], ['Longest', num('lng')]],
  P: [['Punts', num('punts')], ['Average', rate('yds', 'punts')], ['Net average', rate('net', 'punts')], ['Inside 20', num('in20')]], LS: [],
};
const injury = (p) => (p.injury ? `${p.injury.status}${p.injury.part ? ` (${p.injury.part.toLowerCase()})` : ''}` : 'None reported');
const years = (p, season) => (p.contract ? `${Math.max(0, p.contract.through - season)} after ${season}` : NONE);

/** Rows for the compare dialog. */
export const playerRows = (app) => {
  const season = app.data.meta.season;
  return [
    ['Position', (p) => p.position], ['Now with', (p) => p.school], ['Rating', (p) => `${p.rating}${p.low ? ' (low confidence)' : ''}`], ['Pool rank', (p) => p.rank], ['Position rank', (p) => p.positionRank],
    ['Age', (p) => ageOn(p.birthDate, app.data.meta.dataAsOf) ?? NONE], ['Height', (p) => feet(p.height ?? p.measurements?.height?.value) ?? NONE], ['Weight', (p) => p.weight ?? p.measurements?.weight?.value ?? NONE],
    ['Injury', (p) => (p.prospect ? NONE : injury(p))], ['Years left', (p) => years(p, season)], ['2026 cap hit', (p) => money(p.contract?.cap2026)], ['Average per year', (p) => money(p.contract?.apy)], ['Guaranteed', (p) => money(p.contract?.guaranteed)],
    ['Honors, 2023 to 2025', (p) => (p.honors?.length ? p.honors.map((h) => `${HONOR[h.h]} ${h.y}`).join(', ') : 'None')],
    ['This season', (p) => { const s = p.stats?.find?.((x) => x.y === season); return s ? <dl class="mini">{[['Games', num('g')], ...STATS[GROUP[p.position]]].map(([l, f]) => <div key={l}><dt>{l}</dt><dd>{f(s)}</dd></div>)}</dl> : NONE; }],
  ];
};

export function PlayerProfile({ p, app, onClose, onPrev, onNext, actions }) {
  const ref = useRef(null), { ratings, ratingEdits, setRatingEdits, data, teamById } = app, r = ratings.get(p.id), season = data.meta.season;
  const [typed, setTyped] = useState(null);
  useEffect(() => { const root = document.documentElement; ref.current.showModal(); root.style.overflow = 'hidden'; return () => { root.style.overflow = ''; }; }, []);
  useEffect(() => { ref.current.scrollTop = 0; setTyped(null); }, [p.id]);
  const cols = STATS[GROUP[p.position]], c = p.contract;
  const save = (v) => { const n = Math.round(Number(v)); setTyped(null); if (v !== '' && n >= 0 && n <= 99 && n !== r.rating) setRatingEdits((e) => ({ ...e, [p.id]: n })); };
  const clear = () => setRatingEdits(({ [p.id]: _, ...rest }) => rest);
  const Fact = ({ label, children }) => <div><dt>{label}</dt><dd>{children}</dd></div>;
  return (
    <dialog ref={ref} class="profile" aria-labelledby="player-name" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div class="pf-in">
        <header class="pf-head">
          <div class="pf-bar">
            {actions ?? <><button class="btn" disabled={!onPrev} onClick={onPrev || undefined}>Previous</button><button class="btn" disabled={!onNext} onClick={onNext || undefined}>Next</button></>}
            <button class="btn close" onClick={() => ref.current.close()}>Close</button>
          </div>
          <h2 id="player-name">{p.name}</h2>
          <p>{p.position}, {teamById.get(p.team).name}</p>
        </header>
        <dl class="facts">
          <Fact label="Rating">{r.rating}{r.edited ? <small> edited</small> : r.low && <small> low confidence</small>}</Fact>
          <Fact label="Age">{ageOn(p.birthDate, data.meta.dataAsOf) ?? NONE}</Fact>
          <Fact label="Height">{feet(p.height) ?? NONE}</Fact>
          <Fact label="Weight">{p.weight ?? NONE}</Fact>
          <Fact label="Experience">{p.exp == null ? NONE : p.exp === 0 ? 'Rookie' : `${p.exp} ${p.exp === 1 ? 'year' : 'years'}`}</Fact>
          <Fact label="Injury status">{injury(p)}</Fact>
        </dl>
        <section>
          <h3>Why this rating</h3>
          <dl class="lines">{r.parts.filter(([, v], i) => v || i < 2).map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{v > 0 ? `+${v}` : v}</dd></div>)}</dl>
          <p class="sub">How far each part moves him up or down. The total is then compared with others at his position, where an average regular is 70.</p>
          {r.low && <p class="notice"><strong>Low confidence:</strong> {r.why.join('. ')}.</p>}
          <div class="rate"><label class="field-row">My rating <input type="number" min="0" max="99" value={typed ?? r.rating} onInput={(e) => setTyped(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && save(e.currentTarget.value)} onBlur={(e) => typed != null && save(e.currentTarget.value)} /></label>
            {ratingEdits[p.id] != null && <button class="btn small" onClick={clear}>Use the calculated {r.calculated}</button>}</div>
        </section>
        <section>
          <h3>Contract</h3>
          {c ? <dl class="lines">
            <div><dt>Years left</dt><dd>{years(p, season)}</dd></div><div><dt>Signed through</dt><dd>{c.through}</dd></div>
            <div><dt>2026 cap hit</dt><dd>{money(c.cap2026)}</dd></div><div><dt>2027 cap hit</dt><dd>{c.through > season ? money(c.cap2027) : 'Not signed'}</dd></div>
            <div><dt>Average per year</dt><dd>{money(c.apy)}</dd></div><div><dt>Guaranteed</dt><dd>{money(c.guaranteed)}</dd></div>
          </dl> : <p>{NONE}</p>}
        </section>
        <section>
          <h3>Stats</h3>
          {p.stats.length ? (
            <div class="scroll-x" tabIndex={0} role="region" aria-label="NFL stats"><table>
              <thead><tr><th scope="col">Season</th><th scope="col">Games</th><th scope="col">Snaps</th>{cols.map(([l]) => <th scope="col" key={l}>{l}</th>)}</tr></thead>
              <tbody>{p.stats.map((s) => <tr key={s.y}><th scope="row">{s.y}<small>{s.team ?? ''}</small></th><td>{s.g}</td><td>{num('sn')(s)}</td>{cols.map(([l, f]) => <td key={l}>{f(s)}</td>)}</tr>)}</tbody>
              {p.career && <tfoot><tr><th scope="row">Career</th><td>–</td><td>–</td>{cols.map(([l, f]) => <td key={l}>{f(p.career)}</td>)}</tr></tfoot>}
            </table></div>
          ) : <p>{NONE}</p>}
          <p class="sub">{GROUP[p.position] === 'OL' ? 'The two line stats are for the whole team’s blocking. Career totals are not available for blockers.' : GROUP[p.position] === 'LS' ? 'No stats are kept for long snappers beyond games played.' : 'Regular season. A dash means the source has no figure.'}</p>
        </section>
        <section><h3>Honors, 2023 to 2025</h3>{p.honors.length ? <ul class="bullets">{p.honors.map((h) => <li key={h.y}>{HONOR[h.h]} {h.y}{h.st && ' (special teams)'}</li>)}</ul> : <p>None.</p>}<p class="sub">2026 teams have not been announced.</p></section>
        <section><h3>Background</h3><p>{p.college ?? 'College not available'}, {p.pick ? `drafted ${p.pick} overall` : 'undrafted'}.</p></section>
        <section><h3>Sources</h3><p>{data.players.sources.map((s, i) => <>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noreferrer">{s.name}</a></>)}. Updated {date(data.players.lastUpdated)}.</p></section>
      </div>
    </dialog>
  );
}
