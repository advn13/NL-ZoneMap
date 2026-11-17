# Third-party materials

- Leaflet 1.9.4: BSD-2-Clause; license in `public/vendor/LEAFLET-LICENSE.txt` and `scripts/vendor/LEAFLET-LICENSE.txt`. Themed CSS is a derivative; upstream source is retained for regeneration.
- TopoJSON client 3.1.0 and server 3.0.1: ISC; licenses accompany each vendored implementation.
- Dovida branding, public media, office content and Adobe Fonts project retain their respective owners' rights. Public hosting does not grant a blanket redistribution license. Brand media are referenced from Dovida rather than redistributed here.
- PC4 geometry: CBS / Esri Nederland via PDOK; source edition and retrieval provenance are recorded in `public/data/sources.json`. Background tiles: PDOK / Kadaster. Address matching and town search: PDOK Locatieserver.

The map-only dashboard embed uses CARTO Voyager background tiles with OpenStreetMap data. Visible attribution links to OpenStreetMap copyright and CARTO attribution are included on the map.

No blanket open-source license is assigned to Dovida assets or third-party data by this repository.

## ZorgkaartNederland ratings

`public/data/office-ratings.json` records the public Dovida search results from
https://www.zorgkaartnederland.nl/?zoekterm=Dovida and its pagination. Each profile
retains a source URL and the snapshot records retrieval time. Only profile names,
scores and review counts are stored, not patient review text or reviewer data.
Source: ZorgkaartNederland / Patiëntenfederatie Nederland. Refresh is manual via
Playwright; it does not use their authenticated Pakkethouders API.
