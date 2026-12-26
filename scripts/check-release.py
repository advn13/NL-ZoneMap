"""Check the Git publication candidate and static artifact without printing secrets."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
files = subprocess.check_output(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], cwd=ROOT).decode().split('\0')
files = sorted(set(name for name in files if name))
allowed_roots = {'public', 'scripts', '.github'}
allowed_files = {'.gitignore', 'README.md', 'PUBLISHING.md', 'VALIDATION.md', 'THIRD_PARTY.md', 'package.json', 'package-lock.json', 'start-map.cmd'}
failures = []
# Only the exact set of reviewed PC6 tile paths and bytes can pass as binary assets.
pc6 = hashlib.sha256()
for name in files:
    path = ROOT / name
    if name not in allowed_files and path.relative_to(ROOT).parts[0] not in allowed_roots:
        failures.append(name + ': unexpected publication file')
    if path.is_symlink() or not path.is_file():
        failures.append(name + ': unsupported file'); continue
    if re.fullmatch(r'public/data/pc6/(?:7|8|9|10)/[0-9]+/[0-9]+\.pbf', name):
        pc6.update(name.encode() + b'\0' + hashlib.sha256(path.read_bytes()).digest())
        continue
    if path.suffix.lower() not in {'.json', '.topojson', '.geojson', '.html', '.css', '.js', '.mjs', '.cjs', '.py', '.md', '.txt', '.yml', '.cmd', ''} and name != '.gitignore':
        failures.append(name + ': unexpected file type')
    try:
        text = path.read_text(encoding='utf-8')
    except UnicodeError:
        failures.append(name + ': unexpected binary'); continue
    patterns = [r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----', r'gh[pousr]_[A-Za-z0-9]{30,}', r'github_pat_[A-Za-z0-9_]{40,}', r'AKIA[0-9A-Z]{16}', r'https?://[^\s/]+:[^\s/]+@']
    if any(re.search(pattern, text) for pattern in (patterns[:-1] if name == 'scripts/test-model.mjs' else patterns)):
        failures.append(name + ': potential secret; inspect locally')
if pc6.hexdigest() != '68dbb9dbd4baaed889630132932106dd70e89d19df383cb84082325c244ba9e7':
    failures.append('PC6 tile set differs from the reviewed snapshot. Check paths, geometry and properties.')
public = ROOT / 'public'
assert all((public / 'data' / name).is_file() for name in ('pc4.geojson', 'dovida-office-regions.geojson'))
for file in public.glob('*.html'):
    for reference in re.findall(r'(?:src|href)=["\']([^"\']+)', file.read_text(encoding='utf-8')):
        url = urlsplit(reference)
        if url.scheme or url.netloc or not url.path: continue
        if url.path.startswith('/') or not (file.parent / url.path).is_file():
            failures.append(str(file.relative_to(ROOT)) + ': broken or root-relative local reference')
snapshot = json.loads((public / 'data/offices-snapshot.json').read_text(encoding='utf-8'))
for office in snapshot['offices']:
    assert set(office) <= {'id', 'title', 'link', 'contact', 'phone', 'mail', 'zipcodes'}
    for record in office['zipcodes']:
        assert set(record) <= {'zipcode', 'location_id', 'city', 'region'}
for media in json.loads((public / 'data/media-sources.json').read_text()):
    url = urlsplit(media['url'])
    assert url.scheme == 'https' and url.hostname == 'dovida.nl' and not url.username and not url.password
if failures:
    raise SystemExit('\n'.join(failures))
print(f'PASS: {len(files)} publication files reviewed; public artifact {sum(p.stat().st_size for p in public.rglob("*") if p.is_file()):,} bytes; no flagged secrets or private file types.')
