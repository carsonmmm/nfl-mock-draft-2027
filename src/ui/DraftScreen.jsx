import { useEffect, useMemo, useState } from 'preact/hooks';
import { DraftSetup, newId } from './DraftSetup.jsx';
import { fitsData, onClock } from '../engine/draft.js';
import { Results } from './Results.jsx';
import { DraftRoom } from './DraftRoom.jsx';

/** Shows setup, or the room when a draft is under way that still fits the current data files. */
export function DraftScreen({ app }) {
  const { draft, ctxFor } = app;
  const usable = useMemo(() => fitsData(draft, ctxFor(draft)), [draft, ctxFor]);
  const done = usable && !onClock(draft);
  const [inRoom, setInRoom] = useState(false);
  // A finished draft goes straight into the saved list.
  useEffect(() => { 
    if (!done) setInRoom(false);
    else if (draft.id) app.saved.save(draft);
    else app.setDraft({ ...draft, id: newId() });
   }, [done, draft?.id]);
  if (!usable) return <DraftSetup app={app} />;
  return done && !inRoom ? <Results app={app} onRoom={() => setInRoom(true)} /> : <DraftRoom app={app} onResults={done ? () => setInRoom(false) : null} />;
}
