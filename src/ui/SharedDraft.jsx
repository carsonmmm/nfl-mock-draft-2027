import { useMemo } from 'preact/hooks';
import { readLink, withUnranked } from '../data/share-link.js';
import { Results } from './Results.jsx';

/** A draft opened from a link. It is only shown, so the reader's own draft and saved drafts stay as they are. */
export function SharedDraft({ code, app, onClose }) {
  const { ctxFor, data } = app;
  const shared = useMemo(() => {
    let ctx;
    try {
      const read = readLink(code, (d) => {
        ctx = ctxFor(d);
        if (d.mode !== 'fantasy') ctx = { ...ctx, board: withUnranked(ctx.board, data.prospects.prospects) };
        return ctx;
      });
      return { ...read, ctx };
    } catch (e) { return { error: e.message }; }
  }, [code, ctxFor, data.prospects]);
  if (shared.error) return (
    <div class="page"><h1>This draft could not be opened</h1><p>{shared.error}</p>
      <div class="actions left"><button class="btn primary" onClick={onClose}>Make your own</button></div></div>
  );
  return <Results app={app} shared={shared} onClose={onClose} />;
}
