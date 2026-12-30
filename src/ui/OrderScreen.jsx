import { Fragment } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { OrderEditor } from './OrderEditor.jsx';
import { PickDetails, Segmented, TeamMark } from './parts.jsx';
import { Odds } from './Odds.jsx';
import { pct3, record } from './format.js';

const RANGE = { 'Missed playoffs': '1–18', 'Wild card loser': '19–24', 'Divisional loser': '25–28', 'Conference championship loser': '29–30' };
const HEADING = {
  'Missed playoffs': 'Non-playoff teams', 'Wild card loser': 'Wild card losers', 'Divisional loser': 'Divisional round losers',
  'Conference championship loser': 'Conference championship losers', 'Super Bowl loser': 'Super Bowl loser', 'Super Bowl winner': 'Super Bowl winner',
};

function Move({ by }) {
  if (!by) return <span />;
  return <span class={`move ${by > 0 ? 'up' : 'down'}`} aria-label={`${by > 0 ? 'Up' : 'Down'} ${Math.abs(by)} from current standings`}>{by > 0 ? '▲' : '▼'}{Math.abs(by)}</span>;
}

function Row({ slot, info, move, open, onToggle, teamById }) {
  const owner = teamById.get(slot.owner), original = teamById.get(slot.original);
  const traded = slot.owner !== slot.original;
  const id = `d-${slot.id}`;
  return (
    <li class="row" style={{ '--c1': owner.colors.primary, '--c2': owner.colors.secondary }}>
      <button class="row-main" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span class="num">{slot.overall}</span>
        <TeamMark team={owner} />
        <span class="who">
          <span class="team"><span class="full">{owner.name}</span><span class="short">{owner.nickname}</span></span>
          <span class="tags">
            {traded && <span>from {original.nickname}</span>}
            {slot.label && <span class="tag">{slot.label}</span>}
            {slot.condition && <span class="tag">Conditional</span>}
            {slot.status === 'review' && <span class="tag warn">Needs review</span>}
          </span>
        </span>
        <Move by={move} />
        {slot.kind === 'regular'
          ? <><span class="stat">{record(info.record)}</span><span class="stat sos">{pct3(info.sos)}</span></>
          : <><span class="stat" /><span class="stat sos" /></>}
      </button>
      {open && (
        <div id={id}>
          <PickDetails slot={slot} teamById={teamById} />
          {slot.kind === 'regular' && info.tiebreak && (
            <p class="details tie"><strong>Tie broken by {info.tiebreak}.</strong> {slot.round > 1 && 'Tied teams swap places each round.'}</p>
          )}
        </div>
      )}
    </li>
  );
}

export function OrderScreen({ app }) {
  const { order, current, slots, teamById, settings, setSettings, scenario } = app;
  const [round, setRound] = useState(1);
  const [open, setOpen] = useState(null);
  const [view, setView] = useState('now');
  const [pane, setPane] = useState('order');
  const info = useMemo(() => new Map(order.first.map((x) => [x.team, x])), [order]);
  const shown = slots.filter((s) => s.round === round);
  const edited = Object.keys(scenario.games).length + Object.keys(scenario.playoffs).length > 0;
  const canPlay = order.status !== 'final', odds = canPlay && view === 'odds';
  let heading = null;

  return (
    <div class="order" data-pane={pane}>
      <div class="pane-switch">
        <Segmented label="View" value={pane} onChange={setPane} options={[['order', 'Order'], ['editor', 'Choose winners']]} />
      </div>
      <section class="board" aria-labelledby="order-h">
        <div class="board-head">
          <h1 id="order-h">Draft order <span class="tag">{order.status === 'final' ? 'Final' : 'Projected'}</span></h1>
          <p class="sub">{odds ? `The rest of the season, simulated 2,000 times${edited ? ' with the winners you chose' : ''}.` : edited ? 'Based on results so far plus the winners you chose.' : order.status === 'final' ? 'Based on final results.' : 'If the season ended today. Playoff games go to the team with the better record.'}</p>
        </div>
        {canPlay && <div class="controls"><Segmented label="Show" value={view} onChange={setView} options={[['now', 'Current order'], ['odds', 'Odds']]} /></div>}
        {odds ? <Odds app={app} /> : <>
        <div class="controls">
          <Segmented label="Round" value={round} onChange={(r) => { setRound(r); setOpen(null); }} options={[1, 2, 3, 4, 5, 6, 7].map((r) => [r, r === 1 ? 'Round 1' : r])} />
          <label class="check"><input type="checkbox" checked={settings.comp} onChange={(e) => setSettings({ ...settings, comp: e.currentTarget.checked })} /> Compensatory picks</label>
        </div>
        <div class="cols" aria-hidden="true"><span>Pick</span><span>Team</span><span class="stat">Record</span><span class="stat sos">Sched.</span></div>
        <ol class="rows">
          {shown.map((slot, i) => {
            const x = info.get(slot.original);
            const next = slot.kind !== 'regular' ? 'Compensatory picks' : round === 1 ? HEADING[x.group] : null;
            const show = next && next !== heading;
            if (show) heading = next;
            const move = edited && slot.kind === 'regular' ? current.rounds[round].indexOf(slot.original) - i : 0;
            return (
              <Fragment key={slot.id}>
                {show && <li class="divider">{next}{slot.kind === 'regular' && RANGE[x.group] && <span>Picks {RANGE[x.group]}</span>}</li>}
                <Row slot={slot} info={x} move={move} open={open === slot.id} onToggle={() => setOpen(open === slot.id ? null : slot.id)} teamById={teamById} />
              </Fragment>
            );
          })}
        </ol>
        <p class="foot">Sched. is strength of schedule: the combined winning percentage of all 17 opponents. When records match, the easier schedule picks first.</p>
        </>}
      </section>
      <OrderEditor app={app} />
    </div>
  );
}
