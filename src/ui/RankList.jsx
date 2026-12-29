import { useState } from 'preact/hooks';

/** An ordered list of players. Drag a row, or use the arrow buttons. */
export function RankList({ ids, byId, gone, onChange, onOpen, onDraft, empty }) {
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const move = (from, to) => { const next = [...ids]; next.splice(to, 0, ...next.splice(from, 1)); onChange(next); };
  if (!ids.length) return <p class="sub">{empty}</p>;
  return (
    <ol class="ranklist">
      {ids.map((id, i) => {
        const p = byId.get(id), out = gone?.has(id);
        return (
          <li key={id} draggable class={`${out ? 'out' : ''}${over === i && drag !== i ? (drag < i ? ' below' : ' above') : ''}`}
            onDragStart={(e) => { e.dataTransfer.setData('text/plain', id); setDrag(i); }} onDragEnd={() => { setDrag(null); setOver(null); }}
            onDragOver={(e) => { if (drag != null) { e.preventDefault(); setOver(i); } }} onDrop={(e) => { e.preventDefault(); if (drag != null && drag !== i) move(drag, i); setDrag(null); setOver(null); }}>
            <span class="num">{i + 1}</span>
            <span class="rl-who"><button class="link" onClick={() => onOpen(id)}>{p.name}</button><small>{p.position}, {p.rank ? `ranked ${p.rank}` : 'not ranked'}{out && ', drafted'}</small></span>
            {onDraft && <button class="btn small primary" aria-label={`Draft ${p.name}`} onClick={() => onDraft(id)}>Draft</button>}
            <button class="btn small" aria-label={`Move ${p.name} up`} disabled={!i} onClick={() => move(i, i - 1)}>↑</button>
            <button class="btn small" aria-label={`Move ${p.name} down`} disabled={i === ids.length - 1} onClick={() => move(i, i + 1)}>↓</button>
            <button class="btn small" aria-label={`Remove ${p.name}`} onClick={() => onChange(ids.filter((x) => x !== id))}>×</button>
          </li>
        );
      })}
    </ol>
  );
}
