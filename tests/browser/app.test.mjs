// Opens dist/index.html from disk with the network off. Run `npm run build` first.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { file, fits, launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const pickRow = (page, n) => page.locator('.row').nth(n - 1);

for (const [name, viewport] of [['laptop', { width: 1366, height: 820 }], ['phone', { width: 390, height: 844 }], ['small-phone', { width: 320, height: 640 }]]) {
  test(`every screen works offline without overflow on ${name}`, async () => {
    const { page, context, problems } = await open(viewport);
    assert.equal(await page.locator('.row').count(), 32);
    assert.match(await pickRow(page, 1).innerText(), /Dolphins/);
    assert.match(await pickRow(page, 8).innerText(), /Jets[\s\S]*from Cowboys/);
    const right = async (sel) => page.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().right));
    assert.ok(Math.abs(await right('.cols .stat') - await right('.row .stat')) <= 2, 'records line up under their header');
    assert.ok(await fits(page)); await shot(page, name + '-order');
    if (name !== 'laptop') { await page.getByRole('button', { name: 'Choose winners' }).click(); assert.ok(await fits(page)); await shot(page, name + '-editor'); }
    for (const s of ['Big board', 'Picks by team', 'Settings']) {
      await page.getByRole('button', { name: s }).click();
      assert.ok(await fits(page), s + ' overflows'); await shot(page, `${name}-${s.split(' ')[0]}`, s !== 'Big board');
    }
    assert.deepEqual(problems, []);
    await context.close();
  });
}

test('chosen winners move the order, survive a reload, and reset', async () => {
  const { page, context } = await open({ width: 1366, height: 820 });
  const order = () => page.locator('.row .team .full').allInnerTexts();
  const before = await order();
  await page.getByText('Playoffs', { exact: true }).click();
  const final = page.getByRole('group', { name: /Super Bowl:/ });
  await final.getByRole('button', { name: /49ers/ }).click();
  assert.match(await pickRow(page, 32).innerText(), /49ers/);
  await page.getByRole('group', { name: 'Bills at Dolphins' }).getByRole('button', { name: 'Dolphins' }).click();
  await shot(page, 'laptop-edited');
  const changed = await order();
  assert.notDeepEqual(changed, before);
  await page.reload();
  assert.deepEqual(await order(), changed);
  await page.getByRole('button', { name: 'Reset to current standings' }).click();
  assert.deepEqual(await order(), before);
  await context.close();
});

test('comp picks can be turned off, and pick details open by keyboard', async () => {
  const { page, context } = await open({ width: 1366, height: 820 });
  await page.getByRole('group', { name: 'Round' }).getByRole('button', { name: '3' }).click();
  assert.equal(await page.locator('.row').count(), 35);
  await shot(page, 'laptop-round3', true);
  await page.getByLabel('Compensatory picks').uncheck();
  assert.equal(await page.locator('.row').count(), 32);
  await page.getByRole('button', { name: 'Round 1' }).click();
  await pickRow(page, 18).getByRole('button').focus();
  await page.keyboard.press('Enter');
  assert.match(await pickRow(page, 18).innerText(), /earlier of the Cowboys' and Packers'/);
  await shot(page, 'laptop-detail', true);
  await context.close();
});

test('data files export, import and restore, and bad files are refused', async () => {
  const { page, context } = await open({ width: 1366, height: 820 });
  const dir = mkdtempSync(join(tmpdir(), 'mock-'));
  await page.getByRole('button', { name: 'Settings' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export schedule.json' }).click()]);
  const data = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  const row = page.locator('.files li', { hasText: 'schedule.json' });
  const load = async (value) => { const p = join(dir, 'x.json'); writeFileSync(p, JSON.stringify(value)); await row.locator('input').setInputFiles(p); };
  data.games[0].home = 'XYZ';
  await load(data);
  await page.getByText('schedule.json was not imported.').waitFor();
  // Swap the 2026 Cowboys and Packers results so the Packers pick becomes the earlier one.
  const good = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  const flip = { DAL: 1, GB: 0 };
  for (const g of good.games) for (const t of ['DAL', 'GB']) {
    if (g.homeScore == null || ![g.home, g.away].includes(t)) continue;
    const other = g.home === t ? g.away : g.home;
    if (other === 'DAL' || other === 'GB') continue;
    if (g.home === t) [g.homeScore, g.awayScore] = flip[t] ? [30, 3] : [3, 30]; else [g.awayScore, g.homeScore] = flip[t] ? [30, 3] : [3, 30];
  }
  await load(good);
  await page.getByText('schedule.json imported.').waitFor();
  await page.getByRole('button', { name: 'Draft order' }).click();
  assert.match(await page.locator('.row', { hasText: 'from Packers' }).innerText(), /Jets/);
  assert.equal(await page.locator('.row', { hasText: 'from Cowboys' }).count(), 0);
  await page.getByRole('button', { name: 'Settings' }).click();
  await row.getByRole('button', { name: 'Restore built-in' }).click();
  await page.getByRole('button', { name: 'Draft order' }).click();
  assert.match(await pickRow(page, 8).innerText(), /from Cowboys/);
  await context.close();
});

test('dark theme and blocked storage both work', async () => {
  const { page, context } = await open({ width: 1366, height: 820 }, { colorScheme: 'dark' });
  await shot(page, 'laptop-dark');
  await context.close();
  const c2 = await browser.newContext({ offline: true });
  const p2 = await c2.newPage();
  await p2.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
  await p2.goto(file);
  assert.equal(await p2.locator('.row').count(), 32);
  await c2.close();
});

test('big board searches, filters, sorts, and draws only the visible rows', async () => {
  const { page, context, problems } = await open({ width: 1366, height: 820 });
  await page.getByRole('button', { name: 'Big board' }).click();
  const rows = page.locator('.p-row'), name = (n) => rows.nth(n).locator('.p-name').innerText();
  assert.match(await name(0), /Jeremiah Smith/);
  assert.ok(await rows.count() < 60, 'only visible rows are in the page');
  const total = Number(await page.getByRole('table').getAttribute('aria-rowcount')) - 1;
  assert.ok(total >= 300);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.locator(`.p-row[aria-rowindex="${total + 1}"]`).waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByLabel('Position', { exact: true }).selectOption('LS');
  assert.ok((await rows.locator('.p-pos').allInnerTexts()).every((t) => t.startsWith('LS')));
  await page.getByLabel('Position', { exact: true }).selectOption('');
  await page.getByLabel('Search').fill('notre dame moore');
  assert.equal(await rows.count(), 1);
  await page.getByLabel('Search').fill('zzzz');
  await page.getByText('No prospects match').waitFor();
  await page.getByLabel('Search').fill('');
  const weights = async () => (await rows.locator('.p-wt').allInnerTexts()).slice(0, 10).map(Number);
  await page.getByRole('button', { name: 'Weight' }).click();
  let w = await weights(); assert.deepEqual(w, [...w].sort((a, b) => b - a));
  await page.getByRole('button', { name: 'Weight' }).click();
  w = await weights(); assert.deepEqual(w, [...w].sort((a, b) => a - b));
  await page.getByLabel('Status').selectOption('returning');
  assert.match(await rows.first().innerText(), /Returning/);
  assert.deepEqual(problems, []);
  await context.close();
});

for (const [name, viewport] of [['laptop', { width: 1366, height: 820 }], ['phone', { width: 390, height: 844 }], ['small-phone', { width: 320, height: 640 }]]) {
  test(`prospect profile opens by keyboard, labels every value, and closes on ${name}`, async () => {
    const { page, context, problems } = await open(viewport);
    await page.getByRole('button', { name: 'Big board' }).click();
    if (name !== 'laptop') {
      await page.getByLabel('Sort by').selectOption('weight');
      assert.match(await page.locator('.p-row').first().innerText(), /\d{3}/, 'the sorted value is shown');
      await shot(page, name + '-weight');
      await page.getByLabel('Sort by').selectOption('rank');
    }
    const first = page.getByRole('button', { name: 'Jeremiah Smith' });
    await first.focus(); await page.keyboard.press('Enter');
    const box = page.getByRole('dialog', { name: 'Jeremiah Smith' });
    await box.waitFor();
    const text = await box.innerText();
    for (const t of [/School listed/, /Not yet tested/, /1,572/, /Strengths/, /Weaknesses/, /Pro comparison[\s\S]*Not available/, /Sources/]) assert.match(text, t);
    assert.ok(await box.evaluate((e) => e.scrollWidth <= e.clientWidth), 'profile overflows sideways');
    await shot(page, name + '-profile');
    await box.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('dialog', { name: 'Leonard Moore' }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.deepEqual(problems, []);
    await context.close();
  });
}

test('a prospect spreadsheet can mark a player as returning, which moves everyone up', async () => {
  const { page, context } = await open({ width: 1366, height: 820 });
  const p = join(mkdtempSync(join(tmpdir(), 'mock-')), 'p.csv');
  const header = readFileSync(new URL('../../templates/prospects.csv', import.meta.url), 'utf8').trim();
  const cells = { name: 'Jeremiah Smith', school: 'Ohio State', status: 'Returning', source: 'Test entry' };
  writeFileSync(p, header + '\n' + header.split(',').map((h) => cells[h] ?? '').join(',') + '\n');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('.files li', { hasText: 'Prospect updates' }).locator('input').setInputFiles(p);
  await page.getByText('Prospects updated.').waitFor();
  await page.getByRole('button', { name: 'Big board' }).click();
  assert.match(await page.locator('.p-row').first().innerText(), /Leonard Moore/);
  await context.close();
});
