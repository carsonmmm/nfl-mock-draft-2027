import { useState } from 'preact/hooks';
import { isMine } from '../engine/draft.js';
import { Segmented, TeamMark } from './parts.jsx';

export function DraftBoard({ draft, byId, teamById, onOpen, grades }) {
  const [by, setBy] = useState('round');
  const [round, setRound] = useState(1);
  const [one, setOne] = useState(draft.config.teams[0] ?? draft.slots[0].owner);
  const now = draft.picks.length, long = draft.config.rounds > 10;
  const Row = ({ s, i }) => {
    const p = i < now && byId.get(draft.picks[i].prospect), t = teamById.get(s.owner);
    return (
      <li class={`${grades ? 'graded' : ''}${i === now ? ' now' : ''}`} data-mine={isMine(draft, s) || undefined}>
        <span class="num">{s.overall}</span><TeamMark team={t} />
        <span class="b-team">{by === 'round' ? t.nickname : `Round ${s.round}`}{isMine(draft, s) && by === 'round' && <small> You</small>}</span>
        {p ? <span class="b-who"><button class="link" onClick={() => onOpen(p.id)}>{p.name}</button><small> {p.position}, {p.school} · ranked {p.rank ?? '–'}</small></span> : <span class="b-who sub">{i === now ? 'On the clock' : s.label ?? ''}</span>}
        {grades?.[i] && <strong class="g">{grades[i]}</strong>}
      </li>
    );
  };
  const all = draft.slots.map((s, i) => ({ s, i }));
  return (
    <>
      <div class="dr-filters">
        <Segmented label="Group picks" options={[['round', 'By round'], ['team', 'By team']]} value={by} onChange={setBy} />
        {by === 'round' && long && <label class="field-row">Round <select value={round} onChange={(e) => setRound(Number(e.currentTarget.value))}>{Array.from({ length: draft.config.rounds }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>}
        {by === 'team' && long && <label class="field-row">Team <select value={one} onChange={(e) => setOne(e.currentTarget.value)}>{[...teamById.values()].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
        {by === 'round' && !long && draft.config.rounds > 1 && <Segmented label="Round" options={Array.from({ length: draft.config.rounds }, (_, i) => [i + 1, `Round ${i + 1}`])} value={round} onChange={setRound} />}
      </div>
      <div class="dr-scroll">
        {by === 'round' ? <ol class="b-list two">{all.filter((x) => x.s.round === round).map((x) => <Row key={x.s.id} {...x} />)}</ol> : (
          <div class={long ? 'b-teams one' : 'b-teams'}>
            {[...teamById.values()].filter((t) => !long || t.id === one).sort((a, b) => draft.config.teams.includes(b.id) - draft.config.teams.includes(a.id) || a.name.localeCompare(b.name)).map((t) => {
              const list = all.filter((x) => x.s.owner === t.id);
              return <section key={t.id}><h3>{t.name}</h3>{list.length ? <ol class="b-list">{list.map((x) => <Row key={x.s.id} {...x} />)}</ol> : <p class="sub">No picks in these rounds.</p>}</section>;
            })}
          </div>
        )}
      </div>
    </>
  );
}
