"""GEOS dissolve and independent coverage validation; Shapely is build-only."""
import json
import sys
from shapely import make_valid, union_all
from shapely.geometry import shape, mapping, MultiPolygon
from shapely.validation import explain_validity

payload = json.load(sys.stdin)
invalid = []
coverage = {}
def polygonal(geometry):
    if geometry.geom_type == 'Polygon':
        return [geometry]
    if hasattr(geometry, 'geoms'):
        return [polygon for part in geometry.geoms for polygon in polygonal(part)]
    return []

for feature in payload['postcodes']['features']:
    code = feature['properties']['pc4']
    geometry = shape(feature['geometry'])
    if not geometry.is_valid:
        invalid.append({'pc4': code, 'reason': explain_validity(geometry)})
    # Keep all polygonal pieces; collapsed zero-area lines are not territory.
    coverage[code] = union_all(polygonal(make_valid(geometry)))
maximum = 0
for feature in payload['regions']['features']:
    codes = payload['officeCodes'][feature['properties']['office_id']]
    expected = union_all([coverage[code] for code in codes if code in coverage])
    result = MultiPolygon(polygonal(expected))
    assert not result.is_empty and result.is_valid
    feature['geometry'] = mapping(result)
    # Verify serialized output against an independently collected assigned union.
    difference = shape(feature['geometry']).symmetric_difference(expected).area
    assert difference <= 1e-12
    maximum = max(maximum, difference)
json.dump({'regions': payload['regions'], 'invalidSourcePolygons': invalid,
           'maxSymmetricDifferenceSquareDegrees': maximum}, sys.stdout)
