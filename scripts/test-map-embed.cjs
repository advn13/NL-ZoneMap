const assert = require('node:assert/strict');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= require('node:path').resolve('.cache/browsers');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({headless:true});
  try {
    for (const width of [375, 1200]) {
      const page = await browser.newPage({viewport:{width,height:500}});
      const errors = [];
      // Isolate interaction checks from the external tile service.
      await page.route('https://basemaps.cartocdn.com/**', route => route.fulfill({
        contentType:'image/png',
        body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=', 'base64')
      }));
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(new URL('map.html?office=786', process.env.TEST_BASE_URL || 'http://127.0.0.1:8000/').href);
      await page.locator('.office-marker').first().waitFor();
      assert(await page.locator('.leaflet-tile-pane img').first().getAttribute('src').then(src => src.startsWith('https://basemaps.cartocdn.com/rastertiles/voyager/')));
      await page.waitForFunction(() => document.getElementById('map-message').hidden);
      assert.equal(await page.locator('.map-shell').evaluate(el => el.getBoundingClientRect().height), 500);
      assert.equal(await page.locator('body').evaluate(el => el.scrollHeight), 500);
      assert.match(await page.locator('#selection').innerText(), /Dovida/);
      await page.locator('#reset-map').click();
      assert.equal(await page.locator('.office-marker.is-selected').count(), 0);
      await page.locator('.office-marker').first().focus();
      await page.keyboard.press('Enter');
      assert.match(await page.locator('#selection').innerText(), /Dovida/);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Map-only embed: sizing, selection, reset and initial office passed at mobile and desktop widths.');
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
