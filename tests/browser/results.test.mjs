import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fits, launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const LAPTOP = { width: 1366, height: 768 };

async function begin(page, { rounds = '2', analysis = 'At the end', trades = 'Off' } = {}) {
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  await page.getByRole('checkbox', { name: 'New York Jets' }).check();
  const set = (group, name) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();
  await set('AI speed', 'Instant'); await set('Pick timer', 'Off'); await set('AI trades', trades); await set('Rounds', rounds); await set('Pick analysis', analysis);
  await page.getByRole('button', { name: 'Start draft' }).click();
}
const draftFirst = (page) => page.locator('.d-row').first().getByRole('button', { name: /^Draft / }).click();
async function finish(page) { while (await page.locator('.d-row').count()) await draftFirst(page); await page.getByRole('heading', { name: 'Draft results' }).waitFor(); }
const saveAs = async (page, click) => { const [d] = await Promise.all([page.waitForEvent('download'), click()]); return { name: d.suggestedFilename(), path: await d.path() }; };

test('analysis after each pick shows a grade, reasons and who is left', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { analysis: 'After each pick' });
  assert.equal(await page.locator('.analysis').count(), 0);
  const name = await page.locator('.d-row .d-name').first().innerText();
  await draftFirst(page);
  const text = await page.locator('.analysis').innerText();
  assert.match(text, new RegExp(name)); assert.match(text, /Grade\s+[A-F]/); assert.match(text, /Still available/);
  await shot(page, 'analysis');
  await page.locator('.analysis').getByRole('button', { name: 'Dismiss' }).click();
  assert.equal(await page.locator('.analysis').count(), 0);
  assert.deepEqual(problems, []);
  await context.close();
});

test('results show score, breakdown, picks, depth charts, teams and every pick', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { rounds: '7' });
  await finish(page);
  const main = page.locator('main');
  const text = await main.innerText();
  for (const x of [/New York Jets/, /Value/, /Needs filled/, /Positional value/, /Trades/, /Remaining needs/, /Before[\s\S]*After/, /Drafted/, /Still available/]) assert.match(text, x);
  assert.ok(await fits(page)); await shot(page, 'results-mine', true);
  await page.getByRole('button', { name: 'All teams', exact: true }).click();
  assert.equal(await page.locator('.standings tbody tr').count(), 32);
  assert.match(await main.innerText(), /Biggest steals[\s\S]*Biggest reaches/); await shot(page, 'results-teams', true);
  await page.getByRole('button', { name: 'Every pick', exact: true }).click();
  assert.match(await page.locator('.b-list li').first().innerText(), /[A-F][+-]?$/); await shot(page, 'results-picks');
  await page.getByRole('button', { name: 'By team', exact: true }).click();
  assert.equal(await page.locator('.b-teams section').count(), 32);
  assert.equal(await page.getByRole('button', { name: 'Accuracy' }).count(), 0, 'hidden until real results are imported');
  assert.deepEqual(problems, []);
  await context.close();
});

test('results can be copied, downloaded as CSV and saved as an image', async () => {
  const { page, context, problems } = await open(LAPTOP, { permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  await begin(page); await finish(page);
  await page.getByRole('button', { name: 'Copy as text' }).click();
  await page.getByRole('button', { name: 'Copied' }).waitFor();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /New York Jets[\s\S]*4\. [\s\S]*Round 2/);
  const csv = await saveAs(page, () => page.getByRole('button', { name: 'Download CSV' }).click());
  assert.match(readFileSync(csv.path, 'utf8'), /^overall,round/);
  const png = await saveAs(page, () => page.getByRole('button', { name: 'Save image' }).click()), bytes = readFileSync(png.path);
  assert.match(png.name, /\.png$/); assert.equal(bytes.subarray(1, 4).toString(), 'PNG'); assert.ok(bytes.length > 20000);
  if (process.env.SHOTS) (await import('node:fs')).copyFileSync(png.path, process.env.SHOTS + '/share.png');
  assert.deepEqual(problems, []);
  await context.close();
});

test('a draft can be saved mid-way, resumed with its trades, renamed and deleted', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { trades: 'Many', rounds: '3' });
  await draftFirst(page);
  const clock = await page.locator('.on-clock h1').innerText(), pick = await page.locator('.on-clock .sub').innerText(), trades = await page.getByRole('button', { name: /^Trades \(/ }).innerText();
  await page.getByRole('button', { name: 'Save and exit' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  await shot(page, 'history', true);
  await page.locator('.history').getByRole('button', { name: /^Resume / }).click();
  assert.equal(await page.locator('.on-clock h1').innerText(), clock); assert.equal(await page.locator('.on-clock .sub').innerText(), pick);
  assert.equal(await page.getByRole('button', { name: /^Trades \(/ }).innerText(), trades);
  await page.getByRole('button', { name: 'Save and exit' }).click();
  assert.equal(await page.locator('.history li').count(), 1);
  await page.locator('.history').getByLabel(/^Name of/).fill('Trade-heavy');
  await page.keyboard.press('Tab');
  await page.reload();
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  assert.equal(await page.locator('.history').getByLabel(/^Name of/).inputValue(), 'Trade-heavy');
  page.once('dialog', (d) => d.accept());
  await page.locator('.history').getByRole('button', { name: /^Delete / }).click();
  assert.equal(await page.locator('.history li').count(), 0);
  assert.deepEqual(problems, []);
  await context.close();
});

test('importing the real draft adds an accuracy score', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page); await finish(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  const input = page.locator('li', { hasText: 'Real draft results' }).locator('input[type=file]');
  await input.setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('overall,round,team,player,school\n1,1,XXX,A,\n') });
  assert.match(await page.locator('.notice.bad').innerText(), /unknown team "XXX"/);
  await input.setInputFiles({ name: 'real.csv', mimeType: 'text/csv', buffer: Buffer.from('overall,round,team,player,school\n1,1,MIA,Jeremiah Smith,Ohio State\n2,1,NYJ,Leonard Moore,Notre Dame\n') });
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  await page.getByRole('button', { name: 'Accuracy', exact: true }).click();
  assert.match(await page.locator('main').innerText(), /First-round players[\s\S]*2 of 2/); await shot(page, 'accuracy');
  assert.deepEqual(problems, []);
  await context.close();
});

test('a saved draft that no longer fits the data says so, and a draft from before saves existed is kept', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { rounds: '1' });
  await draftFirst(page);
  const change = (from, to) => page.evaluate(([f, t]) => { for (const k of Object.keys(localStorage)) { const v = localStorage.getItem(k); if (v.includes('"picks":[{')) localStorage.setItem(k, v.replace(new RegExp(f), t)); } }, [from, to]);
  await change('"id":"[a-z0-9]+",?(?=[^{}]*}$)|,"id":"[a-z0-9]+"}$', '}');
  await page.reload();
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  await finish(page);
  await page.getByRole('button', { name: 'New draft' }).click();
  assert.equal(await page.locator('.history li').count(), 1);
  await change('"prospect":"[^"]+"', '"prospect":"gone"');
  await page.reload();
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  await page.locator('.history').getByRole('button', { name: /^See results/ }).click();
  assert.match(await page.locator('.history .notice').innerText(), /does not match the current data files/);
  assert.deepEqual(problems, []);
  await context.close();
});
