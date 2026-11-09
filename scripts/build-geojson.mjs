// Export the same full-resolution territories as the map, without display cleanup.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { indexOffices, isPC4 } from '../public/model.mjs';
const require = createRequire(import.meta.url);
const { feature } = require('../public/vendor/topojson-client.js');
const directory = new URL('../public/data/', import.meta.url);
const read = name => JSON.parse(fs.readFileSync(new URL(name, directory)));
const topology = read('pc4.topojson');
const raw = read('offices-snapshot.json').offices;
const geometries = topology.objects.pc4.geometries;
const postcodes = feature(topology, topology.objects.pc4);
assert.equal(postcodes.type, 'FeatureCollection');
assert.equal(postcodes.features.length, geometries.length);
assert.equal(new Set(postcodes.features.map(f => f.properties.pc4)).size, geometries.length);
const claims = new Map();
for (const office of raw) for (const row of office.zipcodes) {
  const code = row.zipcode.trim();
  if (row.deleted_at || !isPC4(code)) continue;
  if (!claims.has(code)) claims.set(code, new Set());
  claims.get(code).add(String(office.id));
}
const conflicts = [...claims].filter(([, ids]) => ids.size > 1).map(([pc4, ids]) => ({ pc4, office_ids: [...ids].sort() }));
// Report every conflict before the shared application validator rejects publication.
if (conflicts.length) console.error(JSON.stringify({ conflictingAssignments: conflicts }, null, 2));
const { offices, postcodes: assignments } = indexOffices(raw);
const codes = new Set(postcodes.features.map(f => f.properties.pc4));
const report = {
  sourceYear: topology.sourceYear,
  postcodeCount: codes.size,
  officeCount: offices.size,
  conflictingAssignments: conflicts,
  unassignedPostcodes: [...codes].filter(code => !assignments.has(code)).sort(),
  assignedPostcodesWithoutGeometry: [...assignments.keys()].filter(code => !codes.has(code)).sort()
};
let regions = { type: 'FeatureCollection', features: [...offices.values()].map(office => {
  const selected = geometries.filter(g => assignments.get(g.properties.pc4)?.officeId === office.id);
  assert(selected.length, `Office ${office.id} has no geometry; cannot invent a territory`);
  return { type: 'Feature', properties: { office_id: office.id, office_name: office.title }, geometry: null };
}) };
const polygons = geometry => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
function validate(collection) {
  assert.equal(collection.type, 'FeatureCollection');
  for (const f of collection.features) {
    assert.equal(f.type, 'Feature');
    assert(['Polygon', 'MultiPolygon'].includes(f.geometry.type));
    assert(polygons(f.geometry).length);
    for (const rings of polygons(f.geometry)) {
      assert(rings.length);
      for (const ring of rings) {
        assert(ring.length >= 4);
        assert.deepEqual(ring[0], ring.at(-1));
        for (const p of ring) assert(p.length === 2 && p.every(Number.isFinite) && p[0] > 3 && p[0] < 8 && p[1] > 50 && p[1] < 54, 'Expected Netherlands WGS84 longitude/latitude');
      }
    }
  }
}
const dissolved = JSON.parse(execFileSync(process.env.PYTHON || 'python', [new URL('./dissolve-geojson.py', import.meta.url).pathname], {
  input: JSON.stringify({ postcodes, regions, officeCodes: Object.fromEntries([...offices.values()].map(o => [o.id, [...o.codes]])) }),
  maxBuffer: 100 * 1024 * 1024
}));
regions = dissolved.regions;
validate(postcodes);
validate(regions);
assert.deepEqual(regions.features.map(f => f.properties), [...offices.values()].map(o => ({ office_id: o.id, office_name: o.title })));
assert.deepEqual(postcodes, feature(topology, topology.objects.pc4));
for (const f of postcodes.features) assert(typeof f.properties.pc4 === 'string' && isPC4(f.properties.pc4));
report.invalidSourcePolygons = dissolved.invalidSourcePolygons;
report.validation = { symmetricDifferenceToleranceSquareDegrees: 1e-12, maxSymmetricDifferenceSquareDegrees: dissolved.maxSymmetricDifferenceSquareDegrees };
// --check compares committed outputs, allowing npm test to catch stale exports.
for (const [name, value] of Object.entries({ 'pc4.geojson': postcodes, 'dovida-office-regions.geojson': regions, 'geojson-report.json': report })) {
  if (process.argv.includes('--check')) assert.deepEqual(read(name), value, `Stale ${name}; run npm run build:geojson`);
  else { const file = new URL(name, directory); fs.writeFileSync(new URL(name + '.tmp', directory), JSON.stringify(value)); fs.renameSync(new URL(name + '.tmp', directory), file); }
}
console.log(`PASS: ${codes.size} postcodes, ${regions.features.length} offices; ${conflicts.length} conflicts, ${report.unassignedPostcodes.length} unassigned, ${report.assignedPostcodesWithoutGeometry.length} missing geometry, ${report.invalidSourcePolygons.length} invalid source polygons; coverage difference ${dissolved.maxSymmetricDifferenceSquareDegrees} square degrees. See public/data/geojson-report.json.`);
