const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve('.cache/browsers');
const { chromium } = require('playwright');
const root = (process.env.TEST_BASE_URL || 'http://127.0.0.1:8000/').replace(/\/?$/, '/');
const offices = JSON.parse(fs.readFileSync('public/data/offices-snapshot.json')).offices;
(async () => {
  const browser = await chromium.launch({headless:true});
  fs.mkdirSync('.cache/qa',{recursive:true});
  try {
    for (const width of [375,1440]) {
      const page = await browser.newPage({viewport:{width,height:1000}}), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/wp-json/dovida/v1/local-offices/local-offices',r=>r.fulfill({json:offices}));
      await page.route('**/locatieserver/**',r=>r.fulfill({json:{response:{docs:[{weergavenaam:'Amsterdam, Noord-Holland',woonplaatsnaam:'Amsterdam',type:'woonplaats'},{weergavenaam:'Amsterdam-Zuidoost, Noord-Holland',woonplaatsnaam:'Amsterdam',type:'woonplaats'}]}}}));
      await page.goto(root);
      await page.locator('.office-marker').first().waitFor();
      await page.locator('#search').fill('1011AB'); await page.locator('#search').press('Enter');
      await page.getByRole('heading',{name:'Dovida Amsterdam',exact:true}).waitFor();
      assert(new URL(page.url()).searchParams.get('postcode')==='1011');
      assert(await page.locator('#region-status').innerText());
      assert.equal(await page.locator('#details .primary-link').count(),1);
      if (width===375) {
        assert.notEqual(await page.locator('#regional-map').getAttribute('open'),null);
        const search=await page.locator('.finder-search').boundingBox(), result=await page.locator('#details').boundingBox();
        const mapBox=await page.locator('#regional-map').boundingBox();
        assert(result.y>=mapBox.y+mapBox.height,'Mobile result follows the map consistently');
      }
      const panelBefore=await page.locator('#details').boundingBox();
      await page.getByRole('button',{name:'Werken in deze regio',exact:true}).click();
      const panelAfter=await page.locator('#details').boundingBox();
      assert.equal(panelAfter.height,panelBefore.height);
      assert.equal(panelAfter.width,panelBefore.width);
      const preview=await page.frameLocator('.vacancies-frame').locator('.vacancy-row').count(); assert(preview>0);
      const shared=page.url();await page.reload();await page.frameLocator('.vacancies-frame').locator('.vacancy-row').first().waitFor();assert.equal(page.url(),shared);
      await page.getByRole('button',{name:'Wijzig locatie'}).click();
      await page.locator('#search').fill('Amsterdam');
      await page.getByText('Andere plaatsen',{exact:true}).waitFor();
      await page.locator('#search').press('ArrowDown');assert.equal(await page.evaluate(()=>document.activeElement.tagName),'BUTTON');
      await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowUp');
      const outline=await page.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle);assert.notEqual(outline,'none');
      await page.keyboard.press('Enter');await page.getByRole('heading',{name:'Dovida Amsterdam',exact:true}).waitFor();

      await page.locator('#reset-map').click();
      await page.locator('.office-marker').filter({has:page.locator('.office-pin')}).first().press('Enter');
      await page.locator('#details [data-office-id]').waitFor();
      assert(await page.locator('.office-marker.is-selected').count()>0);
      const chosen=await page.locator('#details [data-office-id]').getAttribute('data-office-id');

      await page.locator('#reset-map').click();await page.goBack();
      await page.locator(`#details [data-office-id="${chosen}"]`).waitFor();
      await page.getByRole('button',{name:'Werken in deze regio',exact:true}).click();
      await page.locator('#details').focus();
      await page.screenshot({path:`.cache/qa/finder-v2-${width}.png`,fullPage:true});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Horizontal overflow');
      assert.deepEqual(errors,[]);await page.close();
    }
    const expanded=await browser.newPage();
    await expanded.route('**/wp-json/dovida/v1/local-offices/local-offices',r=>r.fulfill({json:offices}));
    await expanded.goto(root+'?office=786&view=work');
    await expanded.frameLocator('.vacancies-frame').locator('.vacancy-row').first().waitFor();

    assert.equal(await expanded.frameLocator('.vacancies-frame').locator('.vacancy-row').count(),5);
    assert.equal(await expanded.frameLocator('.vacancies-frame').locator('.primary-link').count(),1);
    assert.equal(await expanded.frameLocator('.vacancies-frame').locator('.role-kind').filter({hasText:'Toezichthoudende rol'}).count(),2);
    assert.equal(await expanded.frameLocator('.vacancies-frame').locator('.role-kind').filter({hasText:'Cliëntenraad'}).count(),1);
    // Required visual evidence: the same Zuid-Limburg region at both widths.
    for (const width of [375,1440]) {
      const visual=await browser.newPage({viewport:{width,height:1000}});
      await visual.route('**/wp-json/dovida/v1/local-offices/local-offices',r=>r.fulfill({json:offices}));
      await visual.goto(root+'?office=805');
      await visual.getByRole('heading',{name:'Dovida Zuid-Limburg',exact:true}).waitFor();
      await visual.locator('.office-marker').first().waitFor({state:'attached'});
      await visual.waitForFunction(()=>document.querySelector('.leaflet-control-attribution')?.textContent.includes('PC4'));
      assert.equal(await visual.locator('#details').evaluate(e=>getComputedStyle(e).overflowY),'hidden');
      if(width===375) {
        const contact=await visual.locator('#contact-details').boundingBox(), map=await visual.locator('#regional-map').boundingBox();
        assert(contact.y>=map.y+map.height,'Contact details follow the expandable map');
      }
      await visual.screenshot({path:`.cache/qa/zuid-limburg-${width}.png`,fullPage:true});
      await visual.close();
    }
    const vacancyBody=expanded.frameLocator('.vacancies-frame').locator('body');
    assert(await vacancyBody.evaluate(e=>e.scrollHeight>innerHeight),'Vacancies scroll within iframe');
    await vacancyBody.evaluate(()=>scrollTo(0,document.body.scrollHeight));
    assert(await vacancyBody.evaluate(()=>scrollY>0));
    await expanded.screenshot({path:'.cache/qa/eindhoven-complete-vacancies.png',fullPage:true});
    // A verified zero is different from an unavailable refresh.
    const dataset=JSON.parse(fs.readFileSync('public/data/vacancies.json'));
    for(const status of ['ok','error']) {
      const state=await browser.newPage();
      const fixture={...dataset,refresh_status:status,openings:[],offices:[{officeId:'786',status:'ok',overview_url:'https://dovida.nl/eindhoven/functieoverzicht/'}]};
      await state.route('**/data/vacancies.json',r=>r.fulfill({json:fixture}));
      await state.route('**/wp-json/dovida/v1/local-offices/local-offices',r=>r.abort());
      await state.goto(root+'?office=786&view=work');
      await state.getByRole('heading',{name:'Dovida Eindhoven',exact:true}).waitFor();
      assert.equal(await state.frameLocator('.vacancies-frame').getByText('Op dit moment staan hier geen vacatures online.',{exact:true}).count(),status==='ok'?1:0);
      if(status==='error') await state.frameLocator('.vacancies-frame').getByText('We kunnen het actuele aanbod hier niet volledig controleren.',{exact:true}).waitFor();
      await state.screenshot({path:`.cache/qa/vacancies-${status}.png`,fullPage:true});
      await state.close();
    }
    // No map library at all: directory and postcode results must still work.
    const failed=await browser.newPage({viewport:{width:375,height:900}});
    await failed.route('**/vendor/leaflet.js',r=>r.abort());
    await failed.route('**/wp-json/dovida/v1/local-offices/local-offices',r=>r.abort());
    await failed.goto(root);await failed.locator('#map-message').getByText(/De kaart is niet beschikbaar/).waitFor();
    await failed.locator('.office-directory > details > summary').click();
    await failed.locator('.office-directory a').filter({hasText:'Dovida Amsterdam'}).click();
    await failed.getByRole('heading',{name:'Dovida Amsterdam',exact:true}).waitFor();
    await failed.locator('#search').fill('3511 AB');await failed.locator('#search').press('Enter');
    await failed.getByRole('heading',{name:'Dovida Utrecht',exact:true}).waitFor();
    await failed.locator('#search').fill('9999');await failed.locator('#search').press('Enter');await failed.getByText('Neem contact op om te bespreken wat er mogelijk is op jouw postcode.',{exact:true}).waitFor();
    await failed.screenshot({path:'.cache/qa/finder-v2-map-unavailable.png',fullPage:true});
    console.log('PASS: 375px/1440px, postcode and alternative place search, keyboard/focus, map pin, shared URL/reload/Back, live announcement, mobile order, all vacancies in a scrolling iframe, map-unavailable directory and postcode fallback.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
