"""Create a portable, hash-verified snapshot before publishing public/."""
import argparse
import datetime as dt
import hashlib
import json
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, default=ROOT / '.cache/static/NL-ZoneMap-V2-static.zip')
args = parser.parse_args()
args.output.parent.mkdir(parents=True, exist_ok=True)
manifest = {'created_at': dt.datetime.now(dt.timezone.utc).isoformat(),
            'source_commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
            'working_tree_changed': bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT, text=True).strip()),
            'files': {}}
with zipfile.ZipFile(args.output, 'w', zipfile.ZIP_DEFLATED) as archive:
    for path in sorted((ROOT / 'public').rglob('*')):
        if not path.is_file():
            continue
        name = path.relative_to(ROOT / 'public').as_posix()
        content = path.read_bytes()
        # Freeze office data as well as vacancies; retain optional geographic search,
        # map tiles and approved remote brand assets. This is not an offline bundle.
        if name == 'index.html':
            content = content.replace(b'<head>', b'<head>\n  <meta name="finder-snapshot" content="frozen">', 1)
        archive.writestr(name, content)
        manifest['files'][name] = hashlib.sha256(content).hexdigest()
    archive.writestr('snapshot-manifest.json', json.dumps(manifest, indent=2))
    archive.writestr('START-HERE.txt', 'Unzip, run python -m http.server 8000 in this folder, then open http://localhost:8000/.\nOffice and vacancy data are frozen. Map tiles, fonts, images, geographic place search and external links require internet access.\nSee snapshot-manifest.json for the source commit and file hashes.\n')
with zipfile.ZipFile(args.output) as archive:
    assert archive.testzip() is None
    for name, digest in manifest['files'].items():
        assert hashlib.sha256(archive.read(name)).hexdigest() == digest
print(f'Created and verified static copy: {args.output} ({len(manifest["files"])} files)')
