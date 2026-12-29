import { useState } from 'preact/hooks';
import ownershipCsv from '../../templates/pick-ownership.csv';
import compCsv from '../../templates/comp-picks.csv';
import prospectCsv from '../../templates/prospects.csv';
import resultsCsv from '../../templates/draft-results.csv';
import { FILES, validateAll, validateResults } from '../data/validate.js';
import { applyCompCsv, applyOwnershipCsv, applyProspectCsv, applyResultsCsv } from '../data/templates.js';
import { store } from './useAppState.js';
import { Segmented } from './parts.jsx';
import { date, download, plural } from './format.js';

const ABOUT = {
  teams: ['Teams', (d) => plural(d.teams.length, 'team')], schedule: ['Schedule and results', (d) => plural(d.games.length, 'game')],
  picks: ['Draft picks', (d) => `${d.picks.length} picks, ${d.compensatory.length} compensatory`],
  prospects: ['Prospects', (d) => (d.prospects.length ? plural(d.prospects.length, 'prospect') : 'No prospects yet')],
  players: ['NFL players', (d) => (d.players.length ? plural(d.players.length, 'player') : 'No players yet')],
  meta: ['Data dates and sources', () => 'Dates and source list'],
};

const FileButton = ({ label, accept, onText }) => (
  <label class="btn file">{label}
    <input type="file" accept={accept} onChange={async (e) => {
      const input = e.currentTarget, file = input.files[0];
      if (file) onText(await file.text(), file.name);
      input.value = '';
    }} />
  </label>
);

export function SettingsScreen({ app }) {
  const { data, imported, setImported, settings, setSettings } = app;
  const [message, setMessage] = useState(null);

  const accept = (name, next, done) => {
    // Check the whole set, so a new teams file cannot leave the other files pointing at missing teams.
    const { errors } = validateAll({ ...data, [name]: next });
    if (errors.length) return setMessage({ title: `${name}.json was not imported.`, list: errors });
    setImported((old) => ({ ...old, [name]: next }));
    setMessage({ title: done, list: store.persistent() ? [] : ['Browser storage is unavailable or full, so this lasts until you close the page.'], ok: true });
  };
  const importJson = (name) => (text) => {
    let next;
    try { next = JSON.parse(text); } catch (e) { return setMessage({ title: `${name}.json was not imported.`, list: [`The file is not valid JSON: ${e.message}`] }); }
    accept(name, next, `${name}.json imported.`);
  };
  const importCsv = (name, apply, done) => (text) => {
    try { accept(name, apply(data[name], text), done); } catch (e) { setMessage({ title: 'The CSV was not imported.', list: [e.message] }); }
  };
  const importReal = (text) => {
    try {
      const next = applyResultsCsv(text), errors = validateResults(next, data.teams.teams);
      if (errors.length) return setMessage({ title: 'The draft results were not imported.', list: errors });
      app.setReal(next);
      setMessage({ title: `${plural(next.picks.length, 'real pick')} imported. Open a finished mock draft to see its accuracy.`, list: [], ok: true });
    } catch (e) { setMessage({ title: 'The CSV was not imported.', list: [e.message] }); }
  };
  const restore = (name) => { setImported(({ [name]: _, ...rest }) => rest); setMessage({ title: `${name}.json restored to the built-in version.`, list: [], ok: true }); };
  const review = data.picks.picks.filter((p) => p.status === 'review');
  const people = data.prospects.prospects.filter((p) => p.review);
  const nick = (id) => app.teamById.get(id).nickname;

  return (
    <div class="page">
      <div class="page-head"><h1>Settings</h1></div>
      <section class="card">
        <h2>Display</h2>
        <Segmented label="Theme" value={settings.theme} onChange={(theme) => setSettings({ ...settings, theme })} options={[['system', 'Match device'], ['light', 'Light'], ['dark', 'Dark']]} />
        {!store.persistent() && <p class="notice">Browser storage is unavailable, so changes last until you close the page.</p>}
      </section>

      <div role="status">{message && (
        <div class={`notice ${message.ok ? '' : 'bad'}`}>
          <strong>{message.title}</strong>
          {message.list.length > 0 && <ul>{message.list.slice(0, 8).map((m) => <li key={m}>{m}</li>)}{message.list.length > 8 && <li>And {message.list.length - 8} more.</li>}</ul>}
        </div>
      )}</div>

      <section class="card">
        <h2>Data files</h2>
        <p class="sub">Export a file, edit it, then import it again. Files are checked before they are used.</p>
        <ul class="files">
          {FILES.map((n) => {
            const info = data.meta.files[`${n}.json`];
            const updated = imported[n]?.lastUpdated ?? info?.lastUpdated ?? data[n].dataAsOf;
            return (
              <li key={n}>
                <div>
                  <strong>{ABOUT[n][0]}</strong> <code>{n}.json</code> {imported[n] && <span class="tag">Imported</span>}
                  <p>{ABOUT[n][1](data[n])}{updated && `. Updated ${date(updated)}`}.</p>
                  {info?.sources?.length > 0 && <p>Sources: {info.sources.map((s, i) => <>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noreferrer">{s.name}</a></>)}</p>}
                  {info?.note && <p>{info.note}</p>}
                </div>
                <div class="actions">
                  <button class="btn" onClick={() => download(`${n}.json`, JSON.stringify(data[n], null, 1) + '\n', 'application/json')} aria-label={`Export ${n}.json`}>Export</button>
                  <FileButton label="Import" accept=".json,application/json" onText={importJson(n)} />
                  {imported[n] && <button class="btn" onClick={() => restore(n)}>Restore built-in</button>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section class="card">
        <h2>Update from a spreadsheet</h2>
        <ul class="files">
          <li>
            <div><strong>Prospect updates</strong><p>Change status, measurements, birth date, comparison or scouting notes. List only the players that change, and leave a cell blank to keep its current value. Separate several strengths or weaknesses with |.</p></div>
            <div class="actions">
              <button class="btn" onClick={() => download('prospects.csv', prospectCsv, 'text/csv')} aria-label="Get template for prospects">Get template</button>
              <FileButton label="Import CSV" accept=".csv,text/csv" onText={importCsv('prospects', applyProspectCsv, 'Prospects updated.')} />
            </div>
          </li>
          <li>
            <div><strong>Pick ownership</strong><p>List only the picks that change. Use team abbreviations, such as NYJ.</p></div>
            <div class="actions">
              <button class="btn" onClick={() => download('pick-ownership.csv', ownershipCsv, 'text/csv')}>Get template</button>
              <FileButton label="Import CSV" accept=".csv,text/csv" onText={importCsv('picks', applyOwnershipCsv, 'Pick ownership updated.')} />
            </div>
          </li>
          <li>
            <div><strong>Official compensatory picks</strong><p>Replaces every projected compensatory pick for that year.</p></div>
            <div class="actions">
              <button class="btn" onClick={() => download('comp-picks.csv', compCsv, 'text/csv')}>Get template</button>
              <FileButton label="Import CSV" accept=".csv,text/csv" onText={importCsv('picks', (p, t) => applyCompCsv(p, t, { official: true }), 'Official compensatory picks imported.')} />
            </div>
          </li>
          <li>
            <div><strong>Real draft results</strong> {app.real && <span class="tag">{plural(app.real.picks.length, 'pick')} imported</span>}<p>After the 2027 draft, import the real picks to see how accurate your mock drafts were.</p></div>
            <div class="actions">
              <button class="btn" aria-label="Get template for draft results" onClick={() => download('draft-results.csv', resultsCsv, 'text/csv')}>Get template</button>
              <FileButton label="Import CSV" accept=".csv,text/csv" onText={importReal} />
              {app.real && <button class="btn" onClick={() => app.setReal(null)}>Remove</button>}
            </div>
          </li>
        </ul>
      </section>

      {people.length > 0 && (
        <section class="card">
          <h2>Prospects that need review <small>{people.length}</small></h2>
          <ul class="review">{people.map((p) => <li key={p.id}><strong>{p.name}, {p.school}.</strong> {p.review}</li>)}</ul>
        </section>
      )}
      {review.length > 0 && (
        <section class="card">
          <h2>Picks that need review <small>{review.length}</small></h2>
          <ul class="review">{review.map((p) => <li key={p.id}><strong>{p.season} round {p.round}, {nick(p.original)} pick</strong> (listed under {nick(p.owner)}). {p.note}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
