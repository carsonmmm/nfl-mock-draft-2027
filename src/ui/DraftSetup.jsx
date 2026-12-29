import { useState } from 'preact/hooks';
import { createDraft, futurePicks, pickSeconds, TIMERS, fitsData } from '../engine/draft.js';
import { hash } from '../engine/ai.js';
import { createFantasy } from '../engine/fantasy.js';
import { FREQUENCY } from '../engine/trades.js';
import { plural } from './format.js';
import { Segmented, TeamMark } from './parts.jsx';

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const SPEEDS = { slow: 'Slow', normal: 'Normal', fast: 'Fast', instant: 'Instant' };
const order = ['AFC East', 'AFC North', 'AFC South', 'AFC West', 'NFC East', 'NFC North', 'NFC South', 'NFC West'];

export const DraftSetup = ({ app }) => (app.options.mode === 'fantasy' ? <FantasySetup app={app} /> : <RealSetup app={app} />);

function RealSetup({ app }) {
  const { teamById, slots, options, setOptions, setDraft, setStartPaused, charts, data } = app;
  const set = (patch) => setOptions((o) => ({ ...o, ...patch }));
  const mine = options.teams.filter((t) => teamById.has(t));
  const held = slots.filter((s) => s.round <= options.rounds && mine.includes(s.owner));
  const rounds = Array.from({ length: options.rounds }, (_, i) => i + 1);
  const start = (paused) => { setStartPaused(paused); setDraft({ ...createDraft({ slots, future: futurePicks(data.picks, data.meta.draftYear + 1), seed: crypto.getRandomValues(new Uint32Array(1))[0], config: { teams: mine, rounds: options.rounds, trades: options.trades, chart: options.chart } }), id: newId() }); };

  return (
    <div class="page setup">
      <ModeHead app={app} />
      <TeamPicker app={app} mine={mine} onChange={(teams) => set({ teams })} />
      <section class="card opts">
        <div><h3 id="o-r">Rounds</h3><Segmented label="Rounds" options={[1, 2, 3, 4, 5, 6, 7].map((n) => [n, String(n)])} value={options.rounds} onChange={(v) => set({ rounds: v })} /></div>
        <div><h3>Pick timer</h3><Segmented label="Pick timer" options={['realistic', '30', '60', '120', 'off'].map((k) => [k, TIMERS[k]])} value={options.timer} onChange={(v) => set({ timer: v })} />
          <p class="sub">{options.timer === 'realistic'
            ? `Minutes per pick by round: ${rounds.map((r) => pickSeconds('realistic', r) / 60).join(', ')}. These are the 2026 limits; the NFL has not published 2027 limits.`
            : options.timer === 'off' ? 'Take as long as you like.' : 'If time runs out, the top available player in your queue is drafted.'}</p></div>
        <div><h3>AI speed</h3><Segmented label="AI speed" options={Object.entries(SPEEDS)} value={options.speed} onChange={(v) => set({ speed: v })} /></div>
        <div><h3>AI trades</h3><Segmented label="AI trades" options={[['off', 'Off'], ...Object.entries(FREQUENCY)]} value={options.trades} onChange={(v) => set({ trades: v })} />
          <p class="sub">{options.trades === 'off' ? 'No trades of any kind, including yours.' : 'How often AI teams trade with each other and bring offers to you. You can always propose your own.'}</p></div>
        {options.trades !== 'off' && <div><h3>Pick value chart</h3><Segmented label="Pick value chart" options={charts.map((c) => [c.id, c.name])} value={options.chart} onChange={(v) => set({ chart: v })} />
          <p class="sub">{charts.find((c) => c.id === options.chart).about}. AI teams use it too.</p></div>}
        <div><h3>Pick analysis</h3><Segmented label="Pick analysis" options={[['each', 'After each pick'], ['end', 'At the end']]} value={options.analysis} onChange={(v) => set({ analysis: v })} /></div>
        <div><h3>Slide alerts</h3><label class="check"><input type="checkbox" checked={options.alerts} onChange={(e) => set({ alerts: e.currentTarget.checked })} />Tell me when a highly ranked prospect is still available well past his rank</label></div>
      </section>
      <div class="start">
        <button class="btn primary" disabled={!mine.length} onClick={() => start(false)}>Start draft</button>
        {options.trades !== 'off' && <button class="btn" disabled={!mine.length} onClick={() => start(true)}>Trade before the draft</button>}
        <p class="sub">{mine.length ? `You hold ${plural(held.length, 'pick')}${held.length ? `: ${held.slice(0, 12).map((s) => s.overall).join(', ')}${held.length > 12 ? ' and more' : ''}` : ''}.` : 'Choose at least one team.'}</p>
      </div>
      <History app={app} />
    </div>
  );
}

function ModeHead({ app }) {
  const { options, setOptions } = app, fantasy = options.mode === 'fantasy';
  return (
    <div class="page-head"><div><h1>Mock draft</h1><p class="sub">{fantasy ? 'Every NFL player goes into one pool, and all 32 teams rebuild from nothing.' : 'Uses the current draft order, including any winners you chose on the Draft order screen.'}</p></div>
      <Segmented label="Draft type" options={[['real', '2027 NFL Draft'], ['fantasy', 'Fantasy Draft']]} value={options.mode} onChange={(mode) => setOptions((o) => ({ ...o, mode }))} /></div>
  );
}

function TeamPicker({ app, mine, onChange }) {
  const { teamById } = app, all = [...teamById.keys()];
  const toggle = (id) => onChange(mine.includes(id) ? mine.filter((t) => t !== id) : [...mine, id]);
  return (
      <section class="card">
        <div class="page-head"><h2>Your teams</h2>
          <div class="actions"><button class="btn" onClick={() => onChange(all)}>All 32 teams</button><button class="btn" disabled={!mine.length} onClick={() => onChange([])}>Clear</button></div>
        </div>
        <div class="team-pick">
          {order.map((d) => (
            <fieldset key={d}><legend>{d}</legend>
              {all.map((id) => teamById.get(id)).filter((t) => t.division === d).map((t) => (
                <label class="check" key={t.id}><input type="checkbox" aria-label={t.name} checked={mine.includes(t.id)} onChange={() => toggle(t.id)} /><TeamMark team={t} />{t.nickname}</label>
              ))}
            </fieldset>
          ))}
        </div>
      </section>
  );
}

function FantasySetup({ app }) {
  const { teamById, fantasy: f, setFantasy, options, setOptions, setDraft, setStartPaused, order } = app;
  const set = (patch) => setFantasy((o) => ({ ...f, ...o, ...patch })), opt = (patch) => setOptions((o) => ({ ...o, ...patch }));
  const mine = f.teams.filter((t) => teamById.has(t)), current = order.rounds[1];
  const custom = f.custom?.length === 32 && f.custom.every((t) => teamById.has(t)) ? f.custom : current;
  const names = new Map([...teamById.values()].map((t) => [t.id, t]));
  const own = ![22, 53].includes(f.rounds), rounds = Math.min(53, Math.max(1, Math.round(f.rounds) || 1));
  const start = () => {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0], shuffled = [...teamById.keys()].map((t) => [hash(seed, 'order', t), t]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    setStartPaused(false);
    setDraft({ ...createFantasy({ order: f.order === 'random' ? shuffled : f.order === 'custom' ? custom : current, seed, config: { teams: mine, rounds, trades: options.trades, cap: f.cap, prospects: f.prospects && !f.cap } }), id: newId() });
  };
  const move = (i, j) => { const l = [...custom]; l.splice(j, 0, ...l.splice(i, 1)); set({ custom: l }); };
  return (
    <div class="page setup">
      <ModeHead app={app} />
      <TeamPicker app={app} mine={mine} onChange={(teams) => set({ teams })} />
      <section class="card opts">
        <div><h3>Rounds</h3><div class="controls"><Segmented label="Rounds" options={[[22, '22, starters'], [53, '53, full roster'], ['own', 'Custom']]} value={own ? 'own' : f.rounds} onChange={(v) => set({ rounds: v === 'own' ? 30 : v })} />
          {own && <input type="number" min="1" max="53" aria-label="Number of rounds" value={f.rounds} onChange={(e) => set({ rounds: Math.min(53, Math.max(1, Math.round(Number(e.currentTarget.value)) || 1)) })} />}</div>
          <p class="sub">{rounds < 22 ? 'Too few rounds for a full lineup.' : rounds < 25 ? 'No kickers, punters or long snappers.' : 'Every team must end with enough players at each position, including a kicker, punter and long snapper.'}</p></div>
        <div><h3>Draft order</h3><Segmented label="Draft order" options={[['current', 'Current draft order'], ['random', 'Random'], ['custom', 'Custom']]} value={f.order} onChange={(v) => set({ order: v })} />
          <p class="sub">Snake order: every even round runs backwards.</p></div>
        {f.order === 'custom' && (
          <div class="full"><h3>Your order</h3><div class="actions left"><button class="btn small" onClick={() => set({ custom: null })}>Reset to current order</button></div>
            <ol class="order-list">{custom.map((t, i) => (
              <li key={t}><span class="num">{i + 1}</span><TeamMark team={names.get(t)} /><span>{names.get(t).nickname}</span>
                <button class="btn small" aria-label={`Move ${names.get(t).nickname} up`} disabled={!i} onClick={() => move(i, i - 1)}>↑</button><button class="btn small" aria-label={`Move ${names.get(t).nickname} down`} disabled={i === 31} onClick={() => move(i, i + 1)}>↓</button>
                <button class="btn small" aria-label={`Move ${names.get(t).nickname} to first`} disabled={!i} onClick={() => move(i, 0)}>First</button></li>
            ))}</ol></div>
        )}
        <div><h3>Salary cap</h3><label class="check"><input type="checkbox" checked={f.cap} onChange={(e) => set({ cap: e.currentTarget.checked })} />Keep every team under the 2026 cap of $301.2M</label>
          <p class="sub">Uses each player’s real 2026 cap hit. Players with no known contract are left out.</p></div>
        <div><h3>2027 prospects</h3><label class="check"><input type="checkbox" checked={f.prospects && !f.cap} disabled={f.cap} onChange={(e) => set({ prospects: e.currentTarget.checked })} />Add 2027 prospects to the pool</label>
          <p class="sub">{f.cap ? 'Not available with the salary cap, because prospects have no contracts.' : 'Their ratings are a guide taken from consensus rank.'}</p></div>
        <div><h3>Pick timer</h3><Segmented label="Pick timer" options={['30', '60', '120', 'off'].map((k) => [k, TIMERS[k]])} value={options.timer === 'realistic' ? '120' : options.timer} onChange={(v) => opt({ timer: v })} /></div>
        <div><h3>AI speed</h3><Segmented label="AI speed" options={Object.entries(SPEEDS)} value={options.speed} onChange={(v) => opt({ speed: v })} /></div>
        <div><h3>AI trades</h3><Segmented label="AI trades" options={[['off', 'Off'], ...Object.entries(FREQUENCY)]} value={options.trades} onChange={(v) => opt({ trades: v })} />
          <p class="sub">{options.trades === 'off' ? 'No trades of any kind, including yours.' : 'You can trade draft slots and drafted players at any time.'}</p></div>
        <div><h3>Pick analysis</h3><Segmented label="Pick analysis" options={[['each', 'After each pick'], ['end', 'At the end']]} value={options.analysis} onChange={(v) => opt({ analysis: v })} /></div>
      </section>
      <div class="start">
        <button class="btn primary" disabled={!mine.length} onClick={start}>Start draft</button>
        <p class="sub">{mine.length ? `${plural(rounds * 32, 'pick')} in all, ${rounds} for each team.` : 'Choose at least one team.'}</p>
      </div>
      <History app={app} />
    </div>
  );
}

function History({ app }) {
  const { saved, setDraft, setStartPaused } = app;
  const [problem, setProblem] = useState(null);
  const open = (x) => {
    const d = saved.open(x.id);
    if (!d) return setProblem(`${x.name} could not be opened. Its saved copy is missing.`);
    if (!fitsData(d, app.ctxFor(d))) return setProblem(`${x.name} does not match the current data files, because a team, prospect or player in it is missing. Import the earlier files in Settings to open it.`);
    setStartPaused(true); setDraft(d);
  };
  return (
    <section class="card history"><h2>Saved drafts</h2>
      {problem && <p class="notice" role="status">{problem}</p>}
      {!saved.list.length ? <p class="sub">Finished drafts are saved here, and so is any draft you leave with Save and exit.</p> : (
        <ul class="files">{[...saved.list].sort((a, b) => b.updated.localeCompare(a.updated)).map((x) => (
          <li key={x.id}>
            <div><input class="name" aria-label={`Name of ${x.name}`} value={x.name} onChange={(e) => (e.currentTarget.value.trim() ? saved.rename(x.id, e.currentTarget.value.trim()) : (e.currentTarget.value = x.name))} />
              <p>{x.made === x.total ? 'Finished' : `${x.made} of ${x.total} picks made`}, {plural(x.rounds, 'round')}, saved {new Date(x.updated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p></div>
            <div class="actions"><button class="btn" aria-label={`${x.made === x.total ? 'See results of' : 'Resume'} ${x.name}`} onClick={() => open(x)}>{x.made === x.total ? 'See results' : 'Resume'}</button>
              <button class="btn" aria-label={`Delete ${x.name}`} onClick={() => confirm(`Delete ${x.name}? This cannot be undone.`) && saved.remove(x.id)}>Delete</button></div>
          </li>
        ))}</ul>
      )}
    </section>
  );
}
