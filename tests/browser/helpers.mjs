// Opens dist/index.html from disk with the network off. Run `npm run build` first.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

export const file = new URL('../../dist/index.html', import.meta.url).href;
const preset = process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium';
const shots = process.env.SHOTS;
export const launch = () => chromium.launch(existsSync(preset) ? { executablePath: preset } : { channel: 'chrome' });
export const shot = (page, name, fullPage = false) => shots && page.screenshot({ path: join(shots, name + '.png'), fullPage });
export const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
export const opener = (getBrowser) => async (viewport, options = {}) => {
  const context = await getBrowser().newContext({ viewport, offline: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('request', (r) => /^https?:/.test(r.url()) && problems.push('network: ' + r.url()));
  await page.goto(file);
  return { page, context, problems };
};
