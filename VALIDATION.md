# V2 validation — 5 November 2026

## Automated checks

- `npm test`: PC4 assignment/geometry checks, URL validation, ratings provenance,
  sequential vacancy pagination, missing/duplicate/changing pages, stable ATS
  identifiers, participation/supervisory classification, salary units, listing
  scope and published reconciliation; static release/secret checks.
- `npm run test:browser`: 375px and 1440px. Successful postcode search (with/without
  spaces), verified office ordering above secondary place alternatives, Enter and
  arrow-key selection, visible focus, pin selection, selected-pin style, shared
  regional URL, reload and browser Back, announced region/view changes, mobile
  result immediately after search, collapsed mobile map, three-row preview and
  expansion to five Eindhoven openings. Two supervisory and one participation
  labels are checked in that expanded list. No horizontal overflow.
- The same browser suite blocks Leaflet entirely and the live office API: the
  directory still opens Amsterdam and postcode search still opens Utrecht.
- `node scripts/test-release-browser.cjs`: hostile API title is escaped, unsafe
  links rejected, and text reset survives unavailable external media.

Browser interaction checks use controlled office/PDOK responses. External tile,
font and image availability is not required for those checks. Tests leave
screenshots under `.cache/qa/`. A separate visual inspection uses official brand
assets with TLS verification through Node's system CA trust in the managed
proxy environment; Chromium itself does not trust that environment's proxy CA.

## Source reconciliation

All seven opening API pages were fetched: **63 total / 63 raw / 63 unique / 63
active**. Five additions from official overview links produce **68 displayed
listings**, including two national roles. No unresolved mappings or expired
source deadlines remain in this refresh. The public report gives counts per
office and record-level provenance.

Eindhoven's official function overview adds an HR role, two supervisory roles
and a client council role absent from the opening feed. The national Inwonende
Zorg overview adds a Dutch application route distinct from the English live-in
opening in the API. Similar titles never merge automatically.

The Apeldoorn URL on feed opening 79 conflicts with its advertised Zwolle
location. Zwolle's official overview links the same EasyCruit stable ID 2589079,
so that explicit evidence assigns it to Zwolle rather than duplicating it across
both offices.

**14 overview sources could not be fully verified**: wrong-office redirects or
client-rendered Fountain listings. They are recorded individually in
`public/data/vacancy-report.json` and `vacancy-reconciliation.md`. Their absence
of added rows is not treated as verified zero openings. The API inventory is
complete; completeness of every external overview cannot be claimed until
those sources are verified.

## Remaining limits

- An explicit listing confirms public listing presence, not that the employer
  independently reconfirmed its terms today. Source deadlines are respected when
  supplied; missing fields are omitted instead of invented.
- Numeric Zorgkaart scores require a documented reuse arrangement. Only local
  profile links are displayed. No generic testimonials or national review links
  are included in the finder.
- No approved local team photos were supplied. Local service links are shown
  only when advertised in page content; otherwise visitors get the local service
  destination and availability is discussed with the team.
- Automated accessibility checks cover keyboard/focus/status behavior; they do
  not replace a manual screen-reader audit.

## Static-copy release follow-up

- Saved and hash-verified the original 19-file V1 artifact before editing; preserved
  its source on `backup/v1-static-2026-11-05` (`9212648`). Fetched the already merged
  V2 (`be21470`) before applying the follow-up, avoiding overwrite of remote work.
- Added a mandatory pre-deployment ZIP and screenshot artifact, retained for 90 days.
  The extracted ZIP restores Zuid-Limburg without making live office API requests.
- Corrected the brief's search copy, mobile contact order, one work-view primary
  action, unknown-place selection reset, mobile map scrolling and compact footer.
- Repeated all seven live API pages and official overviews: 63 API + five additions,
  68 listings, two national roles, zero unresolved mappings, 14 unverified sources.
- Added explicit screenshots for selected Zuid-Limburg at 375px and 1440px,
  Eindhoven's complete work list, verified empty state and failed-refresh state.
  Empty/error scenarios are controlled fixtures, not claims about a live office.
- Local tests run under `/public/` to check relative assets beneath a project path.
  Public hosting remains a separate check: the prior successful deployment returned
  404 anonymously, and Pages-settings access is denied to the integration (403).

## Omni export validation (9 November 2026)

`PYTHON=/path/to/venv/bin/python npm run build:geojson` and `npm test` pass:
4,071 postcode features, exact source postcode set/properties/decoded geometry;
29 unique string office IDs and actual titles from the application's shared
index; closed Polygon/MultiPolygon rings and Netherlands longitude/latitude.
PDOK's live `Content-Crs` header confirms CRS84. GEOS validates all 29 dissolved
territories; symmetric-difference against assigned validity-normalized coverage
is 0 square degrees (limit 1e-12). No map rendering code was changed.

Unresolved source issues are fully listed in `public/data/geojson-report.json`:
1,186 unassigned boundary postcodes, 23 assigned codes without geometry, zero
conflicting assignments, and 246 OGC-invalid source postcode features. The exact
postcode export preserves those source defects; strict OGC polygon validity for
that output remains unresolved. Office validity normalization and its limits
are described in PUBLISHING.md. Missing boundaries are not fabricated.

Existing model, ratings, vacancy, release audit, desktop/mobile browser and
release browser checks pass. `npm run build:static` verifies file hashes and ZIP
integrity; both GeoJSON paths were explicitly checked in the ZIP. Pages uploads
that same `public/` tree. Source and generated files are committed together;
CI checks stale outputs before refreshing deployment data.
