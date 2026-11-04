// Public search HTML only; no account, API credentials, or review text.
const fs = require('node:fs/promises');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const SOURCE = 'https://www.zorgkaartnederland.nl/?zoekterm=Dovida';
const NATIONAL_ID = '10004387';

function validateProfile(row) {
  const url = new URL(row.url);
  const id = url.pathname.match(/-(\d+)$/)?.[1];
  if (url.origin !== 'https://www.zorgkaartnederland.nl' || !url.pathname.startsWith('/zorginstelling/') || !id || !row.name.startsWith('Dovida')) throw new Error('Unexpected profile');
  const countText = row.count.trim().match(/^([\d.]+)\s+waardering(?:en)?$/);
  const scoreText = row.score.trim();
  const reviewCount = countText ? Number(countText[1].replaceAll('.', '')) : NaN;
  const score = scoreText === '-' ? null : Number(scoreText.replace(',', '.'));
  if (!Number.isSafeInteger(reviewCount) || reviewCount < 0 || (score === null ? reviewCount !== 0 : !/^\d{1,2}(?:[.,]\d)?$/.test(scoreText) || score < 1 || score > 10 || reviewCount === 0)) throw new Error(`Invalid rating: ${row.name}`);
  return { profileId: id, name: row.name, url: url.href, score, reviewCount };
}

async function main() {
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const mapping = JSON.parse(await fs.readFile(path.join(__dirname, 'zorgkaart-profiles.json'), 'utf8'));
  const snapshot = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/offices-snapshot.json'), 'utf8'));
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed'), ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
  const profiles = new Map();
  try {
    const page = await browser.newPage();
    const queue = [SOURCE], visited = new Set();
    let expected;
    while (queue.length) {
      const url = queue.shift();
      if (visited.has(url)) continue;
      if (visited.size >= 10) throw new Error('Unexpected pagination; previous snapshot retained');
      visited.add(url);
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      if (response && !response.ok()) throw new Error(`Search returned HTTP ${response.status()}`);
      await page.locator('.filter-result').first().waitFor({ timeout: 15000 });
      const result = await page.evaluate(() => ({
        total: document.querySelector('h1')?.textContent.trim().match(/^(\d+) zorgaanbieders/)?.[1],
        rows: [...document.querySelectorAll('.filter-result')].map(el => ({
          name: el.querySelector('.filter-result__name')?.textContent.trim(),
          url: el.querySelector('.filter-result__name')?.href,
          score: el.querySelector('.filter-result__score')?.textContent.trim(),
          count: el.querySelector('.filter-result__body__right p')?.textContent.trim(),
        })),
        pages: [...document.querySelectorAll('a[href]')].map(a => a.href).filter(href => {
          const u = new URL(href);
          return u.origin === location.origin && u.pathname === '/' && u.searchParams.get('zoekterm') === 'Dovida' && /^\d+$/.test(u.searchParams.get('p') || '');
        }),
      }));
      if (!result.total || (expected && expected !== Number(result.total))) throw new Error('Search total changed; retry refresh');
      expected = Number(result.total);
      console.log(`Read ${url}: ${result.rows.length} results; first ${result.rows[0]?.name}`);
      for (const row of result.rows) {
        const profile = validateProfile(row);
        if (profiles.has(profile.profileId)) throw new Error('Duplicate result; retry refresh');
        profiles.set(profile.profileId, profile);
      }
      for (const next of result.pages) {
        const u = new URL(next);
        // Page 1 is the already-visited unpaginated search URL.
        if (u.searchParams.get('p') === '1') continue;
        const canonical = `${SOURCE}&p=${Number(u.searchParams.get('p'))}`;
        if (!visited.has(canonical) && !queue.includes(canonical)) queue.push(canonical);
      }
    }
    if (profiles.size !== expected) throw new Error(`Incomplete search: ${profiles.size}/${expected}`);
    const assigned = new Set([NATIONAL_ID]);
    const offices = snapshot.offices.map(office => {
      const ids = mapping[String(office.id)];
      if (!ids?.length) throw new Error(`Missing profile mapping: ${office.title}`);
      return { officeId: String(office.id), profiles: ids.map(id => {
        if (!profiles.has(id) || assigned.has(id)) throw new Error(`Missing or duplicate mapped profile: ${id}`);
        assigned.add(id); return profiles.get(id);
      }) };
    });
    if (!profiles.has(NATIONAL_ID) || [...profiles.keys()].some(id => !assigned.has(id))) throw new Error('New/unmapped profile; review scripts/zorgkaart-profiles.json');
    const result = { retrievedAt: new Date().toISOString(), source: SOURCE, organisation: profiles.get(NATIONAL_ID), offices };
    const target = path.join(ROOT, 'public/data/office-ratings.json');
    await fs.writeFile(target + '.tmp', JSON.stringify(result, null, 2) + '\n');
    await fs.rename(target + '.tmp', target);
    console.log(`Saved ${profiles.size} profiles for ${offices.length} offices (${visited.size} public pages).`);
  } finally { await browser.close(); }
}
module.exports = { validateProfile };
if (require.main === module) main().catch(error => { console.error(`Ratings refresh failed; previous snapshot retained: ${error.message}`); process.exitCode = 1; });
