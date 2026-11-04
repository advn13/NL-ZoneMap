# Dovida coverage map

Static Leaflet map of Dutch PC4 coverage. No application server, runtime build, API key, or paid service is required. Only `public/` is deployed.

## Data stays at its public source

- Office assignments and contacts load directly from Dovida's public office API on every visit, every 15 minutes while visible, and after returning to an older tab. Requests omit credentials. Invalid responses preserve the last valid mapping; a dated local snapshot is used only when the live feed fails.
- Logos, certification and social images load directly from verified `https://dovida.nl/` media URLs. `public/data/media-sources.json` records provenance. Fonts use the existing Adobe Fonts project with system fallbacks. External images/fonts may be unavailable; map controls remain usable.
- Addresses and contact/vacancy/service destinations have no equivalent usable bulk runtime feed. The Pages workflow retrieves their public source pages and PDOK address matches daily at 05:23 UTC. It refreshes the fallback snapshot and visible office directory too. A failed refresh/check does not deploy partial data. Generated updates are deployed in the artifact, not committed by a bot.
- Tiles and town searches use live PDOK services. CBS PC4 2024 boundaries remain a versioned, losslessly encoded local topology; they require an explicit edition update. They are not live coverage assignments.

GitHub schedules can be delayed or disabled for inactive public repositories; check Actions for successful daily refreshes. The browser's live office lookup does not depend on the schedule.

## Run and test

Double-click `start-map.cmd`, or run `python -m http.server 8000 --bind 127.0.0.1 --directory public` and open http://localhost:8000/. Do not open the HTML directly as a file.

Development requires Node 26 and Python 3.9+; Python uses only its standard library.

```powershell
npm ci --ignore-scripts
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD/.cache/browsers"
npx playwright install chromium
npm test
```

For browser checks, serve the site as above, then set `PLAYWRIGHT_BROWSERS_PATH` to the directory used during browser installation (or `.cache/browsers` for the repository convention). Run `npm run test:browser` and `node scripts/test-release-browser.cjs`. Set `TEST_BASE_URL` to test another URL, including a repository subpath. Browser checks deliberately use live Dovida/PDOK services and fail if unavailable. `node scripts/benchmark.cjs` reports three cold/warm runs; comparisons require the same server and network conditions.

## Refresh data

### Refresh ZorgkaartNederland ratings on demand

In GitHub, open **Actions → Refresh Zorgkaart ratings → Run workflow → main**.
This reads the two public Dovida search-result pages with Playwright, validates
all profile mappings, commits `public/data/office-ratings.json`, then starts the
existing **Validate and publish Pages** workflow. Wait for that deployment to
finish before reloading the map. There is no scheduled rating scrape or API key.
The workflow needs permission to commit to main and dispatch the Pages workflow;
if branch protection prevents that, refresh locally and submit the JSON through a PR.

Local alternative (after `npm ci` and `npx playwright install chromium`):

```powershell
npm run refresh:ratings
npm run test:ratings
```

Commit and push the changed snapshot through your usual review process to publish.
For an installed Chrome, set `$env:PLAYWRIGHT_CHANNEL = 'chrome'`; use
`npm run refresh:ratings -- --headed` to inspect the refresh visually.

Ratings show the public search score, review count, source link, and retrieval date.
The national organisation profile is stored separately and never substituted for
an office rating. Noord- en Midden-Limburg displays Tegelen and Weert separately;
no rounded-score averages are invented. Profiles with zero reviews show
“Nog geen waarderingen”. `scripts/zorgkaart-profiles.json` explicitly maps office
IDs to Zorgkaart profile IDs. Missing/new profiles, incomplete pagination, blocked
pages or invalid ratings fail the refresh without replacing the previous snapshot.
Public HTML can change; this is a scraper, not a supported Zorgkaart API.

### Refresh office data

```powershell
python scripts/prepare.py --offices-only
python scripts/prepare-locations.py
python scripts/prepare-links.py
python scripts/prepare-page.py
npm test
```

Run the commands in order and stop on failure. The workflow does this automatically before deployment. For a new published boundary edition, run `python scripts/prepare.py --year YEAR`, then `node scripts/build-topology.cjs`. Raw GeoJSON is regenerated in ignored `.cache/build/`; the topology builder verifies decoded geometry equivalence before replacing the public file. It encodes the existing six-decimal grid without simplifying boundaries.

Regenerate the themed Leaflet CSS with `python scripts/brand-leaflet.py`; its pinned upstream source is in `scripts/vendor/`, and its license accompanies both copies.

## Behavior and publication

The selected-office menu retains the full office title, contact details, first/second address, and action buttons at the bottom. Hovering assigned regions highlights the office without panning or opening a popup. Unassigned hover preserves the menu; explicit selection can suggest the nearest office without assigning coverage. Native office links, mobile controls, and the independently scrolling menu remain supported.

Use `index.html?embed=1` inside a Dovida page; it hides the standalone header, footer and office directory. See [PUBLISHING.md](PUBLISHING.md) for GitHub Pages setup. Scripts, tests, caches and archived source workbooks are never website assets. See [THIRD_PARTY.md](THIRD_PARTY.md) for attribution and [VALIDATION.md](VALIDATION.md) for the release evidence and limits.

## Finder layout and experience content

The standalone finder uses a bounded, centered three-column layout: collapsible
local-office panel, Netherlands map, and a permanent experiences/information panel.
At narrower widths the experiences flow below the map. The header retains its
height, controls overlay the map, and all map provenance is in its small transparent
attribution. White fills cover the exterior and unassigned regions.

The fitted Netherlands view sets the minimum zoom on resize. Users can zoom in
with the controls, focus/click then scroll, or pinch; reset restores the full view.
The experience excerpts and related links are sourced solely from
https://dovida.nl/ervaringen/ (checked 4 November 2026). They are labelled as
Dovida-published KTO 2025 experiences, not independent map-office reviews.
