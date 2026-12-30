// Opens the finished page, dist/index.html, with the current data and goes through every screen in both modes.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { launch, opener } from './helpers.mjs';
import { walkDraft, walkMain } from './walk.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const open = opener(() => browser), url = new URL('../../dist/index.html', import.meta.url).href, size = { width: 1366, height: 768 };

for (const [name, walk] of [['main screens', (p, v) => walkMain(p, v)], ['real draft', (p, v) => walkDraft(p, v, 'real')], ['fantasy draft', (p, v) => walkDraft(p, v, 'fantasy')]]) {
  test(`the finished page works on current data: ${name}`, async () => {
    const { page, context, problems } = await open(size, { url });
    let seen = 0;
    await walk(page, async () => { seen++; await page.waitForTimeout(150); }); // lets a dialog take focus before Escape
    assert.ok(seen >= 8);
    assert.deepEqual(problems, []);
    await context.close();
  });
}
