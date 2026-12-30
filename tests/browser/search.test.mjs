import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../helpers.mjs';
import { launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const nav = (page, name) => page.getByRole('button', { name, exact: true }).click();

test('a misspelled name is found on every search box, and the page says it is a guess', async () => {
  const { page, context, problems } = await open({ width: 1366, height: 768 });
  const count = page.locator('.count');
  await nav(page, 'Big board');
  await page.getByLabel('Search').fill('jeremiah smiht'); await page.getByRole('button', { name: 'Jeremiah Smith' }).waitFor();
  assert.match(await count.innerText(), /^1 shown\. No exact match/); await shot(page, 'search-board');
  await page.getByLabel('Search').fill('jeremiah smith'); await page.waitForFunction(() => !/No exact/.test(document.querySelector('.count').innerText));
  await nav(page, 'NFL players');
  await page.getByLabel('Search').fill('patrik mahomes'); await page.getByRole('button', { name: 'Patrick Mahomes' }).waitFor();
  assert.match(await count.innerText(), /No exact match/);
  await nav(page, 'Mock draft'); await page.getByRole('checkbox', { name: 'New York Jets' }).check();
  await page.getByRole('group', { name: 'AI speed' }).getByRole('button', { name: 'Instant' }).click();
  await nav(page, 'Start draft'); await page.locator('.on-clock.mine').waitFor();
  const box = page.getByLabel('Search available players');
  // Drafts are random, so ask for whoever went first.
  const first = await page.evaluate(() => { const v = JSON.parse(localStorage.getItem('mockdraft:draft')); return (v.value ?? v).picks[0].prospect; });
  await box.fill(load('tests/fixtures/data/prospects.json').prospects.find((p) => p.id === first).name); await page.getByText('No available players match.').waitFor();
  assert.doesNotMatch(await count.innerText(), /No exact/, 'a drafted player does not turn into guesses');
  await box.fill('alabma'); await page.locator('.d-row').first().waitFor();
  assert.match(await page.locator('.d-row').first().innerText(), /Alabama/); await shot(page, 'search-room');
  await nav(page, 'Team'); await nav(page, 'Propose a trade');
  await page.getByLabel('Search Jets players').fill('garett wilsn');
  await page.getByRole('dialog').getByText('No exact match').waitFor(); await page.getByRole('checkbox', { name: /Garrett Wilson/ }).waitFor();
  await page.waitForFunction(() => { const l = document.querySelector('.side-list'), r = [...l.querySelectorAll('.asset')].at(-1).getBoundingClientRect(); return r.bottom <= l.getBoundingClientRect().bottom + 1; }); await shot(page, 'search-trade');
  assert.deepEqual(problems, []);
  await context.close();
});
