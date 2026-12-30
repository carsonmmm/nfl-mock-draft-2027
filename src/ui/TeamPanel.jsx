import { POSITIONS } from '../engine/board.js';
import { needsNow } from '../engine/ai.js';
import { TeamMark } from './parts.jsx';
import { plural } from './format.js';

const GM = {
  tradeDown: 'Trading down', tradeUp: 'Trading up', qbReach: 'Drafting quarterbacks early', traits: 'Athletic traits over production',
  bpa: 'Best player over need', premium: 'Premium positions', dealing: 'Trading veterans and future picks',
};
const level = (n) => (n >= 7 ? 'High' : n >= 4 ? 'Medium' : 'Low');

export function TeamPanel({ app, id, onTeam, byId, onOpen }) {
  const { teamById, draft, data, gmEdits, setGmEdits } = app;
  const team = teamById.get(id), season = data.meta.season ?? data.schedule.season;
  const mine = draft.slots.map((s, i) => ({ s, p: i < draft.picks.length ? byId.get(draft.picks[i].prospect) : null })).filter((x) => x.s.owner === id);
  const made = mine.filter((x) => x.p), left = mine.filter((x) => !x.p);
  const needs = needsNow(team, made.map((x) => ({ position: x.p.position, round: x.s.round })));
  const top = POSITIONS.filter((p) => !['K', 'P', 'LS'].includes(p) || needs[p] >= 4).sort((a, b) => needs[b] - needs[a]);
  const edit = (key, value) => { const n = Math.round(value); if (n >= 0 && n <= 10) setGmEdits((all) => ({ ...all, [id]: { ...all[id], [key]: n } })); };
  const sorted = [...teamById.values()].sort((a, b) => a.name.localeCompare(b.name));

  const next = draft.later.filter((s) => s.owner === id && s.season);
  return (
    <div class="tp">
      <div class="tp-head"><TeamMark team={team} /><select aria-label="Team" value={id} onChange={(e) => onTeam(e.currentTarget.value)}>{sorted.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <section><h2>Needs</h2>
        <ul class="needs">{top.map((p) => (
          <li key={p}><strong>{p}</strong><span class="bar" aria-hidden="true"><i style={{ width: needs[p] * 10 + '%' }} /></span><span>{level(needs[p])}</span></li>
        ))}</ul>
        {team.needsWhy && <details class="why"><summary>Why these needs</summary>
          <p class="sub">Before the draft, from current rosters and needs lists from the last month.</p>
          <dl>{POSITIONS.filter((p) => team.needs[p] >= 5 && team.needsWhy[p]).sort((a, b) => team.needs[b] - team.needs[a]).map((p) => <div key={p}><dt>{p}</dt><dd>{team.needsWhy[p]}.</dd></div>)}</dl>
        </details>}
      </section>
      <section><h2>Picks made</h2>
        {made.length ? <ul class="plain">{made.map(({ s, p }) => <li key={s.id}><span class="num">{s.overall}</span><button class="link" onClick={() => onOpen(p.id)}>{p.name}</button><small>{p.position}, {p.school}</small></li>)}</ul> : <p class="sub">None yet.</p>}
      </section>
      <section><h2>Remaining picks</h2>
        <p>{left.length ? left.map((x) => `${x.s.overall} (round ${x.s.round})`).join(', ') : 'None in this draft.'}</p>
        {next.length > 0 && <p class="sub">{next[0].season}: {next.map((s) => `round ${s.round}${s.original !== id ? ` (${s.original})` : ''}`).join(', ')}</p>}
      </section>
      <section><h2>Depth chart</h2>
        <dl class="depth">{POSITIONS.map((pos) => (
          <div key={pos}><dt>{pos}</dt><dd>
            {team.depth[pos].map((x) => <span key={x.name} class={x.out ? 'hurt' : ''}>{x.acquired ? <strong>{x.name}</strong> : x.name}{x.acquired && <> <span class="tag">Traded for</span></>}{x.out && <small> injured reserve</small>}{x.through === season && <small> contract ends {season}</small>}</span>)}
            {made.filter((x) => x.p.position === pos).map((x) => <span key={x.p.id}><strong>{x.p.name}</strong> <span class="tag">Drafted</span></span>)}
            {!team.depth[pos].length && <span class="none">Not available</span>}
          </dd></div>
        ))}</dl>
      </section>
      <section><h2>General manager: {team.gm.name}</h2>
        <p class="sub">{team.tendencies.note}</p>
        <div class="gm">{Object.entries(GM).map(([k, label]) => (
          <label key={k}><span>{label}</span><input type="number" min="0" max="10" step="1" aria-label={label} value={team.tendencies[k]} onInput={(e) => e.currentTarget.value !== '' && edit(k, Number(e.currentTarget.value))} onBlur={(e) => { e.currentTarget.value = team.tendencies[k]; }} /></label>
        ))}</div>
        <p class="sub">0 to 10, where 5 is average. Athletic traits count only once test results exist. {gmEdits[id] && <button class="link" onClick={() => setGmEdits(({ [id]: _, ...rest }) => rest)}>Undo my {plural(Object.keys(gmEdits[id]).length, 'change')}</button>}</p>
      </section>
    </div>
  );
}
