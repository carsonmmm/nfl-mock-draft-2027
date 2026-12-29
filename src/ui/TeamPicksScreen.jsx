import { useState } from 'preact/hooks';
import { PickDetails, TeamMark } from './parts.jsx';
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
    </div>
  );
}
