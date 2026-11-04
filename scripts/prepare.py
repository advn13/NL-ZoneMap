"""Download public map assets. Run: python scripts/prepare.py [--year 2024]."""
import argparse
import datetime as dt
import json
from pathlib import Path
import re
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
OFFICES = 'https://dovida.nl/wp-json/dovida/v1/local-offices/local-offices'
GEOMETRY = 'https://api.pdok.nl/cbs/postcode4/ogc/v1/collections/postcode4/items'


def download(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'DovidaCoverageMap/1.0'})
    with urllib.request.urlopen(request, timeout=90) as response:
        return response.read()


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_bytes(value)
    temp.replace(path)


def json_bytes(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8')


def rounded(value):
    if isinstance(value, list):
        return [rounded(item) for item in value]
    return round(value, 6)


def prepare(year, offices_only=False):
    offices = json.loads(download(OFFICES))
    if not isinstance(offices, list) or not offices:
        raise ValueError('Empty or invalid office response; existing data preserved.')
    assignments = {}
    aliases = []
    office_ids = set()
    for office in offices:
        if not isinstance(office, dict) or not office.get('id') or not isinstance(office.get('title'), str) or not isinstance(office.get('zipcodes'), list):
            raise ValueError('Unexpected office schema')
        if str(office['id']) in office_ids:
            raise ValueError('Duplicate office')
        office_ids.add(str(office['id']))
        for record in office['zipcodes']:
            if not isinstance(record, dict) or not isinstance(record.get('zipcode'), str):
                raise ValueError('Unexpected postcode schema')
            if record.get('deleted_at'):
                continue
            code = record['zipcode'].strip()
            if not re.fullmatch(r'[1-9][0-9]{3}', code):
                # The public finder includes named-region aliases in its zipcode column.
                aliases.append({'officeId': office['id'], 'alias': code})
                continue
            if str(record.get('location_id')) != str(office['id']):
                raise ValueError('Incorrect office assignment for ' + code)
            if code in assignments and assignments[code] != office['id']:
                raise ValueError('Conflicting assignments for ' + code)
            assignments[code] = office['id']
    if not assignments:
        raise ValueError('No valid postcode assignments')

    path = ROOT / '.cache' / 'build' / 'pc4.geojson'
    if offices_only:
        saved = json.loads((PUBLIC / 'data/pc4.topojson').read_text(encoding='utf-8'))
        year = saved['sourceYear']
        collection = {'features': [{'properties': geometry['properties']} for geometry in saved['objects']['pc4']['geometries']]}
    elif path.exists() and json.loads(path.read_text(encoding='utf-8')).get('sourceYear') == year:
        collection = json.loads(path.read_text(encoding='utf-8'))
    else:
        url = f'{GEOMETRY}?f=json&jaarcode={year}&limit=1000'
        features = {}
        while url:
            page = json.loads(download(url))
            for feature in page['features']:
                props = feature['properties']
                code = str(props['postcode'])
                if props['jaarcode'] != year or code in features:
                    raise ValueError('Unexpected year or repeated geometry: ' + code)
                geometry = feature['geometry']
                if geometry['type'] not in ('Polygon', 'MultiPolygon'):
                    raise ValueError('Unexpected geometry')
                geometry['coordinates'] = rounded(geometry['coordinates'])
                features[code] = {'type': 'Feature', 'properties': {'pc4': code}, 'geometry': geometry}
            print(f'Official PC4 polygons: {len(features)}', flush=True)
            url = next((link['href'] for link in page.get('links', []) if link['rel'] == 'next'), None)
            if url and not url.startswith(GEOMETRY + '?'):
                raise ValueError('Unexpected pagination host')
        if len(features) < 4000:
            raise ValueError('Incomplete national geometry; existing data preserved.')
        collection = {'type': 'FeatureCollection', 'sourceYear': year,
                      'source': GEOMETRY, 'attribution': 'CBS / Esri Nederland',
                      'features': list(features.values())}

    geometry_codes = {f['properties']['pc4'] for f in collection['features']}
    timestamp = dt.datetime.now(dt.timezone.utc).isoformat()
    # Keep only public, map-relevant fields; no recruitment metadata or original workbooks.
    clean_offices = [{key: office.get(key) for key in
                     ('id', 'title', 'link', 'contact', 'phone', 'mail', 'zipcodes')} for office in offices]
    for office in clean_offices:
        office['zipcodes'] = [{key: record.get(key) for key in
                              ('zipcode', 'location_id', 'city', 'region')}
                             for record in office['zipcodes'] if not record.get('deleted_at')]
    report = {'retrievedAt': timestamp, 'geometryYear': year, 'officeCount': len(offices),
              'uniqueCoveredPC4': len(assignments), 'polygonCount': len(geometry_codes),
              'nonPostcodeSearchAliases': aliases,
              'mappedPC4WithoutGeometry': sorted(set(assignments) - geometry_codes),
              'sources': {'offices': OFFICES, 'geometry': GEOMETRY}}
    assets = {
        'vendor/leaflet.js': 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
        'vendor/LEAFLET-LICENSE.txt': 'https://unpkg.com/leaflet@1.9.4/LICENSE',
    }
    for name, url in assets.items():
        if not (PUBLIC / name).exists():
            write(PUBLIC / name, download(url))
    if not offices_only:
        write(path, json_bytes(collection))
    write(PUBLIC / 'data' / 'offices-snapshot.json', json_bytes({'retrievedAt': timestamp, 'offices': clean_offices}))
    write(PUBLIC / 'data' / 'sources.json', json_bytes(report))
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--year', type=int, default=2024)
    parser.add_argument('--offices-only', action='store_true', help='Refresh office data without downloading or changing geometry')
    args = parser.parse_args()
    prepare(args.year, args.offices_only)
