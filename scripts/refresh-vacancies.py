"""Refresh public vacancies once per build. No third-party Python dependencies.

API pagination is reconciled BEFORE filtering. HTML listings establish additions;
standalone detail pages and active position categories never establish openings.
Unverifiable sources are explicit, and a failed core refresh preserves the snapshot.
"""
import datetime as dt
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit, urlunsplit, urljoin, parse_qsl, urlencode
import urllib.request
from zoneinfo import ZoneInfo
from prepare import PUBLIC, write, json_bytes

BASE = 'https://dovida.nl/wp-json/dovida/v1/'
NATIONAL = 'https://dovida.nl/werken-bij-dovida/'


def text(value):
    return re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', ' ', value or ''))).strip()


def canonical(url):
    parts = urlsplit(url or '')
    query = [(k, v) for k, v in parse_qsl(parts.query) if not k.startswith(('_', 'utm')) and k != 'iso']
    return urlunsplit((parts.scheme, parts.netloc.lower(), parts.path.rstrip('/'), urlencode(query), ''))


def stable_id(url):
    match = re.search(r'easycruit\.com/vacancy/(?:application/)?(\d+)/', url or '')
    return 'EASYCRUIT:' + match[1] if match else canonical(url)


def fetch(url, cache):
    if url not in cache:
        request = urllib.request.Request(url, headers={'User-Agent': 'DovidaFinder/2.0 (+public vacancy reconciliation)'})
        try:
            with urllib.request.urlopen(request, timeout=12) as response:
                cache[url] = (response.url, response.read().decode('utf-8'))
        except Exception as error:
            cache[url] = error
    result = cache[url]
    if isinstance(result, Exception):
        raise result
    return result


def paginated(get):
    first = get(1)
    for key in ('current_page', 'last_page', 'per_page', 'total', 'data'):
        if key not in first:
            raise ValueError('Missing pagination field: ' + key)
    total, last, size = first['total'], first['last_page'], first['per_page']
    if first['current_page'] != 1 or last < 1 or size < 1 or last != max(1, (total + size - 1) // size):
        raise ValueError('Inconsistent first-page pagination')
    rows, pages = [], []
    for number in range(1, last + 1):
        page = first if number == 1 else get(number)  # sequential, once per source page
        if any(page.get(key) != value for key, value in [('current_page', number), ('last_page', last), ('per_page', size), ('total', total)]):
            raise ValueError('Pagination changed or page missing: ' + str(number))
        expected = min(size, total - (number - 1) * size)
        if not isinstance(page['data'], list) or len(page['data']) != expected:
            raise ValueError('Incomplete page: ' + str(number))
        rows.extend(page['data'])
        pages.append({'page': number, 'rows': len(page['data'])})
    unique = {str(row['id']): row for row in rows}
    if len(rows) != total or len(unique) != total:
        raise ValueError(f'API reconciliation failed: total={total}, raw={len(rows)}, unique={len(unique)}')
    return list(unique.values()), {'api_total': total, 'raw_records': len(rows), 'unique_records': len(unique), 'pages': pages}


class Listing(HTMLParser):
    """Read links only inside page content, excluding global navigation/footer."""
    def __init__(self, source):
        super().__init__()
        self.links, self.props, self.parts = [], [], []
        self.anchor, self.skip = None, 0
        self.paragraph, self.last_paragraph = None, ''
        # WordPress renders its page body in this wrapper, after the global menus.
        start = source.find('<div class="entry-content')
        if start < 0:
            start = source.find('<main')
        end = source.find('<footer', max(0, start))
        self.content = source[start:end if end >= 0 else len(source)] if start >= 0 else ''
        self.feed(self.content)

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag in ('script', 'style', 'noscript'):
            self.skip += 1
        if self.skip:
            return
        if attrs.get('data-react-component') == 'JobPostings':
            self.props.append(json.loads(attrs.get('data-react-props', '{}')))
        if tag == 'p':
            self.paragraph = []
        if tag == 'a':
            self.anchor = {'url': attrs.get('href', ''), 'label': '', 'context': self.last_paragraph}

    def handle_data(self, value):
        if not self.skip and value.strip():
            self.parts.append(value.strip())
            if self.paragraph is not None:
                self.paragraph.append(value.strip())
            if self.anchor:
                self.anchor['label'] += value

    def handle_endtag(self, tag):
        if tag == 'p' and self.paragraph is not None:
            self.last_paragraph = text(' '.join(self.paragraph))
            self.paragraph = None
        if tag in ('script', 'style', 'noscript'):
            self.skip = max(0, self.skip - 1)
        if tag == 'a' and self.anchor:
            self.anchor['label'] = text(self.anchor['label'])
            self.links.append(self.anchor)
            self.anchor = None


def role_kind(title, position=''):
    value = (title + ' ' + position).lower()
    if re.search(r'cli[eë]ntenraad|client council', value):
        return 'participation'
    if re.search(r'toezicht|supervisory', value):
        return 'supervisory'
    return 'employment'


def salary_label(row):
    salary = row.get('salary_data') or {}
    minimum, maximum = salary.get('compensation_min'), salary.get('compensation_max')
    if minimum is None and maximum is None:
        return ''
    amounts = ' – '.join(str(value) for value in [minimum, maximum] if value is not None)
    # Preserve the source unit, including unknown types, instead of assuming monthly pay.
    return f"{salary.get('currency_code') or ''} {amounts} / {salary.get('compensation_type') or 'eenheid niet opgegeven'}".strip()


def collect():
    cache = {}
    now = dt.datetime.now(dt.timezone.utc).isoformat()
    today = dt.datetime.now(ZoneInfo('Europe/Amsterdam')).date().isoformat()
    load = lambda route: json.loads(fetch(BASE + route, cache)[1])
    rows, report = paginated(lambda p: load('job-opening/list' + (f'?page={p}' if p > 1 else '')))
    offices, ats_locations, positions = load('local-offices/local-offices'), load('job-location/list'), load('job-position/list')
    ats = {str(row['id']): row for row in ats_locations}
    position = {str(row['id']): row for row in positions}
    by_path = {urlsplit(o['link']).path.strip('/'): str(o['id']) for o in offices}
    report.update({'checked_at': now, 'active_openings': sum(row.get('active') is True for row in rows), 'local_additions': [], 'national_additions': [], 'overview_additions': [], 'unresolved_mappings': [], 'possible_duplicates': [], 'mapping_reviews': [], 'expired_deadlines': [], 'source_statuses': []})
    openings = []
    for row in rows:
        if row.get('active') is not True:
            continue
        loc, pos = ats.get(str(row['location_id'])), position.get(str(row['job_position_id']))
        if not loc or not pos:
            raise ValueError('Broken ATS location/position join for opening ' + str(row['id']))
        path = urlsplit(row['url']).path.strip('/').split('/')
        branch = path[1] if len(path) > 2 and path[0] == 'vacatures' else ''
        office_id = by_path.get(branch)
        national = row.get('is_national_office') is True or (branch == 'werken-bij-dovida' and loc['name'] == 'Dovida Nederland')
        flags = []
        # ATS location 22 is shared; URLs put Zwolle's opening under Apeldoorn.
        if office_id and re.search(r'zwolle', row.get('address', ''), re.I) and branch == 'apeldoorn':
            flags.append('URL says Apeldoorn; advertised location says Zwolle. Await overview stable-ID evidence.')
            office_id = None
        if branch in ('apeldoorn', 'zwolle'):
            report['mapping_reviews'].append({'id': row['id'], 'url': row['url'], 'address': row.get('address'), 'ats_location_id': row['location_id'], 'reason': 'Shared Apeldoorn/Zwolle ATS namespace; compare overview stable ID.'})
        deadline = row.get('application_deadline')
        expired = bool(deadline and deadline[:10] < today)
        if expired:
            report['expired_deadlines'].append({'id': row['id'], 'deadline': deadline})
        openings.append({'id': str(row['id']), 'remote_id': row.get('remote_id'), 'title': row['title'], 'location_id': str(row['location_id']), 'job_position_id': str(row['job_position_id']), 'position_title': pos['title'], 'job_position_type': row.get('job_position_type'), 'is_national_office': row.get('is_national_office'), 'is_national': national, 'office_ids': [office_id] if office_id and not national else [], 'mapping_evidence': [row['url']] if office_id or national else [], 'mapping_flags': flags, 'ats_location_name': loc['name'], 'source_system': row.get('type') or loc.get('type'), 'work_location': row.get('address') or loc.get('name'), 'hours': {'PART_TIME': 'Parttime', 'FULL_TIME': 'Fulltime'}.get(row.get('job_hours'), row.get('job_hours') or ''), 'salary': salary_label(row), 'salary_data': row.get('salary_data'), 'application_deadline': deadline, 'deadline_verification_required': expired, 'url': row['url'], 'apply_url': row.get('apply_url'), 'role_kind': role_kind(row['title'], pos['title']), 'source_type': 'API', 'source_urls': [BASE + 'job-opening/list', BASE + 'job-location/list', BASE + 'job-position/list']})

    checked_offices = []
    # Overview evidence can resolve mappings and supply records absent from the API.
    targets = [(o, o.get('ats') or o['link']) for o in offices]
    national_page = Listing(fetch(NATIONAL, cache)[1])
    national_urls = sorted({urljoin(NATIONAL, a['url']).split('#')[0] for a in national_page.links if re.search(r'/vacatures-(?:hoofdkantoor|inwonende-leefondersteuner|vestiging)/', a['url'])})
    targets += [(None, url) for url in national_urls]
    for office, overview in targets:
        office_id = str(office['id']) if office else None
        source = {'officeId': office_id, 'overview_url': overview, 'checked_at': now, 'status': 'unverified', 'services': []}
        try:
            final, page = fetch(overview, cache)
            source['final_url'] = final
            if office and urlsplit(final).hostname == 'dovida.nl' and urlsplit(final).path.split('/')[1] != urlsplit(office['link']).path.split('/')[1]:
                raise ValueError('Wrong-office redirect')
            parsed = Listing(page)
            if not parsed.content:
                raise ValueError('No inspectable listing content (possibly client-rendered)')
            if parsed.props:
                # The official WordPress listing explicitly uses this reconciled API.
                source['listing_mode'] = 'JobPostings API component'
                source['listing_parameters'] = parsed.props
            seen, candidates = set(), []
            for a in parsed.links:
                url = urljoin(final, a['url'])
                if not re.search(r'easycruit\.com/vacancy/|fountain\.com/apply/.+/opening/|dovida\.nl/vacatures/[^/]+/[^/]+/', url):
                    continue
                identity = stable_id(url)
                if identity in seen:
                    continue
                seen.add(identity)
                matches = [r for r in openings if identity in (stable_id(r['apply_url']), stable_id(r['url'])) or (r.get('remote_id') and identity == r['source_system'] + ':' + str(r['remote_id']))]
                if matches:
                    for match in matches:
                        match['source_urls'].append(overview)
                        # Only this explicit local overview / stable ID can resolve a shared ATS mapping.
                        if office_id and match['mapping_flags'] and 'Zwolle' in office['title'] and 'Zwolle' in match['work_location']:
                            match['office_ids'] = [office_id]
                            match['mapping_evidence'].append(overview)
                            match['mapping_flags'] = ['Resolved to Zwolle by overview and EasyCruit stable ID; feed URL remains under Apeldoorn.']
                    continue
                label = a['label']
                if not label or re.search(r'bekijk|interesse|solliciteer|volgende stap|formulier', label, re.I):
                    # Old overviews publish the title in the paragraph immediately preceding the CTA.
                    context = a['context']
                    label = re.split(r'Vacaturetype|functietype', context, flags=re.I)[0].strip()
                    label = re.split(r'(?:Bekijk de vacature|Bepaalde tijd)', label)[-1].strip() or label
                if office is None and 'inwonende-leefondersteuner' in overview:
                    label = 'Inwonende leefondersteuner'  # published national overview heading
                if not label or len(label) > 180:
                    source.setdefault('unresolved_candidates', []).append({'url': url, 'context': a['context']})
                    continue
                candidate = {'id': 'listing:' + identity, 'title': label, 'office_ids': [office_id] if office_id else [], 'is_national': office is None, 'work_location': office['title'].replace('Dovida ', '') if office else 'Nederland', 'hours': '', 'salary': '', 'application_deadline': None, 'url': canonical(url), 'apply_url': canonical(url), 'source_type': 'Local listing', 'source_urls': [overview], 'mapping_evidence': [overview], 'source_system': 'EASYCRUIT' if 'easycruit' in url else 'FOUNTAIN' if 'fountain' in url else 'WordPress', 'role_kind': role_kind(label)}
                candidates.append(candidate)
                openings.append(candidate)
                report['overview_additions'].append(candidate)
                report['local_additions' if office_id else 'national_additions'].append(candidate)
            source['status'] = 'ok' if not source.get('unresolved_candidates') else 'review'
            source['listed_links'] = len(seen)
            # Locally advertised service cards, never inferred from the national navigation.
            if office:
                local_page = Listing(fetch(office['link'], cache)[1])
                for a in local_page.links:
                    if '/onze-diensten/' in a['url'] and urlsplit(a['url']).path.rstrip('/') != '/onze-diensten' and a['label'] and len(a['label']) < 90:
                        source['services'].append({'title': a['label'], 'url': urljoin(office['link'], a['url'])})
                source['services'] = list({s['url']: s for s in source['services']}.values())[:3]
        except Exception as error:
            source['status'] = 'error'
            source['error'] = str(error)
        report['source_statuses'].append(source)
        if office:
            checked_offices.append(source)
    # Participation-role links in overview navigation alone are not proof of a currently listed opening.
    for row in openings:
        if not row['office_ids'] and not row['is_national']:
            report['unresolved_mappings'].append(row)
    groups = {}
    for row in openings:
        key = (text(row['title']).lower(), tuple(row['office_ids']))
        if key in groups:
            report['possible_duplicates'].append([groups[key], row['id']])
        else:
            groups[key] = row['id']
    visible = [r for r in openings if not r.get('deadline_verification_required') and (r['office_ids'] or r['is_national'])]
    report['counts_per_office'] = {str(o['id']): {'title': o['title'], 'count': sum(str(o['id']) in r['office_ids'] for r in visible)} for o in offices}
    report['national_roles'] = [r for r in visible if r['is_national']]
    report['confirmed_displayed'] = len(visible)
    report['unverified_pages'] = [s for s in report['source_statuses'] if s['status'] != 'ok']
    dataset = {'last_successful_check': now, 'last_attempt': now, 'refresh_status': 'ok' if not report['unverified_pages'] else 'partial', 'offices': checked_offices, 'openings': visible}
    # Do not erase a previously successful office's local additions when that overview fails.
    previous_path = PUBLIC / 'data/vacancies.json'
    if previous_path.exists():
        previous = json.loads(previous_path.read_text())
        existing = {r['id'] for r in visible}
        failed = {s['officeId'] for s in checked_offices if s['status'] != 'ok'}
        for row in previous['openings']:
            if row['id'] not in existing and row.get('source_type') == 'Local listing' and (failed.intersection(row['office_ids']) or (row['is_national'] and any(s['officeId'] is None and s['status'] != 'ok' for s in report['source_statuses']))):
                dataset['openings'].append(row)
        for source in checked_offices:
            old = next((s for s in previous['offices'] if s['officeId'] == source['officeId']), None)
            if source['status'] != 'ok' and old:
                source['checked_at'] = old['checked_at']
    report['retained_from_previous'] = [r['id'] for r in dataset['openings'] if r['id'] not in {item['id'] for item in visible}]
    visible = dataset['openings']
    report['confirmed_displayed'] = len(visible)
    for office_id, summary in report['counts_per_office'].items():
        summary['count'] = sum(office_id in r['office_ids'] for r in visible)
    report['national_roles'] = [r for r in visible if r['is_national']]
    write(previous_path, json_bytes(dataset))
    write(PUBLIC / 'data/vacancy-report.json', json_bytes(report))
    write(PUBLIC / 'data/vacancy-refresh-status.json', json_bytes({'status': dataset['refresh_status'], 'last_attempt': now, 'last_successful_check': now}))
    lines = ['# Vacancy reconciliation', '', f'Checked: {now}', '', f"API total **{report['api_total']}**; raw **{report['raw_records']}**; unique **{report['unique_records']}**; active **{report['active_openings']}**. All {len(report['pages'])} pages fetched sequentially before filtering.", '', f"Overview additions: **{len(report['overview_additions'])}** ({len(report['local_additions'])} local, {len(report['national_additions'])} national). Displayed: **{len(visible)}**. National: **{len(report['national_roles'])}**. Unresolved mappings: **{len(report['unresolved_mappings'])}**. Past deadlines withheld: **{len(report['expired_deadlines'])}**.", '', 'Source statuses and record-level evidence: [vacancy-report.json](vacancy-report.json). A partial refresh is not a verified empty office.', '', '## Counts per office', '', '| Office | Confirmed openings |', '| --- | ---: |']
    lines += [f"| {value['title']} | {value['count']} |" for value in report['counts_per_office'].values()]
    lines += ['', '## Added from current overview links', ''] + [f"- {r['title']}: {r['url']} — listed at {r['source_urls'][0]}" for r in report['overview_additions']]
    lines += ['', '## National roles', ''] + [f"- {r['title']} ({r['role_kind']}) — {r['url']}" for r in report['national_roles']]
    lines += ['', '## Mapping and duplicate review', '', 'ATS and public-office IDs are separate. Apeldoorn/Zwolle use shared ATS location 22. Opening 79 is assigned to Zwolle only when its overview explicitly links EasyCruit 2589079; the feed URL incorrectly says Apeldoorn. Same title/location candidates are retained, not merged.', '', f"Possible duplicate ID pairs: {report['possible_duplicates']}", '']
    lines += [f"- Unresolved {r['id']}: {r['title']} — {r['url']}" for r in report['unresolved_mappings']]
    lines += ['', '## Sources needing verification', ''] + [f"- {s['overview_url']} → {s.get('final_url', 'no destination')}: {s.get('error', s['status'])}" for s in report['unverified_pages']]
    lines += ['', '## Limits', '', 'HTML-only overviews can retain older advertisements. Explicit current overview links establish listing presence, not employer confirmation that every detail is still valid. Client-rendered Fountain overviews returning 403 are unverified. The WordPress JobPostings component uses the reconciled API. Client council links in general navigation and standalone detail pages are not counted as current openings. Numeric Zorgkaart scores are withheld because no reuse arrangement is documented. No approved local team photos were supplied.']
    write(PUBLIC / 'data/vacancy-reconciliation.md', ('\n'.join(lines) + '\n').encode())
    print(lines[4])
    print(lines[6])
    print(f"Unverified source pages: {len(report['unverified_pages'])}; report: public/data/vacancy-reconciliation.md")


def refresh():
    try:
        collect()
    except Exception as error:
        path = PUBLIC / 'data/vacancies.json'
        if not path.exists():
            raise
        previous = json.loads(path.read_text())
        previous.update({'last_attempt': dt.datetime.now(dt.timezone.utc).isoformat(), 'refresh_status': 'error', 'refresh_error': str(error)})
        write(path, json_bytes(previous))
        write(PUBLIC / 'data/vacancy-refresh-status.json', json_bytes({'status': 'error', 'error': str(error), 'last_attempt': previous['last_attempt'], 'last_successful_check': previous['last_successful_check']}))
        print('Refresh failed; last successful dataset preserved: ' + str(error), file=sys.stderr)


if __name__ == '__main__':
    refresh()
