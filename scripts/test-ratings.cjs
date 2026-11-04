const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateProfile } = require('./refresh-ratings.cjs');
const row = { name: 'Dovida Test', url: 'https://www.zorgkaartnederland.nl/zorginstelling/dovida-test-123', score: '9.5', count: '1.234 waarderingen' };
assert.equal(validateProfile(row).reviewCount, 1234);
assert.equal(validateProfile({ ...row, score: '-', count: '0 waarderingen' }).score, null);
for (const change of [{ score: '' }, { score: '11' }, { score: '-', count: '2 waarderingen' }, { count: 'unknown' }, { url: 'https://example.com/zorginstelling/test-123' }]) assert.throws(() => validateProfile({ ...row, ...change }));
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, '..', name), 'utf8'));
const data = read('public/data/office-ratings.json');
const offices = read('public/data/offices-snapshot.json').offices;
assert.ok(Number.isFinite(Date.parse(data.retrievedAt)));
assert.deepEqual(data.offices.map(o => o.officeId).sort(), offices.map(o => String(o.id)).sort());
const ids = new Set();
for (const office of data.offices) {
  assert.ok(office.profiles.length);
  for (const p of office.profiles) {
    assert.notEqual(p.profileId, data.organisation.profileId);
    assert.ok(!ids.has(p.profileId)); ids.add(p.profileId);
    assert.equal(validateProfile({ ...p, score: p.score === null ? '-' : String(p.score), count: `${p.reviewCount} waarderingen` }).profileId, p.profileId);
  }
}
assert.equal(data.offices.find(o => o.officeId === '800').profiles.length, 2);
console.log(`PASS: rating validation, ${data.offices.length} office mappings, separate location scores and unrated profile.`);
