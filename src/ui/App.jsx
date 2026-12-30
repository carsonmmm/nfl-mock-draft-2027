import { Component } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { onClock } from '../engine/draft.js';
import { useKeepFocus } from './useKeepFocus.js';
import { store, useAppState } from './useAppState.js';
import { OrderScreen } from './OrderScreen.jsx';
import { DraftScreen } from './DraftScreen.jsx';
import { BoardScreen } from './BoardScreen.jsx';
import { PlayersScreen } from './PlayersScreen.jsx';
import { TeamPicksScreen } from './TeamPicksScreen.jsx';
import { SettingsScreen } from './SettingsScreen.jsx';
import { SharedDraft } from './SharedDraft.jsx';
import { sharedCode } from '../data/share-link.js';
import { date } from './format.js';

const SCREENS = [['order', 'Draft order', OrderScreen], ['draft', 'Mock draft', DraftScreen], ['board', 'Big board', BoardScreen], ['players', 'NFL players', PlayersScreen], ['teams', 'Picks by team', TeamPicksScreen], ['settings', 'Settings', SettingsScreen]];

/** Shows a way out if a screen fails, instead of a blank page. */
class Guard extends Component {
  componentDidCatch(error) { console.warn(error); this.setState({ failed: true }); }
  render({ children, draft, onClose }, { failed }) {
    if (!failed) return children;
    return (
      <div class="page"><h1>Something went wrong</h1>
        <p>{draft ? 'This screen could not open the draft in progress. It may be damaged or from another version.' : 'This screen could not be shown. If you imported data files, restore the built-in ones in Settings.'}</p>
        <div class="actions left">{draft && <button class="btn primary" onClick={() => { onClose(); this.setState({ failed: false }); }}>Close this draft</button>}<button class="btn" onClick={() => location.reload()}>Reload</button></div></div>
    );
  }
}

const inRoom = (d) => { try { return !!onClock(d); } catch { return false; } };

export function App() {
  useKeepFocus();
  const app = useAppState();
  const [screen, setScreen] = useState('order'), [shared, setShared] = useState(() => sharedCode(location.hash));
  const show = (id) => { if (shared != null) { history.replaceState(null, '', location.pathname + location.search); setShared(null); } setScreen(id); scrollTo(0, 0); };
  useEffect(() => {
    const onHash = () => { const x = sharedCode(location.hash); if (x != null) { setShared(x); scrollTo(0, 0); } };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  const [, name, Screen] = SCREENS.find(([id]) => id === screen), wide = shared == null && screen === 'draft' && app.draft && inRoom(app.draft);
  useEffect(() => { document.title = `${shared != null ? 'Shared draft' : name}, 2027 NFL Mock Draft`; }, [name, shared]);
  return (
    <>
      <a class="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main').focus(); }}>Skip to content</a>
      <header class="top">
        <div class={wide ? 'top-in wide' : 'top-in'}>
          <p class="brand">2027 NFL Mock Draft</p>
          <nav aria-label="Main">
            {SCREENS.map(([id, label]) => (
              <button key={id} aria-current={shared == null && id === screen ? 'page' : undefined} onClick={() => show(id)}>{label}</button>
            ))}
          </nav>
          {store.persistent() ? <p class="asof">Data as of {date(app.data.meta.dataAsOf)}</p> : <p class="asof warn" role="status" title="Browser storage is full or turned off. Delete saved drafts to free space.">Your work is not being saved</p>}
        </div>
      </header>
      <main id="main" tabIndex={-1} class={wide ? 'wide' : undefined}>{shared != null ? <Guard key={shared}><SharedDraft code={shared} app={app} onClose={() => show('draft')} /></Guard> : <Guard key={screen} draft={screen === 'draft' && app.draft != null} onClose={() => app.setDraft(null)}><Screen app={app} /></Guard>}</main>
    </>
  );
}
