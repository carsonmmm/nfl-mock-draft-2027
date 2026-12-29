import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { fits, launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const LAPTOP = { width: 1366, height: 768 };
const B = (page, name) => page.getByRole('button', { name, exact: true });
const set = (page, group, name) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();
async function begin(page, { fantasy = false, trades = 'Many', speed = 'Instant' } = {}) {
  await B(page, 'Mock draft').click();
  if (fantasy) await set(page, 'Draft type', 'Fantasy Draft');
  await page.getByRole('checkbox', { name: 'New York Jets' }).check();
  await set(page, 'AI speed', speed); await set(page, 'Pick timer', 'Off'); await set(page, 'AI trades', trades);
}
const active = (page) => page.evaluate(() => { const e = document.activeElement; return { tag: e.tagName, text: (e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 40), row: !!e.closest('.d-row'), top: !!e.closest('.dr-top'), side: !!e.closest('.dr-side') }; });
const press = async (page, target) => { await target.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150); return active(page); };

test('keyboard focus is never lost during a draft', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page);
  assert.notEqual((await press(page, B(page, 'Start draft'))).tag, 'BODY', 'after starting');
  const name = await page.locator('button.d-name').nth(2).innerText();
  let now = await press(page, page.locator('.d-row').nth(2).getByRole('button', { name: /^Draft / }));
  assert.ok(now.row, 'after drafting, focus goes to the player list'); assert.notEqual(now.text, name);
  now = await press(page, page.locator('.analysis').getByRole('button', { name: 'Dismiss' })); assert.ok(now.top, 'after dismissing');
  await press(page, page.locator('button.d-name').first());
  now = await press(page, page.getByRole('dialog').getByRole('button', { name: 'Draft', exact: true })); assert.ok(now.row, 'after drafting from a profile');
  await press(page, page.locator('.d-row').first().getByRole('button', { name: /^Queue/ }));
  await page.getByRole('button', { name: /^Queue \(/ }).click();
  now = await press(page, page.locator('.dr-side').getByRole('button', { name: /^Remove/ }).first()); assert.ok(now.side, 'after emptying the queue');
  assert.notEqual((await press(page, B(page, 'Save and exit'))).tag, 'BODY', 'after leaving');
  assert.deepEqual(problems, []); await context.close();
});

test('the page title follows the screen, and a skip link leads to the content', async () => {
  const { page, context } = await open(LAPTOP);
  await page.keyboard.press('Tab');
  assert.equal((await active(page)).text, 'Skip to content');
  await page.keyboard.press('Enter'); assert.equal((await active(page)).tag, 'MAIN');
  await B(page, 'Big board').click(); assert.equal(await page.title(), 'Big board, 2027 NFL Mock Draft');
  await context.close();
});

test('after my pick, the list goes back to the best players available', async () => {
  const { page, context } = await open(LAPTOP);
  await begin(page, { trades: 'Off' }); await B(page, 'Start draft').click();
  await page.locator('.dr-players .dr-scroll').evaluate((e) => { e.scrollTop = 900; });
  await page.waitForTimeout(100);
  const rows = page.locator('.d-row'), n = await rows.count();
  await rows.nth(Math.floor(n / 2)).getByRole('button', { name: /^Draft / }).click();
  await page.waitForTimeout(150);
  assert.equal(await page.locator('.dr-players .dr-scroll').evaluate((e) => e.scrollTop), 0);
  await context.close();
});

for (const fantasy of [false, true]) test(`every control in the ${fantasy ? 'fantasy' : 'real'} draft room is reachable at common window sizes`, async () => {
  for (const [width, height] of [[1024, 700], [1093, 614], [1280, 720], [1366, 768], [1920, 1080]]) {
    const { page, context } = await open({ width, height });
    await begin(page, { fantasy }); await B(page, 'Start draft').click(); await page.locator('.on-clock.mine').waitFor();
    assert.ok(await fits(page), `${width} is too wide`);
    const seen = await page.locator('.dr-players .dr-scroll').evaluate((e) => e.scrollWidth <= e.clientWidth + 1);
    assert.ok(seen, `the player list is cut off at ${width}`);
    if (width === 1366) {
      const pick = page.locator('.d-row').first().getByRole('button', { name: /^Draft / }); await pick.click(); await page.waitForTimeout(150);
      const ys = await page.locator('.dr-controls > *').evaluateAll((l) => new Set(l.map((e) => Math.round((e.getBoundingClientRect().top + e.getBoundingClientRect().bottom) / 20))).size);
      assert.equal(ys, 1, 'the controls wrap'); const h = await page.locator('.dr-players .dr-scroll').evaluate((e) => e.clientHeight);
      assert.ok(h >= 250, `only ${h}px left for players`);
    }
    await shot(page, `size-${fantasy ? 'f' : 'r'}-${width}`); await context.close();
  }
});

test('the main screens fit a narrow laptop window', async () => {
  for (const width of [1024, 1100]) {
    const { page, context } = await open({ width, height: 700 });
    for (const n of ['Draft order', 'Big board', 'NFL players', 'Picks by team', 'Settings', 'Mock draft']) { await B(page, n).click(); assert.ok(await fits(page), `${n} at ${width}`); }
    await set(page, 'Draft type', 'Fantasy Draft'); await set(page, 'Draft order', 'Custom'); assert.ok(await fits(page), `custom order at ${width}`);
    await context.close();
  }
});

test('auto-complete says it is working before it starts', async () => {
  const { page, context } = await open(LAPTOP);
  await begin(page, { fantasy: true, trades: 'Off' }); await B(page, 'Start draft').click(); await page.locator('.on-clock.mine').waitFor();
  await page.evaluate(() => { window.seen = []; new MutationObserver(() => { if (document.body.innerText.includes('Finishing the draft')) window.seen.push(1); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: /^Auto-complete/ }).click();
  await page.getByRole('heading', { name: 'Draft results' }).waitFor({ timeout: 15000 });
  assert.ok(await page.evaluate(() => window.seen.length > 0)); await context.close();
});

test('a damaged saved draft does not lock me out of the app', async () => {
  const { page, context } = await open(LAPTOP);
  await begin(page); await B(page, 'Start draft').click(); await page.locator('.on-clock.mine').waitFor();
  for (const damage of ['d.config = null', 'd.trades = 5', 'd.slots[0].owner = "XXX"', 'd.picks = [{ prospect: "nobody" }]', 'd = 7', 'd.later = null']) {
    await page.evaluate((code) => { sessionStorage.keep ??= localStorage.getItem('mockdraft:draft'); let d = JSON.parse(sessionStorage.keep); d = new Function('d', code + '; return d;')(d); localStorage.setItem('mockdraft:draft', JSON.stringify(d)); }, damage);
    await page.reload(); await page.waitForTimeout(150); await B(page, 'Mock draft').click();
    const text = await page.locator('main').innerText();
    assert.ok(/Your teams|Something went wrong/.test(text), `${damage}: ${text.slice(0, 80)}`);
    if (/Something went wrong/.test(text)) { await page.getByRole('button', { name: 'Close this draft' }).click(); await page.getByRole('heading', { name: 'Your teams' }).waitFor(); }
  }
  await context.close();
});

test('a full browser storage is pointed out', async () => {
  const { page, context } = await open(LAPTOP);
  await begin(page);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await B(page, 'Start draft').click(); await page.locator('.on-clock.mine').waitFor();
  assert.match(await page.locator('header').innerText(), /not being saved/); await context.close();
});
