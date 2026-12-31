// CI smoke test: starts the real app, visits every page and saves screenshots. Fails on renderer errors.
const { _electron } = require('playwright-core');
const fs = require('node:fs');

(async () => {
  fs.mkdirSync('screenshots', { recursive: true });
  const app = await _electron.launch({ args: ['.'] });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForSelector('.drive', { timeout: 90000 });
  for (const id of ['dashboard', 'health', 'scan', 'format', 'partitions', 'heads', 'monitor', 'settings', 'reports']) {
    await page.click(`[data-page=${id}]`);
    await page.waitForTimeout(id === 'dashboard' || id === 'monitor' ? 5000 : 1500);
    await page.screenshot({ path: `screenshots/${id}.png` });
  }
  await page.click('[data-page=scan]');
  await page.getByText('اسکن سریع (نمونه‌برداری)').click();
  await page.getByText('100%').first().waitFor({ timeout: 120000 });
  await page.screenshot({ path: 'screenshots/scan-done.png' });
  await page.click('[data-page=dashboard]');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'screenshots/dashboard-after-scan.png' });
  console.log(await page.locator('.r3').innerText());
  await app.close();
  if (errors.length) throw new Error(errors.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
