import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { file, fits, launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const LAPTOP = { width: 1366, height: 768 }, CLIP = { permissions: ['clipboard-read', 'clipboard-write'] };
const set = (page, group, name) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();

async function finished(page, fantasy = false) {
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  if (fantasy) await set(page, 'Draft type', 'Fantasy Draft');
  await page.getByRole('checkbox', { name: 'New York Jets' }).check();
  await set(page, 'AI speed', 'Instant'); await set(page, 'Pick timer', 'Off'); await set(page, 'AI trades', 'Many');
  await set(page, 'Rounds', fantasy ? '22, starters' : '2');
  await page.getByRole('button', { name: 'Start draft' }).click();
  if (fantasy) { page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: 'Auto-complete' }).click(); } else while (await page.locator('.d-row').count()) await page.locator('.d-row').first().getByRole('button', { name: /^Draft / }).click();
  await page.getByRole('heading', { name: 'Draft results' }).waitFor();
}
async function link(page) {
  await page.getByRole('button', { name: 'Copy link' }).click();
  await page.getByRole('button', { name: 'Link copied' }).waitFor();
  return page.evaluate(() => navigator.clipboard.readText());
}
const score = (page) => page.locator('.total').innerText();

for (const fantasy of [false, true]) test(`a ${fantasy ? 'fantasy' : 'real'} draft link opens the same results for someone else`, async () => {
  const a = await open(LAPTOP, CLIP);
  await finished(a.page, fantasy);
  const url = await link(a.page);
  assert.match(url, /^https:\/\/carsonmmm\.github\.io\/nfl-mock-draft-2027\/#d=/, 'a page opened from disk links to the web page');
  if (fantasy) assert.match(await a.page.getByRole('status').innerText(), /long/);
  await shot(a.page, `share-copied-${fantasy}`);
  const b = await open(LAPTOP, { url: file + new URL(url).hash });
  await b.page.getByRole('heading', { name: 'Shared draft' }).waitFor();
  assert.match(await b.page.locator('main').innerText(), /data from Dec(ember)? 30, 2026/);
  assert.equal(await score(b.page), await score(a.page));
  assert.ok(await fits(b.page)); await shot(b.page, `share-view-${fantasy}`);
  assert.equal(await b.page.getByRole('button', { name: 'Back to draft room' }).count(), 0);
  await b.page.getByRole('button', { name: 'All teams', exact: true }).click();
  assert.doesNotMatch(await b.page.locator('main').innerText(), /\bYou\b/);
  await b.page.getByRole('button', { name: /^Trades \(/ }).click(); await b.page.locator('.log li').first().waitFor();
  await b.page.getByRole('button', { name: 'Make your own' }).click();
  await b.page.getByRole('button', { name: 'Start draft' }).waitFor();
  assert.equal(await b.page.evaluate(() => location.hash), '');
  assert.deepEqual([...a.problems, ...b.problems], []);
  await a.context.close(); await b.context.close();
});

test('opening a link leaves my own draft alone, also in a tab that is already open', async () => {
  const { page, context, problems } = await open(LAPTOP, CLIP);
  await finished(page);
  const hash = new URL(await link(page)).hash;
  await page.getByRole('button', { name: 'New draft' }).click();
  await page.getByRole('button', { name: 'Start draft' }).click();
  await page.locator('.on-clock.mine').waitFor();
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.getByRole('heading', { name: 'Shared draft' }).waitFor();
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  await page.locator('.on-clock.mine').waitFor();
  assert.deepEqual(problems, []);
  await context.close();
});

test('a cut-off link says so and offers a way on', async () => {
  const { page, context, problems } = await open(LAPTOP, { url: file + '#d=AbCdEfGh12345' });
  await page.getByText(/link is incomplete/).waitFor(); await shot(page, 'share-broken');
  await page.getByRole('button', { name: 'Make your own' }).click();
  await page.getByRole('button', { name: 'Start draft' }).waitFor();
  assert.deepEqual(problems, []);
  await context.close();
});
