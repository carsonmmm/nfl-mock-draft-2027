// Goes through every screen and dialog, and calls visit(name) at each one.
export async function walkMain(page, visit) {
  const nav = (n) => page.getByRole('button', { name: n, exact: true }).click(), esc = () => page.keyboard.press('Escape');
  await visit('order');
  await page.locator('.row-main').first().click(); await visit('order-open');
  await page.getByRole('button', { name: 'Odds', exact: true }).click(); await page.locator(".odds[aria-busy='false']").waitFor(); await visit('odds');
  await nav('Big board'); await visit('board'); await page.locator('.p-row').first().click(); await visit('prospect'); await esc();
  await nav('NFL players'); await visit('players'); await page.locator('.p-row').nth(1).click(); await visit('player'); await esc();
  await page.getByRole('button', { name: 'How ratings work' }).click(); await visit('formula'); await esc();
  await nav('Picks by team'); await visit('teams'); await nav('Settings'); await visit('settings');
}
export async function walkDraft(page, visit, mode) {
  const nav = (n) => page.getByRole('button', { name: n, exact: true }).click(), esc = () => page.keyboard.press('Escape');
  const set = (g, n) => page.getByRole('group', { name: g }).getByRole('button', { name: n, exact: true }).click();
  await nav('Mock draft'); if (mode === 'fantasy') { await set('Draft type', 'Fantasy Draft'); await set('Draft order', 'Custom'); }
  await page.getByRole('checkbox', { name: 'New York Jets' }).check(); await set('AI speed', 'Instant'); await set('Pick timer', 'Off'); await set('AI trades', 'Many');
  if (mode === 'fantasy') await set('Rounds', '22, starters');
  await visit(mode + '-setup'); await page.getByRole('button', { name: 'Start draft' }).click(); await page.locator('.on-clock.mine').waitFor();
  await visit(mode + '-room');
  const row = (i) => page.locator('.d-row').nth(i);
  await row(0).getByRole('button', { name: /^Queue/ }).click(); await row(1).getByRole('checkbox').check(); await row(2).getByRole('checkbox').check();
  await page.getByRole('group', { name: 'Panel' }).getByRole('button', { name: /^Queue/ }).click(); await visit(mode + '-queue');
  await set('Panel', 'My rankings'); await page.getByRole('button', { name: /^Start from/ }).click(); await visit(mode + '-ranks');
  await page.getByRole('button', { name: 'Compare 2 players' }).click(); await visit(mode + '-compare'); await esc(); await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await set('Panel', 'Team'); await page.getByRole('button', { name: 'Find trade-down offers' }).click(); await visit(mode + '-offers');
  await page.getByRole('button', { name: 'Propose a trade' }).click(); await page.getByLabel('Trade with').selectOption({ index: 3 }); await visit(mode + '-trade'); await esc();
  for (let i = 0; i < 3; i++) { await row(4 + i * 3).getByRole('button', { name: /^Draft / }).click(); await page.waitForTimeout(100); }
  await visit(mode + '-room2');
  await set('View', 'Draft board'); await visit(mode + '-board'); await page.getByRole('group', { name: 'View' }).getByRole('button', { name: /^Trades/ }).click(); await visit(mode + '-trades');
  if (mode === 'fantasy') { page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: 'Auto-complete' }).click(); }
  else { await set('View', 'Best available'); for (let i = 0; i < 40 && await page.locator('.on-clock.mine').count(); i++) { await row(0).getByRole('button', { name: /^Draft / }).click(); await page.waitForTimeout(80); } await page.getByRole('button', { name: 'See results' }).click().catch(() => {}); }
  await page.getByRole('heading', { name: 'Draft results' }).waitFor(); await visit(mode + '-results');
  for (const t of ['All teams', 'Every pick']) { await nav(t); await visit(mode + '-' + t.replace(' ', '')); }
  await page.getByRole('button', { name: /^Trades \(/ }).click(); await visit(mode + '-resTrades');
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.copied = t; }; });
  await page.getByRole('button', { name: 'Copy link' }).click(); await page.waitForFunction(() => window.copied); await visit(mode + '-link');
  await page.evaluate(() => { location.hash = new URL(window.copied).hash; }); await page.getByRole('heading', { name: 'Shared draft' }).waitFor(); await visit(mode + '-shared');
}
