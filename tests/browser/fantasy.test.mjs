import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { fits, launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const LAPTOP = { width: 1366, height: 768 };

async function begin(page, { rounds = '22, starters', cap = false, trades = 'Off', before: extra } = {}) {
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  const set = (group, name) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();
  await set('Draft type', 'Fantasy Draft');
  await page.getByRole('checkbox', { name: 'New York Jets' }).check();
  await set('Rounds', rounds); await set('AI speed', 'Instant'); await set('Pick timer', 'Off'); await set('AI trades', trades);
  if (cap) await page.getByRole('checkbox', { name: /Keep every team under/ }).check();
  await extra?.(set);
  await page.getByRole('button', { name: 'Start draft' }).click();
}
const row = (page, i = 0) => page.locator('.d-row').nth(i);
const draftFirst = (page) => row(page).getByRole('button', { name: /^Draft / }).click();

test('a fantasy draft runs from setup to results, with roster rules enforced', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { before: () => shot(page, 'f-setup', true) });
  await page.locator('.on-clock.mine').waitFor();
  assert.ok(await fits(page));
  assert.match(await page.locator('.d-cols').innerText(), /Rating[\s\S]*Age[\s\S]*Cap/);
  await page.getByLabel('Position', { exact: true }).selectOption('QB');
  await draftFirst(page);
  await draftFirst(page);
  assert.match(await page.locator('[role=alert]').innerText(), /quarterback/, 'a second quarterback is refused in a starters draft');
  await page.getByLabel('Position', { exact: true }).selectOption('');
  assert.match(await page.locator('.analysis').innerText(), /first quarterback on the Jets roster/);
  await shot(page, 'f-room');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Auto-complete' }).click();
  await page.getByRole('heading', { name: 'Draft results' }).waitFor();
  const text = await page.locator('main').innerText();
  for (const x of [/New York Jets/, /Starting lineup/, /22 picks/, /Average age/, /Roster/]) assert.match(text, x);
  assert.ok(await fits(page)); await shot(page, 'f-results', true);
  await page.getByRole('button', { name: 'All teams', exact: true }).click();
  assert.equal(await page.locator('.standings tbody tr').count(), 32); await shot(page, 'f-teams', true);
  await page.getByRole('button', { name: 'Every pick', exact: true }).click();
  assert.equal(await page.locator('.b-list li').count(), 32);
  assert.deepEqual(problems, []);
  await context.close();
});

test('a full 53-round draft with the salary cap can be auto-completed, saved and reopened', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { rounds: '53, full roster', cap: true, trades: 'Normal' });
  await page.locator('.on-clock.mine').waitFor();
  assert.match(await page.locator('.tp').innerText(), /Cap[\s\S]*\$301\.2M/);
  const clock = await page.locator('.on-clock .sub').innerText();
  await draftFirst(page);
  await page.getByRole('button', { name: 'Save and exit' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  await page.locator('.history').getByRole('button', { name: /^Resume Fantasy: Jets, 53 rounds/ }).click();
  assert.notEqual(await page.locator('.on-clock .sub').innerText(), clock);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Auto-complete' }).click();
  await page.getByRole('heading', { name: 'Draft results' }).waitFor({ timeout: 20000 });
  assert.match(await page.locator('main').innerText(), /53 picks/); await shot(page, 'f-results53', true);
  await page.reload();
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  await page.getByRole('heading', { name: 'Draft results' }).waitFor({ timeout: 10000 });
  assert.deepEqual(problems, []);
  await context.close();
});

test('a fantasy trade is kept even, and a custom order is used', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { rounds: '53, full roster', trades: 'Few', before: async (set) => {
    await set('Draft order', 'Custom');
    await page.getByRole('button', { name: 'Move Jets to first' }).click();
  } });
  assert.match(await page.locator('.on-clock .sub').innerText(), /Pick 1 /);
  await draftFirst(page);
  await page.getByRole('button', { name: 'Propose a trade' }).click();
  const box = page.getByRole('dialog', { name: 'Propose a trade' });
  await box.getByLabel('Trade with').selectOption({ label: 'Atlanta Falcons' });
  const send = box.getByRole('group', { name: 'You send' }), get = box.getByRole('group', { name: 'You receive' });
  assert.equal(await send.locator('.asset', { hasText: 'rated' }).count(), 1);
  await send.locator('.asset', { hasText: 'Pick' }).nth(5).locator('input').check(); await send.locator('.asset', { hasText: 'Pick' }).nth(9).locator('input').check();
  await get.locator('.asset', { hasText: 'rated' }).first().locator('input').check();
  assert.match(await box.innerText(), /To keep rosters the same size, Falcons also send pick/);
  await box.getByRole('button', { name: 'Propose', exact: true }).click();
  assert.match(await box.locator('.answer').innerText(), /Falcons decline/); await shot(page, 'f-trade');
  assert.deepEqual(problems, []);
  await context.close();
});

test('the NFL players screen explains ratings and lets me edit one', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await page.getByRole('button', { name: 'NFL players' }).click();
  assert.match(await page.locator('main').innerText(), /2,123 players/);
  assert.ok(await page.locator('.p-row').count() < 60, 'only visible rows are drawn'); assert.ok(await fits(page)); await shot(page, 'players');
  await page.getByRole('button', { name: 'How ratings work' }).click();
  assert.match(await page.getByRole('dialog').innerText(), /Production[\s\S]*Playing time[\s\S]*Honors[\s\S]*Age[\s\S]*Low confidence/); await shot(page, 'formula');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByLabel('Search').fill('josh allen');
  await page.locator('.p-row', { hasText: 'QB' }).first().click();
  const box = page.getByRole('dialog');
  const text = await box.innerText();
  for (const x of [/Josh Allen/, /Years left/, /Average per year/, /Guaranteed/, /2026/, /Pro Bowl 2025/, /Why this rating/]) assert.match(text, x);
  await shot(page, 'player');
  await box.getByLabel('My rating').fill('60'); await box.getByLabel('My rating').press('Enter');
  await box.getByRole('button', { name: 'Close' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'NFL players' }).click();
  await page.getByLabel('Search').fill('josh allen');
  assert.match(await page.locator('.p-row', { hasText: 'QB' }).first().innerText(), /60[\s\S]*Edited/);
  await page.getByRole('button', { name: /Undo my 1 rating change/ }).click();
  assert.doesNotMatch(await page.locator('.p-row', { hasText: 'QB' }).first().innerText(), /Edited/);
  assert.deepEqual(problems, []);
  await context.close();
});
