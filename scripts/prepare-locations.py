"""Read public Dovida office addresses and geocode exact addresses with PDOK."""
import argparse
import concurrent.futures
import datetime as dt
import html
import json
import re
from pathlib import Path
import urllib.parse
from prepare import PUBLIC, download, json_bytes, write
USE_CACHED_PAGES = False


def address_identity(address):
    address = re.sub(r'\b[1-9]\d{3}\s?[A-Z]{2}\b', '', address)
    address = re.sub(r'^De\s+', '', address, flags=re.I)
    return re.sub(r'[^a-z0-9]', '', address.lower())


def locate(office):
    cache = Path(__file__).resolve().parents[1] / '.cache' / 'office-pages' / (str(office['id']) + '.html')
    if not USE_CACHED_PAGES or not cache.exists():
        write(cache, download(office['link']))
    page = cache.read_text(encoding='utf-8')
    blocks = re.findall(r'<div class="mt-dynamic-address"[^>]*>(.*?)</div>', page, re.S)
    addresses = list(dict.fromkeys(html.unescape(re.sub(r'<[^>]+>', ' ', b)).strip() for b in blocks))
    locations = []
    for address in addresses:
        address = re.sub(r'\s+', ' ', address)
        address = address.rsplit(':', 1)[-1].strip()
        pc = re.search(r'\b([1-9]\d{3})\s?([A-Z]{2})\b', address)
        if not pc:
            raise ValueError(f'Cannot identify exact address for {office["title"]}: {address}')
        postcode = pc[1] + pc[2]
        house = re.search(r'(\d+)(?:\s*[-/]?\s*[A-Za-z0-9]+)?\s*[,]?\s*$', address[:pc.start()])
        params = urllib.parse.urlencode({'q': address, 'fq': ['type:adres', 'postcode:' + postcode], 'rows': 10}, doseq=True)
        result = json.loads(download('https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?' + params))
        docs = [d for d in result['response']['docs'] if address_identity(d['weergavenaam']) == address_identity(address)]
        if not docs and house:
            docs = [d for d in result['response']['docs'] if d.get('postcode') == postcode and str(d.get('huisnummer')) == house[1]]
        if not docs:
            # Some public office pages contain an incorrect postcode. Require the
            # same street, house number and town before accepting a postcode correction.
            params = urllib.parse.urlencode({'q': address[:pc.start()] + address[pc.end():], 'fq': 'type:adres', 'rows': 10})
            result = json.loads(download('https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?' + params))
            docs = [d for d in result['response']['docs'] if address_identity(d['weergavenaam']) == address_identity(address)]
        if not docs:
            raise ValueError(f'No exact street/house/town match for {office["title"]}: {address}')
        point = re.fullmatch(r'POINT\(([-\d.]+) ([-\d.]+)\)', docs[0]['centroide_ll'])
        source_address = address
        if docs[0].get('postcode') and docs[0]['postcode'] != postcode:
            corrected = docs[0]['postcode']
            address = address[:pc.start()] + corrected[:4] + ' ' + corrected[4:] + address[pc.end():]
        locations.append({'address': address, 'sourceAddress': source_address, 'lat': float(point[2]), 'lng': float(point[1]), 'pdokAddress': docs[0]['weergavenaam']})
    return {'officeId': str(office['id']), 'title': office['title'], 'source': office['link'], 'locations': locations}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--use-cached-pages', action='store_true', help='Reuse already retrieved office HTML during development')
    USE_CACHED_PAGES = parser.parse_args().use_cached_pages
    offices = json.loads((PUBLIC / 'data/offices-snapshot.json').read_text(encoding='utf-8'))['offices']
    def checked(office):
        try:
            return locate(office)
        except Exception as error:
            return {'officeId': str(office['id']), 'title': office['title'], 'error': str(error), 'locations': []}
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        records = list(executor.map(checked, offices))
    failures = [r for r in records if 'error' in r]
    if failures:
        raise ValueError(json.dumps(failures, ensure_ascii=False))
    write(PUBLIC / 'data/office-locations.json', json_bytes({'retrievedAt': dt.datetime.now(dt.timezone.utc).isoformat(), 'offices': records}))
    print(json.dumps({'offices': len(records), 'locations': sum(len(r['locations']) for r in records), 'withoutPublicAddress': [r['title'] for r in records if not r['locations']]}, indent=2))
