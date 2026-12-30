import { useMemo, useState } from 'preact/hooks';
import { draftCapital, spotByWeek } from '../engine/trends.js';
import { Columns, DataTable, RankLine } from './charts.jsx';
import { PickDetails, Segmented, TeamMark } from './parts.jsx';
import { plural } from './format.js';

function PickList({ slots, teamById, empty, describe }) {
  if (!slots.length) return <p class="sub">{empty}</p>;
  return (
    <ul class="pick-list">
      {slots.map((s) => (
        <li key={s.id}>
          <details>
            <summary><strong>Round {s.round}</strong><span>{describe(s)}</span>{s.label && <span class="tag">{s.label}</span>}{s.condition && <span class="tag">Conditional</span>}{s.status === 'review' && <span class="tag warn">Needs review</span>}</summary>
            <PickDetails slot={s} teamById={teamById} />
          </details>
        </li>
      ))}
    </ul>
  );
}

function DraftValue({ app, id, onChoose }) {
  const { data, slots, teamById, charts } = app, [chartId, setChart] = useState('modern'), chart = charts.find((c) => c.id === chartId);
  const list = useMemo(() => draftCapital(data.teams.teams, slots, chart), [data.teams, slots, chart]), items = list.map((t) => ({ id: t.team, short: t.team, name: teamById.get(t.team).name, value: t.value, note: plural(t.picks, 'pick') }));
  return (
    <section class="card">
      <div class="chart-head"><div><h2>Draft value by team</h2><p class="sub">All {data.meta.draftYear} picks each team holds, added up. The {teamById.get(id).nickname} rank {list.findIndex((t) => t.team === id) + 1} of 32.</p></div>
        <Segmented label="Value chart" value={chartId} onChange={setChart} options={charts.map((c) => [c.id, c.name])} /></div>
      <Columns items={items} chosen={id} onChoose={onChoose} unit="points" name="Draft value by team. Choose a team to see its picks." />
      <p class="sub">{chart.about}. Select a column to see that team.</p>
      <DataTable head={['Team', 'Points', 'Picks']} rows={list.map((t) => [teamById.get(t.team).name, Math.round(t.value).toLocaleString('en-US'), t.picks])} />
    </section>
  );
}

function SpotByWeek({ app, id }) {
  const { data, slots, teamById } = app, nick = teamById.get(id).nickname, weeks = useMemo(() => spotByWeek(data.teams.teams, data.schedule.games), [data.teams, data.schedule]);
  const owner = slots.find((s) => s.round === 1 && s.kind === 'regular' && s.original === id)?.owner;
  if (weeks.length < 2) return null;
  const points = weeks.map((w) => ({ label: w.label, short: w.label.replace('Week ', 'W'), value: w.spots.get(id) }));
  return (
    <section class="card">
      <div class="chart-head"><div><h2>First-round spot by week</h2><p class="sub">Where the {nick}’ own first-round pick would have landed if the season had ended after each week. Pick 1 is at the top.{owner && owner !== id && ` The ${teamById.get(owner).nickname} hold this pick now.`}</p></div></div>
      <RankLine points={points} ticks={[1, 8, 16, 24, 32]} valueName="Pick" name={`First-round spot of the ${nick} by week`} />
      <DataTable head={['After', 'Pick']} rows={points.map((p) => [p.label, p.value])} />
    </section>
  );
}

export function TeamPicksScreen({ app }) {
  const { data, slots, teamById } = app;
  const [id, setId] = useState('NYJ');
  const team = teamById.get(id);
  const year = data.meta.draftYear;
  const nextYear = data.picks.picks.filter((p) => p.season === year + 1).map((p) => ({ ...p, kind: 'regular', label: null, condition: null }));
  const from = (s) => (s.original === s.owner ? 'own pick' : `from ${teamById.get(s.original).nickname}`);
  const to = (s) => `now held by ${teamById.get(s.owner).nickname}`;
  const open = data.picks.openConditions.filter((c) => c.id.split('-').includes(id));
  const block = (season, list, describe) => {
    const held = list.filter((s) => s.owner === id), gone = list.filter((s) => s.original === id && s.owner !== id);
    return (
      <section class="card">
        <h2>{season} <small>{plural(held.length, 'pick')}</small></h2>
        <PickList slots={held} teamById={teamById} describe={describe} empty="No picks." />
        <h3>Traded away</h3>
        <PickList slots={gone} teamById={teamById} describe={to} empty="None." />
      </section>
    );
  };
  return (
    <div class="page">
      <div class="page-head">
        <h1><TeamMark team={team} />{team.name}</h1>
        <label class="field">Team
          <select value={id} onChange={(e) => setId(e.currentTarget.value)}>
            {[...teamById.values()].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>
      {open.map((c) => <p key={c.id} class="notice"><strong>Open condition:</strong> {c.text}</p>)}
      <div class="split">
        {block(year, slots, (s) => (s.kind === 'regular' ? `No. ${s.overall}, ${from(s)}` : `No. ${s.overall}`))}
        {block(year + 1, nextYear, from)}
      </div>
      <DraftValue app={app} id={id} onChoose={setId} />
      <SpotByWeek app={app} id={id} />
    </div>
  );
}
