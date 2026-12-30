import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { fits, launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const nav = (page, name) => page.getByRole('button', { name, exact: true }).click();

for (const [width, colorScheme] of [[1366, 'light'], [1024, 'dark']]) test(`team charts at ${width}, ${colorScheme}`, async () => {
  const { page, context, problems } = await open({ width, height: 768 }, { colorScheme });
  await nav(page, 'Picks by team');
  assert.equal(await page.locator('.col').count(), 32);
  assert.equal(await page.locator(".col[aria-pressed='true'] .col-name").innerText(), 'NYJ');
  await page.getByRole('button', { name: /^Miami Dolphins: / }).hover(); assert.match(await page.locator('.columns .tip').innerText(), /points\s+Miami Dolphins, \d+ picks/);
  assert.ok(await fits(page)); await shot(page, `charts-${colorScheme}`, true);
  await page.getByRole('button', { name: /^Indianapolis Colts: / }).click(); await page.getByRole('heading', { name: 'Indianapolis Colts' }).waitFor();
  await page.getByText('The Jets hold this pick now.').waitFor();
  await page.mouse.move(5, 5);
  const line = page.locator('.chart'); await line.focus(); assert.match(await line.locator('.tip').innerText(), /Pick 4\s+Week 16/);
  await page.keyboard.press('ArrowLeft'); assert.match(await line.locator('.tip').innerText(), /Week 15/);
  await page.getByText('Show as a table').last().click(); assert.equal(await page.locator('.as-table').last().locator('tbody tr').count(), 16);
  await nav(page, 'Traditional'); assert.deepEqual(problems, []);
  await context.close();
});

test('a prospect shows board ranks and rank over time', async () => {
  const { page, context, problems } = await open({ width: 1366, height: 768 });
  await nav(page, 'Big board'); await page.locator('.p-row').nth(9).click();
  const box = page.getByRole('dialog'); await box.locator('.spread .dot').first().waitFor();
  assert.ok(await box.locator('.spread .dot').count() >= 4);
  await box.locator('.spread').scrollIntoViewIfNeeded(); await shot(page, 'charts-prospect');
  await box.getByRole('group', { name: /over time/ }).focus(); assert.match(await box.locator('.tip').innerText(), /Rank \d+\s+Dec 30, 2026/); await shot(page, 'charts-prospect2');
  assert.deepEqual(problems, []);
  await context.close();
});
