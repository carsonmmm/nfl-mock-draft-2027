import { countPicks } from '../engine/scenario.js';
import { TeamMark } from './parts.jsx';
import { plural } from './format.js';

function Choice({ team, note, on, projected, disabled, onClick }) {
  return (
    <button class="choice" aria-pressed={on} data-projected={projected || undefined} disabled={disabled} onClick={onClick}>
      <TeamMark team={team} /><span>{team.nickname}</span>{note && <small>{note}</small>}
    </button>
  );
}

export function OrderEditor({ app }) {
  const { data, scenario, setScenario, teamById, order } = app;
  const left = data.schedule.games.filter((g) => g.type === 'REG' && g.homeScore == null);
  const weeks = [...new Set(left.map((g) => g.week))];
  const playoffPicks = order.bracket.filter((m) => m.source === 'pick').length;
  const made = countPicks(data.schedule.games, scenario.games) + playoffPicks;

  const toggle = (part, key, value) => setScenario((s) => {
    const next = { ...s[part] };
    if (next[key] === value) delete next[key]; else next[key] = value;
    return { ...s, [part]: next };
  });
  const rounds = [...new Set(order.bracket.map((m) => m.roundName))];

  return (
    <section class="editor" aria-labelledby="ed-h">
      <div class="ed-head">
        <div>
          <h2 id="ed-h">Choose winners</h2>
          <p class="sub" aria-live="polite">{made ? `${plural(made, 'winner')} chosen` : 'The order updates as you choose. Select again to undo.'}</p>
        </div>
        <button class="btn" disabled={!Object.keys(scenario.games).length && !Object.keys(scenario.playoffs).length} onClick={() => setScenario({ games: {}, playoffs: {} })}>Reset to current standings</button>
      </div>
      {weeks.map((w) => {
        const games = left.filter((g) => g.week === w);
        const done = countPicks(games, scenario.games);
        return (
          <details key={w} open={w === weeks[0]}>
            <summary><h3>Week {w}</h3><span>{done} of {games.length} chosen</span></summary>
            <ul class="games">
              {games.map((g) => (
                <li key={g.id}><div class="game" role="group" aria-label={`${teamById.get(g.away).nickname} at ${teamById.get(g.home).nickname}`}>
                  <Choice team={teamById.get(g.away)} on={scenario.games[g.id] === g.away} onClick={() => toggle('games', g.id, g.away)} />
                  <button class="choice tie-btn" aria-pressed={scenario.games[g.id] === 'TIE'} onClick={() => toggle('games', g.id, 'TIE')}>Tie</button>
                  <Choice team={teamById.get(g.home)} on={scenario.games[g.id] === g.home} onClick={() => toggle('games', g.id, g.home)} />
                </div></li>
              ))}
            </ul>
          </details>
        );
      })}
      <details open={!weeks.length}>
        <summary><h3>Playoffs</h3><span>{playoffPicks ? plural(playoffPicks, 'winner') + ' chosen' : 'Projected field'}</span></summary>
        <p class="hint">An outlined team is the projected winner: the better record, or the better seed when records match. Your choice is filled in.</p>
        {rounds.map((name) => (
          <div key={name} class="po-round">
            <h4>{name}</h4>
            <ul class="games two">
              {order.bracket.filter((m) => m.roundName === name).map((m) => (
                <li key={m.key}><div class="game" role="group" aria-label={`${m.conference ?? ''} ${name}: ${teamById.get(m.away).nickname} against ${teamById.get(m.home).nickname}`}>
                  {[[m.away, m.awaySeed], [m.home, m.homeSeed]].map(([id, seed]) => (
                    <Choice key={id} team={teamById.get(id)} note={`${m.conference ?? teamById.get(id).conference} ${seed}`} disabled={m.source === 'result'}
                      on={m.source !== 'projected' && m.winner === id} projected={m.source === 'projected' && m.winner === id} onClick={() => toggle('playoffs', m.key, id)} />
                  ))}
                </div></li>
              ))}
            </ul>
          </div>
        ))}
      </details>
      <p class="foot">Chosen winners have no score, so tiebreakers that use points count real games only.</p>
    </section>
  );
}
