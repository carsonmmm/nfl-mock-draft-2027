import { useEffect, useState } from 'preact/hooks';
import { createOdds, percent } from '../engine/odds.js';
import { applyPicks } from '../engine/scenario.js';
import { Segmented, TeamMark } from './parts.jsx';

const RUNS = 2000, STEP = 40; // small steps keep the page responsive
let last = null; // the newest result, so coming back to this screen does not start over

/** { odds, busy }. Older odds stay up while new ones are worked out. */
function useOdds({ data, scenario }) {
  const same = last && last.teams === data.teams && last.schedule === data.schedule && last.picks === data.picks && last.scenario === scenario;
  const [odds, setOdds] = useState(same ? last.odds : null), [busy, setBusy] = useState(!same);
  useEffect(() => {
    if (same) { setOdds(last.odds); setBusy(false); return undefined; }
    setBusy(true);
    const work = createOdds({ teams: data.teams.teams, games: applyPicks(data.schedule.games, scenario.games), playoffPicks: scenario.playoffs, picks: data.picks, season: data.meta.draftYear });
    let done = 0, timer = setTimeout(function next() {
      work.step(STEP); done += STEP;
      if (done < RUNS) { timer = setTimeout(next); return; }
      const result = work.read();
      last = { teams: data.teams, schedule: data.schedule, picks: data.picks, scenario, odds: result };
      setOdds(result); setBusy(false);
    });
    return () => clearTimeout(timer);
  }, [data.teams, data.schedule, data.picks, scenario]);
  return { odds, busy };
}

const Chance = ({ x }) => <td class={x > 0 ? 'p' : 'none'} style={{ '--p': x }}>{x > 0 ? percent(x) : <><span aria-hidden="true">–</span><span class="sr">Never</span></>}</td>;

export function Odds({ app }) {
  const { teamById } = app, { odds, busy } = useOdds(app), [by, setBy] = useState('pick');
  const nick = (id) => teamById.get(id).nickname;
  const teams = odds?.byTeam.filter((t) => t.top10 > 0).sort((a, b) => b.first - a.first || b.top5 - a.top5 || b.top10 - a.top10);
  return (
    <>
      <div class="controls"><Segmented label="Odds for" value={by} onChange={setBy} options={[['pick', 'Each first-round pick'], ['team', 'Each team']]} /></div>
      <p class="sr" role="status">{busy ? 'Working out the odds' : 'Odds are up to date'}</p>
      {!odds && <p class="sub">Working out the odds…</p>}
      {odds && by === 'pick' && (
        <table class="odds" aria-busy={busy ? 'true' : 'false'}>
          <thead><tr><th scope="col">Pick</th><th scope="col">No. 1</th><th scope="col">Top 5</th><th scope="col">Top 10</th><th scope="col">Playoffs</th><th scope="col">Likely spot</th></tr></thead>
          <tbody>{odds.byPick.map((p) => {
            const owners = Object.entries(p.owners).sort((a, b) => b[1] - a[1]), owner = owners[0]?.[0] ?? p.original;
            return (
              <tr key={p.original}>
                <th scope="row"><div><TeamMark team={teamById.get(owner)} /><span><span class="name">{nick(owner)}</span>{owner !== p.original && <small> from {nick(p.original)}</small>}
                  {owners.length > 1 && <small> ({owners.map(([t, x]) => `${nick(t)} ${percent(x)}`).join(', ')})</small>}</span></div></th>
                <Chance x={p.first} /><Chance x={p.top5} /><Chance x={p.top10} /><td class={p.playoffs > 0 ? '' : 'none'}>{percent(p.playoffs)}</td><td>{p.from === p.to ? p.from : `${p.from}–${p.to}`}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      {odds && by === 'team' && (
        <table class="odds" aria-busy={busy ? 'true' : 'false'}>
          <thead><tr><th scope="col">Team</th><th scope="col">Holds No. 1</th><th scope="col">Holds a top-5 pick</th><th scope="col">Holds a top-10 pick</th></tr></thead>
          <tbody>{teams.map((t) => <tr key={t.team}><th scope="row"><div><TeamMark team={teamById.get(t.team)} /><span class="name">{teamById.get(t.team).name}</span></div></th><Chance x={t.first} /><Chance x={t.top5} /><Chance x={t.top10} /></tr>)}</tbody>
        </table>
      )}
      {odds && <p class="foot">{by === 'pick' ? 'Playoffs is the chance that the team the pick came from makes the playoffs. The pick lands in its likely spot in about 8 of 10 runs. ' : 'This counts every first-round pick a team holds, including picks from trades. Teams not listed never had a top-10 pick. '}
        Team strength comes from this season's scores, adjusted for opponents. Injuries and rested starters are not included. A dash means it never happened in {odds.runs.toLocaleString('en-US')} runs.</p>}
    </>
  );
}
