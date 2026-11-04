const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve('.cache/browsers');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = (process.env.TEST_BASE_URL || 'http://localhost:8000/').replace(/\/?$/, '/');
fs.mkdirSync('.cache/qa', { recursive: true });
(async () => {
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {});
  try {
    const page = await browser.newPage();
    await page.clock.install();
    const errors = [], missing = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.url().startsWith(root) && response.status() >= 400) missing.push(response.url());
    });
    await page.goto(root);
    await page.locator('#map-message').waitFor({ state: 'hidden', timeout: 60000 });
    await page.locator('body[data-source-state="live"]').waitFor({ timeout: 40000 });
    await page.evaluate(async () => {
      for (const image of document.querySelectorAll('img:not(.leaflet-tile)')) { image.loading = 'eager'; await image.decode(); }
    });
    assert(await page.locator('img:not(.leaflet-tile)').evaluateAll(images => images.every(i => i.naturalWidth > 0 && new URL(i.src).hostname === 'dovida.nl')));
    await page.screenshot({ path: '.cache/qa/release-media.png', fullPage: true });
    const marker = await page.locator('.office-marker').first().elementHandle();
    const refresh = page.waitForResponse('**/wp-json/dovida/v1/local-offices/local-offices');
    await page.clock.fastForward(15 * 60 * 1000);
    await refresh;
    await page.waitForTimeout(100);
    assert(await marker.evaluate(node => node.isConnected), 'Unchanged refresh must preserve marker DOM');
    assert.deepEqual(missing, []); assert.deepEqual(errors, []);
    await page.clock.resume();
    const failed = await browser.newPage();
    await failed.route('https://dovida.nl/wp-content/**', route => route.abort());
    await failed.goto(root);
    await failed.locator('#map-message').waitFor({ state: 'hidden', timeout: 60000 });
    await failed.locator('#search').fill('1011'); await failed.locator('#search').press('Enter');
    await failed.getByRole('heading', { name: 'Dovida Amsterdam', exact: true }).waitFor();
    await failed.getByRole('button', { name: 'Kaart herstellen', exact: true }).click();
    assert.equal(await failed.locator('#details').innerText(), '');
    assert.equal(await failed.locator('#reset-map').innerText(), '↺');
    const hostile = await browser.newPage();
    const offices = JSON.parse(fs.readFileSync('public/data/offices-snapshot.json')).offices;
    const office = offices.find(o => String(o.id) === '779');
    office.title = '<img src=x onerror="window.injected=true">';
    office.link = 'javascript:window.injected=true';
    await hostile.route('**/wp-json/dovida/v1/local-offices/local-offices', route => route.fulfill({ json: offices }));
    await hostile.goto(root);
    await hostile.locator('body[data-source-state="live"]').waitFor();
    await hostile.locator('#search').fill('1011'); await hostile.locator('#search').press('Enter');
    assert.equal(await hostile.locator('#details h2').innerText(), office.title);
    assert.equal(await hostile.locator('#details img').count(), 0);
    assert.equal(await hostile.evaluate(() => window.injected), undefined);
    assert.equal(await hostile.locator('a[href^="javascript:"]').count(), 0);
    console.log('PASS: remote images decode, no missing local resources, stable markers on refresh, usable controls with failed media, hostile feed escaped.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

