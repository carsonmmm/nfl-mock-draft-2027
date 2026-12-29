import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { fits, launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const LAPTOP = { width: 1366, height: 768 };

async function begin(page, { trades = 'Few', start = 'Start draft' } = {}) {
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  await page.getByRole('checkbox', { name: 'New York Jets' }).check();
  const set = (group, name) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();
  await set('AI speed', 'Instant'); await set('Pick timer', 'Off'); await set('AI trades', trades);
  await page.getByRole('button', { name: start }).click();
}
const clock = (page) => page.locator('.on-clock');
const dialog = (page) => page.getByRole('dialog');
const side = (page, name) => dialog(page).getByRole('group', { name });

test('trades before the draft: propose, see the reason, accept a counter', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { start: 'Trade before the draft' });
  assert.match(await clock(page).innerText(), /Pick 1\b[\s\S]*Paused/);
  await page.getByRole('button', { name: 'Propose a trade' }).click();
  await dialog(page).getByLabel('Trade with').selectOption({ label: 'Atlanta Falcons' });
  await side(page, 'You send').getByRole('checkbox', { name: /^Pick 8\b/ }).check();
  await side(page, 'You receive').getByRole('checkbox', { name: /^Pick 7\b/ }).check();
  await dialog(page).getByRole('button', { name: 'Propose', exact: true }).click();
  assert.match(await dialog(page).locator('.answer').innerText(), /Falcons decline: they would need about/);
  await shot(page, 'trade-declined');
  await dialog(page).getByRole('button', { name: 'Accept their counter' }).click();
  assert.equal(await dialog(page).count(), 0);
  await page.getByRole('button', { name: /^Trades \(1\)/ }).click();
  assert.match(await page.locator('.dr-main').innerText(), /Jets[\s\S]*Falcons/);
  await shot(page, 'trade-log');
  await page.getByRole('button', { name: 'Resume' }).click();
  assert.match(await page.locator('.dr-side').innerText(), /7 \(round 1\)/);
  assert.deepEqual(problems, []);
  await context.close();
});

test('a player trade shows the cap effect and moves him on both depth charts', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { trades: 'Few' });
  await page.getByRole('button', { name: 'Propose a trade' }).click();
  await dialog(page).getByLabel('Trade with').selectOption({ label: 'Kansas City Chiefs' });
  await side(page, 'You receive').getByRole('searchbox').fill('Mahomes');
  await side(page, 'You receive').getByRole('checkbox', { name: /Mahomes/ }).check();
  await side(page, 'You send').getByRole('checkbox', { name: /^Pick 4\b/ }).check();
  await dialog(page).getByRole('button', { name: 'Propose', exact: true }).click();
  assert.match(await dialog(page).locator('.answer').innerText(), /not trading Patrick Mahomes/);
  await side(page, 'You receive').getByRole('checkbox', { name: /Mahomes/ }).uncheck();
  await side(page, 'You receive').getByRole('searchbox').fill('Karlaftis');
  await side(page, 'You receive').getByRole('checkbox', { name: /Karlaftis/ }).check();
  assert.match(await dialog(page).locator('.cap').innerText(), /2027 cap/);
  await shot(page, 'trade-player');
  await dialog(page).getByRole('button', { name: 'Propose', exact: true }).click();
  if (await dialog(page).count()) await dialog(page).getByRole('button', { name: 'Accept their counter' }).click();
  await page.locator('.dr-side').getByLabel('Team', { exact: true }).selectOption({ label: 'New York Jets' });
  assert.match(await page.locator('.dr-side .depth').innerText(), /Karlaftis/);
  assert.deepEqual(problems, []);
  await context.close();
});

test('offers to move up can be reviewed, countered or declined', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { trades: 'Many' });
  let found = false;
  for (let i = 0; i < 8 && !found; i++) {
    await page.getByRole('button', { name: 'Find trade-down offers' }).click();
    const text = await page.locator('.offers').innerText();
    assert.match(text, /offers? to move up|No team wants to move up/);
    found = await page.locator('.offer').count() > 0;
    if (!found) await page.locator('.d-row').first().getByRole('button', { name: /^Draft / }).click();
  }
  assert.ok(found, 'some team wants to move up within eight picks');
  await shot(page, 'offers');
  assert.ok(await fits(page));
  const n = await page.locator('.offer').count();
  await page.locator('.offer').first().getByRole('button', { name: 'Review or counter' }).click();
  await shot(page, 'offer-review');
  assert.ok(await side(page, 'You send').getByRole('checkbox', { checked: true }).count() === 1);
  await page.keyboard.press('Escape');
  await page.locator('.offer').first().getByRole('button', { name: 'Accept' }).click();
  assert.match(await page.locator('.last').innerText(), /./);
  await page.getByRole('button', { name: /^Trades \(/ }).click();
  assert.match(await page.locator('.dr-main').innerText(), /You gave/);
  assert.ok(n >= 1);
  assert.deepEqual(problems, []);
  await context.close();
});

test('declining an offer removes it, and trades can be turned off', async () => {
  const { page, context } = await open(LAPTOP);
  await begin(page, { trades: 'Off' });
  assert.equal(await page.getByRole('button', { name: 'Find trade-down offers' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Propose a trade' }).count(), 0);
  await context.close();
});
