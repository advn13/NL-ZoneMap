"""Collect contact-form, vacancy and service links from public Dovida pages."""
import concurrent.futures
import datetime as dt
import html
import json
import re
from urllib.parse import urljoin, urlparse
from html.parser import HTMLParser
from prepare import PUBLIC, OFFICES, download, json_bytes, write


class OfficePage(HTMLParser):
    def __init__(self, url, page):
        super().__init__()
        self.url, self.ids, self.links = url, set(), []
        self.anchor = None
        self.feed(page)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        if tag == 'a':
            self.anchor = [urljoin(self.url, attrs.get('href', '')), '']

    def handle_data(self, value):
        if self.anchor is not None:
            self.anchor[1] += value

    def handle_endtag(self, tag):
        if tag == 'a' and self.anchor is not None:
            self.links.append(self.anchor)
            self.anchor = None


def links_for(office):
    page = download(office['link']).decode('utf-8')
    parsed = OfficePage(office['link'], page)
    links = list(dict.fromkeys(html.unescape(urljoin(office['link'], value)) for value in
                              re.findall(r'''href=["']([^"']+)["']''', page)))
    local = [url for url in links if url.startswith(office['link'])]
    contact = office['link']
    if not re.search(r'''id=["']formulier["']''', page):
        contact = next(url for url in local if 'contact' in url)
        page = download(contact).decode('utf-8')
    if re.search(r'''id=["']formulier["']''', page):
        contact = contact.split('#')[0] + '#formulier'
    elif re.search(r'''id=["']gform_wrapper_\d+["']''', page):
        contact = contact.split('#')[0] + '#' + re.search(r'''id=["'](gform_wrapper_\d+)["']''', page)[1]
    else:
        # Some offices publish contact details only; use Dovida's public enquiry form.
        contact = 'https://dovida.nl/aanvragen/#formulier'
        if not re.search(r'''id=["']formulier["']''', download(contact).decode('utf-8')):
            raise ValueError('No verified contact form: ' + office['title'])
    vacancies = next((url for url in local if any(word in url for word in
                     ('vacatur', 'functieoverzicht', 'werken-bij'))), office.get('ats'))
    if not vacancies or urlparse(vacancies).scheme != 'https' or urlparse(vacancies).hostname not in ('dovida.nl', 'eu-1.fountain.com'):
        raise ValueError('No verified vacancy destination: ' + office['title'])
    def section(anchors, words, fallback):
        for anchor in anchors:
            if anchor in parsed.ids:
                return office['link'] + '#' + anchor
        return next((url for url, label in parsed.links if url.startswith(office['link'])
                     and any(word in (url + ' ' + label).lower() for word in words)), fallback)

    services = section(['diensten'], ['diensten'], 'https://dovida.nl/onze-diensten/')
    vacancies = section(['vacatures'], [], vacancies)
    return {'officeId': str(office['id']), 'source': office['link'],
            'contact': contact, 'services': services, 'vacancies': vacancies}


if __name__ == '__main__':
    offices = json.loads(download(OFFICES))
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
        records = list(executor.map(links_for, offices))
    write(PUBLIC / 'data/office-links.json', json_bytes({
        'retrievedAt': dt.datetime.now(dt.timezone.utc).isoformat(), 'offices': records}))
    print(f'Verified contact-form, vacancy and service links for {len(records)} offices.')
