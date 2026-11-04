// Lossless shared-boundary topology; runtime office assignments can change freely.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { topology } = require('./vendor/topojson-server.cjs');
const { feature } = require('../public/vendor/topojson-client.js');
const root = path.resolve(__dirname, '..');
const source = JSON.parse(fs.readFileSync(path.join(root, '.cache/build/pc4.geojson')));
const output = topology({ pc4: source });
output.sourceYear = source.sourceYear;
output.attribution = source.attribution;
const originalBytes = Buffer.byteLength(JSON.stringify(output));
const reference = feature(output, output.objects.pc4);
// Source preparation rounds to six decimals. Encode that exact grid, without
// quantization or simplification of boundaries; shared arc references stay intact.
output.transform = { scale: [0.000001, 0.000001], translate: [0, 0] };
output.arcs = output.arcs.map(arc => {
  let x = 0, y = 0;
  return arc.map(([lng, lat]) => {
    const nextX = Math.round(lng * 1e6), nextY = Math.round(lat * 1e6);
    assert(Math.abs(lng - nextX / 1e6) < 1e-12 && Math.abs(lat - nextY / 1e6) < 1e-12,
      'Source exceeds six-decimal precision');
    const delta = [nextX - x, nextY - y]; x = nextX; y = nextY;
    return delta;
  });
});
// Topology may rotate ring starting points. Compare against its unencoded form.
const decoded = feature(output, output.objects.pc4);
const canonical = value => JSON.parse(JSON.stringify(value, (_, v) => typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
assert.deepEqual(canonical(decoded), canonical(reference), 'Decoded geometry changed');
assert.equal(decoded.features.length, source.features.length);
assert(Buffer.byteLength(JSON.stringify(output)) < originalBytes, 'Encoding did not shrink topology');
const destination = path.join(root, 'public/data/pc4.topojson');
fs.writeFileSync(destination + '.tmp', JSON.stringify(output));
fs.renameSync(destination + '.tmp', destination);
console.log(`${output.objects.pc4.geometries.length} PC4s, ${output.arcs.length} shared arcs; ${fs.statSync(destination).size} bytes`);
