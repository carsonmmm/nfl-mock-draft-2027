import { date } from './format.js';

export const TeamMark = ({ team }) => (
  <span class="mark" style={{ '--c1': team.colors.primary, '--c2': team.colors.secondary }} aria-hidden="true" />
);

export const Segmented = ({ label, options, value, onChange }) => (
  <div class="seg" role="group" aria-label={label}>
    {options.map(([v, text]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
  </div>
);

/** Ownership story of one pick: every trade, any condition, and any open question. */
export function PickDetails({ slot, teamById }) {
  const nick = (id) => teamById.get(id).nickname;
  return (
    <div class="details">
      {slot.history.length > 0 && (
        <ol class="chain">
          {slot.history.map((h, i) => (
            <li key={i}>
              <strong>{nick(h.from)} to {nick(h.to)}</strong>
              <span>{[h.detail, h.date && date(h.date)].filter(Boolean).join(', ')}</span>
              <small>Source: {h.source}</small>
            </li>
          ))}
        </ol>
      )}
      {!slot.history.length && slot.kind === 'regular' && <p>{nick(slot.original)} still own this pick.</p>}
      {slot.kind !== 'regular' && slot.status === 'projected' && <p>The NFL has not awarded this pick. It is an Over The Cap projection.</p>}
      {slot.condition && <p><strong>Condition:</strong> {slot.condition}</p>}
      {slot.note && <p><strong>{slot.status === 'review' ? 'Needs review:' : 'Note:'}</strong> {slot.note}</p>}
    </div>
  );
}
