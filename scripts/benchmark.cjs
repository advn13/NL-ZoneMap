// Run against an already served site. No routes/mocks: browser caching stays enabled.
const fs = require('node:fs');
const path = require('node:path');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve('.cache/browsers');
const { chromium } = require('playwright');
const root = process.env.TEST_BASE_URL || 'http://localhost:8000/';
(async () => {
  const browser = await chromium.launch();
  const rows = [];
  try {
    for (let run = 0; run < 3; run++) {
      const context = await browser.newContext();
      const page = await context.newPage();
      for (const cache of ['cold', 'warm']) {
        const started = performance.now();
        await page.goto(root);
        await page.locator('#map-message').waitFor({ state: 'hidden', timeout: 60000 });
        await page.locator('body[data-source-state="live"]').waitFor({ timeout: 40000 });
        const readyMs = performance.now() - started;
        const metrics = await page.evaluate(async () => {
          const resources = performance.getEntriesByType('resource').filter(r => r.name.startsWith(location.origin));
          const geometry = await (await fetch('data/pc4.topojson')).json();
          const start = performance.now();
          topojson.feature(geometry, geometry.objects.pc4);
          topojson.merge(geometry, geometry.objects.pc4.geometries);
          return { geometryMs: performance.now() - start, localTransferBytes: resources.reduce((n, r) => n + r.transferSize, 0) };
        });
        const interaction = performance.now();
        await page.locator('#search').fill('1011');
        await page.locator('#search').press('Enter');
        await page.getByRole('heading', { name: 'Dovida Amsterdam', exact: true }).waitFor();
        rows.push({ run, cache, readyMs, ...metrics, searchMs: performance.now() - interaction });
      }
      await context.close();
    }
    console.log(JSON.stringify({ root, rows }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
