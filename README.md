# Dovida location finder V2

Mobile-first static finder for local support and work. Only `public/` is deployed;
no application server, runtime build, API key or paid service is required.

Search sits above a 55/45 map and regional panel in a centered 1,240px container.
Below 900px the selected result follows search immediately and the regional map
opens through “Bekijk werkgebied op de kaart”. The office directory remains a
normal list of links when JavaScript or the map is unavailable. Search results,
keyboard-operable pins and directory links use the same selection flow.

`?office=786&view=work` shares a region; `?postcode=1011&view=support` shares a
postcode selection. Reload and browser Back restore it. `?embed=1` hides the
standalone header/footer; `embed.html` remains a demonstration wrapper.

## Map-only Omni embed

`map.html` shows only the responsive interactive map, with office pins, postcode
area selection, zoom, reset and required source attribution. It uses the published
office snapshot and supports `?office=786` or `?postcode=1011` for initial selection.
It does not read Omni query results or synchronize dashboard filters.

Once GitHub Pages is enabled with **Settings → Pages → Source: GitHub Actions**,
paste this into an Omni Markdown tile:

```html
<iframe src="https://advn13.github.io/NL-ZoneMap/map.html"
  title="Dovida coverage map"
  style="width:100%;height:600px;border:0;display:block;"></iframe>
```

Run `node scripts/test-map-embed.cjs` with the local server running to verify the
map at mobile and desktop widths. Live Omni iframe rendering still requires a
tenant check; if Fountain removes iframe tags, that embedding surface needs to
be enabled by the administrator. GitHub Pages must be publicly reachable for
dashboard viewers; the private source repository can stay private on a plan
that supports Pages for private repositories.

## Run and verify

Requires Node 26, Python 3.9+ and the existing Playwright development dependency.

```sh
npm ci --ignore-scripts
npx playwright install chromium
python -m http.server 8000 --bind 127.0.0.1 --directory public
# In another terminal:
npm test
npm run test:browser
node scripts/test-release-browser.cjs
```

Set `PLAYWRIGHT_BROWSERS_PATH` if using a nonstandard browser installation;
the tests default to `.cache/browsers`. `TEST_BASE_URL` can target a repository
subpath. Browser checks use saved office data and a controlled PDOK place
response for repeatable interaction checks; map tiles and brand media are
external and can fail without breaking the finder. Screenshots are written to
`.cache/qa/`. See [VALIDATION.md](VALIDATION.md) for coverage and limitations.

## Public data and refresh

- Public postcode assignments/contact details use the Dovida office API, with a
  checked-in snapshot on failure. The browser checks it every 15 minutes. Office
  addresses come from the build-time geocoded public office pages; an office
  address is distinct from its postcode service area and service availability.
- CBS PC4 2024 topology is versioned and losslessly encoded; an explicit edition
  update is required. PDOK supplies background tiles and secondary place results.
- Logos, media and fonts use existing verified Dovida/Adobe source URLs and system
  fallbacks. No approved local team photo is inferred from a generic thumbnail.
- Local ZorgkaartNederland profiles appear as one quiet link near the region name.
  Numeric scores remain withheld because a reuse arrangement is not documented.
  The national score is never substituted. The existing ratings snapshot/manual
  refresh remains available through `npm run refresh:ratings` and Actions.

The Pages workflow refreshes public data daily at 05:23 UTC and on main pushes.
GitHub may delay scheduled workflows. Generated updates are deployed in the
artifact, not committed by a bot.

```sh
python scripts/prepare.py --offices-only
python scripts/prepare-locations.py
python scripts/prepare-links.py
python scripts/prepare-page.py
npm run refresh:vacancies
npm test
```

Vacancy collection runs **outside visitors’ browsers**. `refresh-vacancies.py`:

1. Fetches every opening page sequentially from current pagination metadata and
   reconciles API total/raw/unique IDs before filtering for `active === true`.
2. Joins ATS locations and positions with normalized IDs, preserving source IDs,
   titles, salary units, addresses, deadlines and evidence. Past deadlines are
   withheld for verification.
3. Maps public office URL paths, never treating ATS/public office IDs as the same
   namespace. Explicit overview/stable-ID evidence resolves the Apeldoorn/Zwolle
   conflict. Unresolved mappings remain in the report.
4. Checks each official `ats` overview and national overview links from the Dovida
   work page. Adds explicitly listed openings absent from the API; matches stable
   IDs or verified URLs and flags similar title/location candidates for review.
   Global navigation and standalone detail pages do not establish current listings.
5. Publishes compact `public/data/vacancies.json`, a detailed source/mapping report
   and [the short reconciliation report](public/data/vacancy-reconciliation.md).
   A core refresh failure preserves the previous dataset and records its failure.
   Failed office checks preserve prior local additions. The UI dates the check,
   links the official overview and reserves “no vacancies” for verified zeroes.

Publications include paid employment, Inwonende Zorg, office roles, supervisory
and client council roles. The latter two receive matching role labels; client
council participation is not presented as salaried employment. Regional lists
preview three rows with an in-finder expansion; national roles remain separate.

For new boundary editions run `python scripts/prepare.py --year YEAR`, then
`node scripts/build-topology.cjs`. Raw geometry stays in ignored `.cache/build/`.
See [PUBLISHING.md](PUBLISHING.md) and [THIRD_PARTY.md](THIRD_PARTY.md).

Omni exports: see [conversion, source limitations and publication URLs](PUBLISHING.md#omni-geojson-exports). Run `npm run build:geojson` after changing boundary or office snapshots.
