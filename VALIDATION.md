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
