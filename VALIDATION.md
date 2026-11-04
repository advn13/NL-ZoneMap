# Release validation — 4 November 2026

## Result

At the initial validation checkpoint, the project was prepared locally and no remote, commit or deployment had been created. The publishable source is text-only and the workflow uploads only `public/`. The original source materials were copied to the sibling `NL-ZoneMap-archive-2026-11-04` directory: 142 files verified by SHA-256 before removal. Its `manifest.json` records the original file hashes. Do not upload that archive or use `git push --mirror`; publish only the intended `main` branch, not local tool checkpoint refs.

## Size and data

| Measure | Before | After |
|---|---:|---:|
| Website files | 28 | 18 |
| Website bytes, uncompressed | 33,286,343 | 6,997,051 |
| Topology bytes | 11,740,208 | 6,470,167 |
| Build-only GeoJSON in website | 20,579,833 | 0 |
| Snapshot PC4 assignments | 2,894 | 2,908 |

Website size fell about 79%; topology size fell about 45%. The source feed changed since the old snapshot; the current data has 29 offices and 32 publicly geocoded locations. Public media are remote dependencies, not counted as local bytes. The six-decimal coordinates, 4,071 polygon identities and shared boundaries were verified after delta encoding. No geometric simplification was applied.

## Executed checks

- Model tests pass, including malformed/duplicate/conflicting feed rejection, unsafe URLs and embedded credentials, postcode matching, nearest office, and dissolved internal boundaries.
- The preparation script rejects invalid feed samples before writing files. The complete live refresh sequence successfully retrieved office data, public addresses, public contact/vacancy/service links, and regenerated the visible directory/schema.
- Chromium regression suite passes against both original and changed sites; final tests use `/public/` to exercise repository-subpath hosting. Coverage includes actual live CORS, tiles, postcode/town search, hover/popup/keyboard behavior, all office cards, 320px/390px mobile layouts, iframe mode, malformed refresh, fallback, and total outage.
- Release browser checks verify remote image decoding, no missing local resources, marker preservation during an unchanged 15-minute refresh, usable controls when Dovida images fail, and escaping of hostile feed HTML/URLs. Original/public logo and location icon were visually compared; the other remote image files matched local SHA-256 hashes. Desktop/mobile screenshots were reviewed.
- Python syntax checks, Node model tests, publication file/field checks, and actionlint v1.7.12 passed. Playwright 1.64.1 is locked as a development dependency. Local execution used checksum-verified portable Node 26.13.0 and Chromium 156.
- Publication audit covers the exact unignored file candidate, hidden-file allowlist, unexpected binary types, broken local HTML references, snapshot field allowlists and high-confidence secret patterns. No credentials were found. This does not guarantee detection of every possible secret format.

## Performance measurements

Three fresh Chromium contexts, each with a cold visit and warm reload, against Python's localhost HTTP server; medians below. The same machine and live external services were used. Local transfer excludes remote media/tiles; search measurements include browser automation and map animation.

| Measure | Original cold / warm | Optimized cold / warm |
|---|---:|---:|
| Map ready, ms | 1,869 / 1,397 | 1,738 / 1,457 |
| Decode + national merge, ms | 93 / 100 | 130 / 139 |
| Local resource transfer, bytes | 12,115,624 / 11,741,108 | 6,717,104 / 0 |
| Search to card, ms | 587 / 870 | 593 / 629 |

Retained the encoding for its substantial transfer/storage saving and verified geometry equivalence. It costs roughly 40 ms in this isolated decode/merge measurement. Cold readiness improved modestly; warm readiness did not. These measurements do not prove a general rendering speedup or predict compressed production transfer sizes. The raw benchmark JSON and screenshots are preserved in the sibling archive's `release-evidence` folder.

## Deployment limits

The workflow is linted and its refresh/tests have been run locally; GitHub Actions and the actual Pages URL have not been exercised. Select Actions in Pages settings after creating the repository, then verify the first deployment and WordPress embedding. Daily refreshes run at 05:23 UTC and deploy only on success; failures retain the previous site. Monitor Actions for source-layout changes, service outages and disabled schedules. Office assignments/contacts still load directly from Dovida in the browser. Geometry remains the explicitly versioned CBS 2024 dataset.
