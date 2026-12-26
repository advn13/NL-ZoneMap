# GitHub Pages publication

Repository: https://github.com/advn13/NL-ZoneMap

Pages URL: https://advn13.github.io/NL-ZoneMap/

`main` is connected to the public repository and Pages uses the GitHub Actions workflow below.

1. For updates, run `npm test` and inspect `git status --short --untracked-files=all` before committing and pushing to `main`. Do not force-add ignored files.
2. In Settings → Pages, select **GitHub Actions** as the source. The pinned workflow validates source and public data, exercises the site under a subpath, then uploads **only `public/`**. Pull requests validate but cannot deploy. Successful `main` pushes, manual runs on `main`, and the daily schedule can deploy.
3. Use the HTTPS URL returned by the `github-pages` deployment. The standalone canonical/Open Graph URL matches the configured Pages URL. All internal paths are relative.
4. Test that actual URL on desktop/mobile: postcode/town search, office links, media, live-feed CORS, fallback behavior, and `index.html?embed=1`. Local results do not prove production hosting or parent-site embedding works.

The daily job (05:23 UTC) refreshes public office data, addresses, links and directory before deployment. A failed download or test leaves the last successful deployment online. Check Actions failures and re-enable scheduled workflows if GitHub disables them after repository inactivity. No personal access token, Dovida credential, or committed secret is required. Deployment uses GitHub's short-lived token; only the deployment job has Pages write/id-token permissions.

For WordPress, embed the deployed URL with `index.html?embed=1` in an iframe titled `Dovida werkgebieden en lokale vestigingen`, width 100%, border 0, and a height of about 850px desktop/1200px mobile. The parent site's frame policy must permit the actual Pages domain. Configure the parent page's SEO title, description and canonical using its real public URL; iframe metadata is not a substitute. Update the standalone canonical/Open Graph URLs if the Pages address changes.

GitHub source is public too: `.gitignore` is an accident-prevention measure, not access control. Never put secrets into browser assets, generated data, or Git history. The first-commit audit checks the complete publishable file list, public field allowlists, local references, and high-confidence secret patterns. Treat newly added files as requiring review.

Sources: [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [scheduled workflows](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#schedule).

## Static copy required before deployment

Every successful validation now creates a hash-verified ZIP with `npm run build:static`
and uploads it with screenshots as `finder-v2-static-<commit>` (90-day retention).
Deployment cannot proceed if snapshot creation or upload fails. Download this artifact
from the workflow run before publishing elsewhere. Unzip the inner ZIP, run
`python -m http.server 8000`, and visit `http://localhost:8000/`.

The ZIP freezes office and vacancy data. It includes a source commit and SHA-256
manifest; map tiles, geographic search, fonts, brand images and external destinations
still require internet access. It is a static snapshot, not a fully offline bundle.
The original V1 source remains on `backup/v1-static-2026-11-05` at `9212648`.

On 5 November the prior successful Pages run `41996208794` deployed `be21470` to
`https://advn13.github.io/NL-ZoneMap/`, but anonymous HTTP checks returned 404.
The connected GitHub integration returns HTTP 403 for Pages settings and deployment
metadata. Successful Actions status alone does not establish public availability;
check Settings → Pages with an account that can inspect the hosting configuration.
Do not change repository visibility to fix hosting without an explicit request.

## Omni GeoJSON exports

Install the build-only dependency with
`python -m pip install -r scripts/requirements-geojson.txt`, then run
`npm run build:geojson`. `PYTHON` can select a Python virtual environment.
`npm test` regenerates in memory and checks the saved outputs for staleness.
Commit the two GeoJSON files and `public/data/geojson-report.json` with intentional
source snapshot changes, like the existing checked-in public datasets. Daily
Actions refreshes regenerate these files in the deployment artifact without
committing them; raw main URLs therefore represent the checked-in snapshot,
while Pages and the static ZIP represent that deployment's refreshed snapshot.

The source is CBS PC4 **2024**, CBS / Esri Nederland via PDOK, recorded in
`public/data/sources.json` and `pc4.topojson.sourceYear`. `prepare.py` requests
PDOK OGC GeoJSON with no alternate CRS (OGC default CRS84); `build-topology.cjs`
encodes longitude/latitude on a lossless six-decimal grid. Export decodes that
transform with the vendored TopoJSON client; every coordinate is also checked
against the Netherlands bounds (longitude 3–8, latitude 50–54). No RD/EPSG:28992
coordinates or reprojection are involved.

- `pc4.geojson`: FeatureCollection, every source feature and property preserved;
  `pc4` is a four-character string. No simplification or validity repair is applied.
- `dovida-office-regions.geojson`: one MultiPolygon Feature per office, with string
  `office_id` from the public office ID and `office_name` from its actual title.
  Uses `indexOffices`, exactly the application's assignments, deleted-row/alias
  handling and conflict rejection. Offices without geometry stop publication.
- `geojson-report.json`: complete unassigned, conflicting and missing-geometry
  postcode lists, source validity defects, and coverage validation results.
  Conflicts are printed before rejection; no conflicting export is written.

**Source limitation:** the checked-in topology decodes to 246 OGC-invalid
postcode features (self intersections and related defects). The postcode export
is structurally valid GeoJSON with closed polygon rings and unchanged source
geometry, but cannot also promise strict OGC polygon validity. These defects are
retained and explicitly reported rather than silently changing postcode boundaries.
For office territories only, Shapely/GEOS `make_valid` retains every polygonal
piece, discards collapsed zero-area lines, and unions assigned coverage. This
build-only dependency is necessary because the existing TopoJSON dissolve
produces unclosed rings on this non-manifold input. All resulting office polygons
must be OGC-valid. Coverage is compared by symmetric-difference area against the
union of the assigned, validity-normalized postcode polygons, tolerance **1e-12
square degrees**; current maximum is **0**. This does not certify the source's
invalid polygon interiors or accuracy against a newer boundary edition.
The map's runtime data and rendering are unchanged.

In Omni select **Map: Region map → Region: Custom → Source type: GeoJSON**.
Use region property **pc4** for postcodes, or **office_id** for office territories.
Query values must match the selected property, including string postcode/office
IDs; office names are labels, not the office join key.

After merge, raw snapshot URLs are:

- https://raw.githubusercontent.com/advn13/NL-ZoneMap/main/public/data/pc4.geojson
- https://raw.githubusercontent.com/advn13/NL-ZoneMap/main/public/data/dovida-office-regions.geojson

After a successful Actions deployment of `public/`, Pages URLs are:

- https://advn13.github.io/NL-ZoneMap/data/pc4.geojson
- https://advn13.github.io/NL-ZoneMap/data/dovida-office-regions.geojson

On 9 November 2026, anonymous live checks returned 200 for the repository-root
Jekyll site and `/NL-ZoneMap/public/`, and for
`/NL-ZoneMap/public/data/pc4.topojson`; `/NL-ZoneMap/data/pc4.topojson` returned
404. This confirms that current hosting still serves the repository root,
contrary to the intended Actions workflow. The Pages API currently reports `build_type: workflow` and source `main:/`;
the next successful run of this workflow must publish the intended root. Until that switch, merged exports will
instead be under `/NL-ZoneMap/public/data/pc4.geojson` and
`/NL-ZoneMap/public/data/dovida-office-regions.geojson`. All new export URLs are
pending merge/publication; none are claimed live before then.

A live PDOK sample on 9 November 2026 explicitly returned
`Content-Crs: <http://www.opengis.net/def/crs/OGC/1.3/CRS84>`, confirming the
source coordinate system independently of coordinate-range checks.

## Omni PC6 vector tiles

Use [pc6.json](https://raw.githubusercontent.com/advn13/NL-ZoneMap/main/public/data/pc6.json)
as TileJSON. Both the source layer and the region property are `pc6`.
Join on six characters, uppercase without spaces. The manifest references
the `pc6` branch, so publish the reviewed tiles there before updating main.

Version 1.1.0 adds Midden-Brabant (office 799, including Tilburg). Its 69
numeric PC4 prefixes from the office snapshot match 10,028 unique
[CBS/PDOK postcodes](https://api.pdok.nl/cbs/postcode6/ogc/v1/collections/postcode6?f=json)
for 2024 (© CBS, © Esri Nederland, CC BY 4.0). The additional polygons
were projected to Web Mercator and clipped with a 1/512 tile buffer.
Each zoom from 7 to 10 covers the same 145,754 unique codes. Existing
feature IDs and geometries were preserved. Only the postcode is exposed.

The release check pins the exact reviewed binary set. For an intentional
change, verify the decoded layer, properties, geometry and coverage across
zooms first. Then update the digest in `scripts/check-release.py`. It hashes
each sorted repository-relative POSIX path, a NUL and the raw SHA-256
digest of its file, in sequence.
