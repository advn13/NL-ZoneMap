"""Small offline checks for the refresh's data-loss and mapping boundaries."""
import importlib.util
import json
import tempfile
from pathlib import Path

spec = importlib.util.spec_from_file_location('vacancies', Path(__file__).with_name('refresh-vacancies.py'))
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)

def page(n, data, total=3):
    return {'current_page': n, 'last_page': 2, 'per_page': 2, 'total': total, 'data': data}

calls = []
def get(n):
    calls.append(n)
    return page(n, [{'id': 1}, {'id': 2}] if n == 1 else [{'id': 3}])
rows, report = v.paginated(get)
assert calls == [1, 2] and report['unique_records'] == 3
for broken in [lambda n: page(n, [{'id': 1}, {'id': 2}] if n == 1 else []), lambda n: page(n, [{'id': 1}, {'id': 2}] if n == 1 else [{'id': 2}]), lambda n: page(n, [{'id': 1}, {'id': 2}], total=99)]:
    try:
        v.paginated(broken)
        raise AssertionError('Incomplete/duplicate/changing pagination accepted')
    except ValueError:
        pass
assert v.stable_id('https://dovida.easycruit.com/vacancy/application/2589079/162457') == v.stable_id('https://dovida.easycruit.com/vacancy/2589079/162457?iso=nl')
assert v.role_kind('Lid cliëntenraad') == 'participation'
assert v.role_kind('Lid raad van toezicht') == 'supervisory'
assert v.role_kind('Klantcoördinator') == 'employment'
assert v.salary_label({'salary_data': {'compensation_min': 16.24, 'currency_code': 'EUR', 'compensation_type': 'hour'}}) == 'EUR 16.24 / hour'
assert not v.salary_label({'salary_data': {'compensation_min': None, 'compensation_type': 'hour'}})
p = v.Listing('<nav><a href="/vacatures/x/y">Global</a></nav><div class="entry-content"><p>Caregiver</p><a href="/opening/1">Bekijk vacature</a></div><footer><a href="/foo">Footer</a></footer>')
assert len(p.links) == 1 and p.links[0]['context'] == 'Caregiver'
path = v.PUBLIC / 'data/vacancies.json'
if path.exists():
    data = json.loads(path.read_text())
    audit = json.loads((v.PUBLIC / 'data/vacancy-report.json').read_text())
    assert audit['api_total'] == audit['raw_records'] == audit['unique_records']
    assert len({r['id'] for r in data['openings']}) == len(data['openings'])
    assert all(r['office_ids'] or r['is_national'] for r in data['openings'])
    assert all(not r.get('deadline_verification_required') for r in data['openings'])
    assert all(r['source_urls'] for r in data['openings'])
    council = [r for r in data['openings'] if 'raad' in r['title'].lower()]
    assert all(r['role_kind'] in ('participation', 'supervisory') for r in council)
# A core/network failure must preserve the actual last successful rows and date.
with tempfile.TemporaryDirectory() as directory:
    saved_public, saved_collect = v.PUBLIC, v.collect
    v.PUBLIC = Path(directory)
    (v.PUBLIC / 'data').mkdir()
    saved = {'last_successful_check': '2026-11-04T12:00:00Z', 'openings': [{'id': 'kept'}]}
    (v.PUBLIC / 'data/vacancies.json').write_text(json.dumps(saved))
    def fail():
        raise ValueError('incomplete page 7')
    v.collect = fail
    v.refresh()
    retained = json.loads((v.PUBLIC / 'data/vacancies.json').read_text())
    assert retained['openings'] == saved['openings']
    assert retained['last_successful_check'] == saved['last_successful_check']
    assert retained['refresh_status'] == 'error'
    v.PUBLIC, v.collect = saved_public, saved_collect
print('PASS: pagination completeness, duplicate IDs, stable ATS IDs, role classification, original salary units, listing scope and published reconciliation.')
