// Release regression checks for hostile source content and external-media failure.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve('.cache/browsers');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try {
  const page=await browser.newPage();
  const offices=JSON.parse(fs.readFileSync('public/data/offices-snapshot.json')).offices;
  const office=offices.find(o=>String(o.id)==='779');office.title='<img src=x onerror="window.injected=true">';office.link='javascript:window.injected=true';
  await page.route('https://dovida.nl/wp-content/**',r=>r.abort());
  await page.route('**/wp-json/dovida/v1/local-offices/local-offices',r=>r.fulfill({json:offices}));
  await page.goto(process.env.TEST_BASE_URL||'http://127.0.0.1:8000/');
  await page.locator('body[data-source-state="live"]').waitFor();
  await page.locator('#search').fill('1011');await page.locator('#search').press('Enter');
  assert.equal(await page.locator('#details h2').innerText(),office.title);
  assert.equal(await page.locator('#details img').count(),0);
  assert.equal(await page.evaluate(()=>window.injected),undefined);
  assert.equal(await page.locator('a[href^="javascript:"]').count(),0);
  await page.locator('#reset-map').click();assert.equal(await page.locator('#reset-map').innerText(),'Heel Nederland');
  console.log('PASS: hostile API content escaped, unsafe links rejected, reset usable with unavailable external media.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
