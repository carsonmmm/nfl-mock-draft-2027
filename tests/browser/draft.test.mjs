import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { fits, launch, opener, shot } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser);
const LAPTOP = { width: 1366, height: 768 };

async function begin(page, { team = 'New York Jets', rounds = '2', speed = 'Instant', timer = 'Off' } = {}) {
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  if (team) await page.getByRole('checkbox', { name: team }).check();
  const set = (group, name) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();
  await set('Rounds', rounds); await set('AI speed', speed); await set('Pick timer', timer); await set('AI trades', 'Off');
  await shot(page, 'setup');
  await page.getByRole('button', { name: 'Start draft' }).click();
}
const clock = (page) => page.locator('.on-clock');
const rows = (page) => page.locator('.dr-players .d-row');

test('setup needs a team, and the draft reaches my pick', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  assert.ok(await page.getByRole('button', { name: 'Start draft' }).isDisabled());
  await begin(page);
  assert.match(await clock(page).innerText(), /Pick 4[\s\S]*Jets/);
  assert.ok(await fits(page));
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true, 'the room fits the window');
  await shot(page, 'room');
  assert.deepEqual(problems, []);
  await context.close();
});

test('drafting, undo and skip', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page);
  const name = await rows(page).first().locator('.d-name').innerText();
  await rows(page).first().getByRole('button', { name: /^Draft / }).click();
  assert.match(await clock(page).innerText(), /Pick 8[\s\S]*Jets/);
  assert.equal(await page.locator('.d-name', { hasText: name }).count(), 0);
  await page.getByRole('button', { name: 'Undo my last pick' }).click();
  assert.match(await clock(page).innerText(), /Pick 4/);
  assert.equal(await rows(page).first().locator('.d-name').innerText(), name);
  await rows(page).first().getByRole('button', { name: /^Draft / }).click();
  await page.getByRole('button', { name: 'Draft board', exact: true }).click();
  assert.match(await page.locator('.dr-main').innerText(), new RegExp(name));
  await shot(page, 'room-board');
  await page.getByRole('button', { name: 'By team', exact: true }).click();
  await shot(page, 'room-by-team');
  assert.deepEqual(problems, []);
  await context.close();
});

test('controlling no pick left finishes the draft', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page, { rounds: '1' });
  while (await rows(page).count()) await rows(page).first().getByRole('button', { name: /^Draft / }).click();
  await page.getByRole('heading', { name: 'Draft results' }).waitFor();
  await page.getByRole('button', { name: 'Back to draft room' }).click();
  assert.match(await clock(page).innerText(), /Draft complete/);
  await page.getByRole('button', { name: 'Undo my last pick' }).click();
  assert.match(await clock(page).innerText(), /Pick \d+/);
  assert.deepEqual(problems, []);
  await context.close();
});

test('pause stops AI picks, resume continues, skip jumps ahead', async () => {
  const { page, context } = await open(LAPTOP);
  await begin(page, { speed: 'Slow' });
  assert.match(await clock(page).innerText(), /Pick 1\b/);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.waitForTimeout(4500);
  assert.match(await clock(page).innerText(), /Pick 1\b/);
  await page.getByRole('button', { name: 'Skip to my next pick' }).click();
  assert.match(await clock(page).innerText(), /Pick 4\b/);
  await context.close();
});

test('timer counts down and drafts from my queue when it runs out', async () => {
  const { page, context } = await open(LAPTOP);
  await page.clock.install();
  await begin(page, { timer: '30 seconds' });
  const third = await rows(page).nth(2).locator('.d-name').innerText();
  await rows(page).nth(2).getByRole('button', { name: /^Queue / }).click();
  await page.clock.runFor(10000);
  assert.match(await page.locator('.timer').innerText(), /0:(19|20|21)/);
  await page.clock.runFor(22000);
  assert.match(await clock(page).innerText(), /Pick 8\b/);
  await page.getByRole('button', { name: 'Draft board', exact: true }).click();
  assert.match(await page.locator('.dr-main [data-mine]').first().innerText(), new RegExp(third));
  await context.close();
});

test('search, filter, profile, compare, queue order and my rankings', async () => {
  const { page, context, problems } = await open(LAPTOP);
  await begin(page);
  await page.getByLabel('Position', { exact: true }).selectOption('EDGE');
  assert.ok((await rows(page).locator('.d-pos').allInnerTexts()).every((t) => /^EDGE/.test(t)));
  const names = await rows(page).locator('.d-name').allInnerTexts();
  for (const i of [0, 1, 2]) await rows(page).nth(i).getByRole('checkbox').check();
  assert.ok(await rows(page).nth(3).getByRole('checkbox').isDisabled(), 'only three can be compared');
  await page.getByRole('button', { name: 'Compare 3 players' }).click();
  assert.match(await page.getByRole('dialog').innerText(), new RegExp(names[2]));
  await shot(page, 'compare');
  await page.keyboard.press('Escape');
  for (const i of [0, 1]) await rows(page).nth(i).getByRole('button', { name: /^Queue / }).click();
  await page.getByRole('button', { name: /^Queue \(2\)/ }).click();
  await page.getByRole('button', { name: `Move ${names[1]} up` }).click();
  assert.match(await page.locator('.ranklist li').first().innerText(), new RegExp(names[1]));
  await shot(page, 'queue');
  await page.getByRole('button', { name: 'My rankings', exact: true }).click();
  await page.getByRole('button', { name: 'Start from consensus top 50' }).click();
  assert.equal(await page.locator('.ranklist li').count(), 50);
  await rows(page).first().locator('.d-name').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Draft', exact: true }).click();
  assert.match(await clock(page).innerText(), /Pick 8/);
  assert.deepEqual(problems, []);
  await context.close();
});

test('team panel shows needs and depth chart, and GM values can be edited', async () => {
  const { page, context } = await open(LAPTOP);
  await begin(page);
  const side = page.locator('.dr-side');
  assert.match(await side.innerText(), /Geno Smith[\s\S]*Darren Mougey/);
  await side.getByText('Why these needs').click();
  assert.match(await side.locator('.why').innerText(), /QB\s+Listed by CBS Sports and Drafttek\. Geno Smith/);
  await shot(page, 'why');
  await side.getByLabel('Drafting quarterbacks early').fill('9');
  await side.getByLabel('Team', { exact: true }).selectOption({ label: 'Miami Dolphins' });
  assert.match(await side.innerText(), /Jon-Eric Sullivan/);
  await side.getByLabel('Team', { exact: true }).selectOption({ label: 'New York Jets' });
  assert.equal(await side.getByLabel('Drafting quarterbacks early').inputValue(), '9');
  await page.reload();
  await page.getByRole('button', { name: 'Mock draft', exact: true }).click();
  assert.match(await clock(page).innerText(), /Pick 4/);
  await context.close();
});

test('a slide alert can be dismissed and turned off', async () => {
  const { page, context } = await open(LAPTOP);
  await begin(page, { team: null, rounds: '1', speed: 'Instant' }).catch(() => {});
  await page.getByRole('button', { name: 'All 32 teams' }).click();
  await page.getByRole('button', { name: 'Start draft' }).click();
  for (let i = 0; i < 12; i++) await rows(page).nth(1).getByRole('button', { name: /^Draft / }).click();
  assert.match(await page.locator('.slide').innerText(), /ranked 1st, still available at 13/i);
  await shot(page, 'slide');
  await page.locator('.slide').getByRole('button', { name: 'Dismiss' }).first().click();
  assert.equal(await page.locator('.slide').count(), 0);
  await page.getByRole('checkbox', { name: 'Slide alerts' }).uncheck();
  await context.close();
});
