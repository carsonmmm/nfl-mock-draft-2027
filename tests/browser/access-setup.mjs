import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fits, launch, opener, shot } from './helpers.mjs';
import { walkDraft, walkMain } from './walk.mjs';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** Scans every screen of one part of the app in one theme. */
export function scan(theme, part) {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  test(`no accessibility problems: ${part}, ${theme} theme`, async () => {
    const { page, problems } = await opener(() => browser)({ width: 1366, height: 768 }, { colorScheme: theme, reducedMotion: 'reduce' });
    const found = [];
    const visit = async (name) => {
      if (!(await fits(page))) found.push(`${name} is wider than the window`);
      await page.evaluate(() => scrollTo(0, 0));
      await shot(page, `${theme}-${name}`);
      await page.evaluate(axe);
      const r = await page.evaluate((tags) => axe.run(document, { runOnly: tags }), RULES);
      for (const v of r.violations) found.push(`${name}: ${v.id}, ${v.nodes[0].html.slice(0, 120)}`);
    };
    await (part === 'main screens' ? walkMain(page, visit) : walkDraft(page, visit, part));
    assert.deepEqual(found, []); assert.deepEqual(problems, []);
  });
}
