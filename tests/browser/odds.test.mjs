import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { fits, launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const ready = (page) => page.locator(".odds[aria-busy='false']").waitFor();

test('odds show every first-round pick, follow chosen winners and can be read by team', async () => {
  const { page, context, problems } = await open({ width: 1366, height: 768 });
  await page.getByRole('button', { name: 'Odds', exact: true }).click(); await ready(page);
  assert.equal(await page.locator('.odds tbody tr').count(), 32);
  const row = page.locator('.odds tbody tr', { hasText: 'Dolphins' }), before = await row.innerText();
  assert.match(before, /\d+%/); assert.match(await page.locator('.odds').innerText(), /Jets\s+from Colts/);
  assert.ok(await fits(page)); await shot(page, 'odds', true);
  await page.locator('.choice', { hasText: 'Dolphins' }).first().click();
  await page.waitForFunction((t) => { const r = [...document.querySelectorAll(".odds[aria-busy='false'] tbody tr")].find((x) => x.innerText.includes('Dolphins')); return r && r.innerText !== t; }, before);
  assert.match(await page.locator('.board-head').innerText(), /winners you chose/);
  await page.getByRole('button', { name: 'Each team', exact: true }).click();
  assert.match(await page.locator('.odds').innerText(), /New York Jets/); await shot(page, 'odds-team');
  await page.getByRole('button', { name: 'Current order', exact: true }).click(); await page.locator('.rows').waitFor();
  const start = Date.now(); await page.getByRole('button', { name: 'Odds', exact: true }).click(); await ready(page);
  assert.ok(Date.now() - start < 500, 'finished odds are kept');
  assert.deepEqual(problems, []);
  await context.close();
});

test('odds fit a small laptop and work in the dark theme', async () => {
  const { page, context, problems } = await open({ width: 1024, height: 700 }, { colorScheme: 'dark' });
  await page.getByRole('button', { name: 'Odds', exact: true }).click(); await ready(page);
  assert.ok(await fits(page)); await shot(page, 'odds-dark');
  assert.deepEqual(problems, []);
  await context.close();
});
