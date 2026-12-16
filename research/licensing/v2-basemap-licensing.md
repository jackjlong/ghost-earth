# V2 basemap licensing

**Recommendation: STOP.** Do not ship the current no-key Esri World Imagery + World Transportation default as the production basemap on `ghost-earth-jacklong.vercel.app`.

Checked 16 December 2026 against the live MapServer metadata, the ArcGIS Online item records, the terms those items link, Esri’s attribution guide, and the OpenFreeMap public terms. An unauthenticated request to `https://ghost-earth-jacklong.vercel.app/` returned Vercel’s login page, so this note judges the V2 code on this branch, which is the code that would be served there. It does not describe a live DOM capture of the current deploy.

Fixing the credit line is required if Esri tiles stay on screen. A corrected credit line still leaves the subscription requirement unmet. The app-code writer should replace the default, or put the tiles behind a real ArcGIS Location Platform or ArcGIS Online access token.

## What this branch does

`apps/explorer/src/features/map/basemapStyle.ts` builds the online style from two unauthenticated raster endpoints:

| Layer | URL in the style | Attribution string in the style |
| --- | --- | --- |
| World Imagery | `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` | `Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community` |
| World Transportation | `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}` | `Esri World Transportation` |

`shouldEnableOnlineTilesByDefault()` returns `true`. The offline style is local GeoJSON (graticule, study frame, and hand-drawn downtown corridors). `OPENFREEMAP_DARK_STYLE_URL` (`https://tiles.openfreemap.org/styles/dark`) is exported and unused by the online style.

`GhostMapPane` constructs the map with `attributionControl: false`, then, when `showControls` is true, adds `AttributionControl` with `compact: true` and this custom line:

`Ghost Earth Dallas · UT GeoData · SMU Libraries · USGS · OSM`

That custom line credits the archival dataset. It does not satisfy Esri, HERE, Garmin, OpenStreetMap, or USGS tile terms. The time-split left pane is created with `showControls={false}`, so that map has no attribution control. The control’s CSS sets the credit to `0.64rem`, under Esri’s 12px display recommendation.

## Esri World Imagery and World Transportation

Both items are public ArcGIS Online map services owned by Esri. Both `licenseInfo` fields say the work is licensed under the Esri Master License Agreement and link the same summary and the full terms:

- Summary (PDF, last updated 21 April 2025): <https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf> (the item link `https://goto.arcgis.com/termsofuse/viewsummary` redirects here)
- Master Agreement (the item link `https://goto.arcgis.com/termsofuse/viewtermsofuse` redirects to Esri’s Master Agreement page). The English text reviewed here is E204CW, 30 August 2024: <https://www.esri.com/content/dam/esrisites/en-us/media/legal/ma-translations-2024-08/english-2024-08.pdf>

The summary is the plain-language terms the items themselves point at. It says, in substance:

- Use of Esri-owned ArcGIS Online items is for someone who has an ArcGIS Online subscription, and then only in conjunction with Esri software or that subscription, for internal or external projects.
- Conditions include attribution to Esri and its data providers, and use with Esri software under its terms. The summary then says: if you do not have Esri software, you must purchase an ArcGIS Online subscription.
- Prohibited acts include systematically harvesting basemap tiles other than through Esri Content Packages; redistributing basemap tiles; downloading, redistributing, or self-hosting content hosted by Esri; and using ArcGIS Living Atlas content for commercial use in an application or product. Commercial licensing of Esri-owned Living Atlas items is a conversation with Esri.

The World Imagery item (`10df2279f9684e4a9f6a7f08febac2a9`, updated 18 November 2026) is marked Living Atlas and Authoritative. Its service URL is the MapServer this branch calls. The item’s use note tells people to add the layer in ArcGIS Online Map Viewer, ArcGIS Desktop, or ArcGIS Pro. Its export note says this layer is not for offline tile export. World Imagery (for Export) is a different item, and it is for offline use inside ArcGIS applications.

World Transportation (`94f838a535334cf1aa061846514b77c7`) carries the same Master Agreement license block. The item snippet reads: “This item is in mature support. (Retiring).”

Master Agreement section 3.2 (30 August 2024) allows a Customer to use Data with the Products for which Esri provided the Data, and to make attributed static representations and basic web-map interactions inside ArcGIS Web Maps and Story Maps. Section 3.2.c allows offline basemaps only through Esri Content Packages used with licensed ArcGIS Runtime or ArcGIS Desktop, and says the Customer may not otherwise scrape, download, or store Data. Section 3.3.a says the Customer may not use Data in any unauthorized service or product, or offer Data through or on behalf of any third party.

Ghost Earth calls these tile URLs from MapLibre. MapLibre is not Esri software. This repository has no ArcGIS Online or ArcGIS Location Platform token. Esri’s current developer path for the same imagery is the Basemap Styles service, which requires an access token. Esri’s Location Platform overview states that an access token is required for all ArcGIS Location Services used by an application, including basemaps, and that a free monthly tier exists inside that subscription. A free tier is still an account and a key. It is not the unauthenticated `services.arcgisonline.com` URL.

The tiles respond without a key. That HTTP response is not a license. Esri staff guidance on the community thread “Inquiry About World Imagery” (John Foster, 17 December 2024) matches the summary: the service is not free, it is used with an ArcGIS Online or ArcGIS Enterprise license, and it is not available for commercial use. The contract documents above are the authority; the staff reply is corroboration.

Direct client display of tiles, one screen at a time, is not the same act as copying the tile pyramid into this repo. The summary still forbids harvesting, redistribution, and self-hosting. Do not vendor these tiles under `public/`.

### Attribution the live services require

Esri’s attribution guide (<https://developers.arcgis.com/documentation/esri-and-data-attribution/interactive-maps/>) splits the duty in two:

1. **Esri attribution.** Display `Powered by Esri`. Keep it clear, uncovered, and easy to find. Link the word Esri to <https://www.esri.com>.
2. **Data attribution.** Display every provider name returned for the service actually called. Keep those names on the map where they stay visible. An expandable control is for names that do not fit a small screen. Re-read the names, because providers change.

For MapLibre against a raw tile service, Esri’s own example reads `copyrightText` from the service and appends `Powered by Esri` in the attribution control. Forcing `compact: true` on a desktop map hides the names behind the info button. That fails the “always visible” rule for data attribution.

Live values on 16 December 2026:

| Source | Text |
| --- | --- |
| World Imagery MapServer `copyrightText` | `Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community` |
| World Imagery item Acknowledgments | `Esri, Vantor, Earthstar Geographics, and the GIS User Community` |
| World Transportation MapServer `copyrightText` | `Esri, HERE, Garmin, (c) OpenStreetMap contributors` |
| World Transportation item Acknowledgments | `Sources: Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS User Community` |

The style still says **Maxar**. The live imagery credit says **Vantor**. Maxar’s imagery business now appears under that name in Esri’s own string. The style’s transport credit, `Esri World Transportation`, omits HERE, Garmin, OpenStreetMap, and the GIS User Community.

If the app later calls the tokenized Basemap Styles imagery style (`arcgis/imagery`) instead of this MapServer, read that style’s `copyrightText` at integration time and display that string. Esri’s documentation example for that style, which is an example and not a live fetch from this check, is:

`Source: Esri, Vantor, GeoEye, Earthstar Geographics, CNES/Airbus DS, USDA, USGS, AeroGRID, IGN, and the GIS User Community`

Use the string the live style returns. The MapServer string and the Basemap Styles example are different lists because they are different services.

### Exact Esri credit, only after a real subscription

Show this on every map that draws the two endpoints, visible without an extra click on a desktop viewport. Link Esri to <https://www.esri.com>. Link `OpenStreetMap contributors` to <https://www.openstreetmap.org/copyright>.

```text
Powered by Esri
Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community
Sources: Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS User Community
```

HTML equivalent for MapLibre `customAttribution` plus the two source `attribution` fields:

```html
Powered by <a href="https://www.esri.com" target="_blank" rel="noopener noreferrer">Esri</a>
```

```text
Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community
```

```text
Sources: Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS User Community
```

Drop `Maxar`. Drop `Esri World Transportation`. Set `compact` so the names stay visible at desktop widths. Give the time-split map that draws the tiles the same control. Raise the credit to at least 12px if these tiles remain. Re-fetch both `copyrightText` values when the basemap code changes, and when either item page changes, and replace these sentences if Esri has changed them.

World Transportation is marked retiring. A licensed build should move the reference overlay to a current Location Platform basemap style rather than grow a new dependency on that MapServer.

## OpenFreeMap public styles

**GO** for a no-key street basemap, including a public production site, if the credit below stays visible.

Checked:

- <https://openfreemap.org/> (attribution, license, commercial-use answer)
- <https://openfreemap.org/tos/> (Terms of Service, last updated 24 November 2026, Hyperknot Software Kft.)
- TileJSON at <https://tiles.openfreemap.org/planet>, reached from `https://tiles.openfreemap.org/styles/dark`

The public instance is free. The homepage states there is no cap on map views or requests, no registration, no API key, and no cookies. Commercial use is allowed. The answer on the homepage to “Is commercial usage allowed?” is “Yes.” There is no SLA. The service is provided as-is and may be discontinued. The terms are governed by Hungarian law. Offline bulk download, which this app does not do, is limited to 3,000 tiles and 50 MB per user-started download, at most 4 parallel requests, with a User-Agent that identifies the app.

Map data are OpenStreetMap, under the Open Database License. The project code is MIT. The schema is OpenMapTiles. The dark style’s vector source carries this TileJSON attribution, retrieved 16 December 2026:

```html
<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>
```

Visible text:

```text
OpenFreeMap © OpenMapTiles Data from OpenStreetMap
```

OpenFreeMap says MapLibre adds this automatically when the style URL is loaded, and that the OpenFreeMap name itself may be omitted. Keep **© OpenMapTiles** (link <https://www.openmaptiles.org/>) and **OpenStreetMap** (link <https://www.openstreetmap.org/copyright>). Load `https://tiles.openfreemap.org/styles/dark` as the MapLibre style, or copy that attribution onto any custom style that uses `https://tiles.openfreemap.org/planet`. A hand-built style that drops the TileJSON credit fails the requirement.

The planet TileJSON `maxzoom` is 14. MapLibre overzooms those vectors. That is how this service is published. The dark style also requests a Natural Earth shaded-relief raster from `tiles.openfreemap.org`. Natural Earth’s own terms do not require credit. The style JSON does not attach a separate attribution to that raster.

Do not bulk-cache OpenFreeMap tiles into `public/` or an offline pack. The existing local corridor fallback is the right offline path.

## No-key replacement for the aerial

OpenFreeMap does not supply the satellite picture of Dallas. These are the no-key aerial options checked the same day.

### USGS Imagery Only — GO, with a sharpness limit

Service: `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer`

Tile template:

```text
https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}
```

Live `copyrightText` on 16 December 2026:

```text
USDA, USGS The National Map: Orthoimagery. Data refreshed June, 2024.v1.2
```

A sample tile request returned `200` with `image/jpeg` and `access-control-allow-origin: *`. The service description says orthoimage resolution varies from 6 inches to 1 meter, and that the imagery is published to scale 1:9,028. That scale is web-mercator zoom 16. The tile cache lists levels through 23; levels past 16 are overzoom of that imagery, not a 30 cm metro mosaic. Downtown Dallas will read as aerial photography. It will look softer than Esri World Imagery at zoom 17–19.

This is a U.S. federal map service (USGS serving USDA orthoimagery). Use it as a public basemap with the copyright string visible. Credit USGS and USDA with that exact sentence. It is the no-key aerial that matches a Dallas-only explorer.

### EOX Sentinel-2 cloudless — do not use as the downtown aerial

`tiles.maps.eox.at` currently serves Sentinel-2 cloudless mosaics. In the WMTS capabilities read on 16 December 2026, the 2018, 2019, 2021, 2023, and 2025 layers are released under Creative Commons Attribution-NonCommercial-ShareAlike 4.0, with a pointer to <https://cloudless.eox.at> for commercial use. The 2017 layer is Creative Commons Attribution 4.0. Ground resolution is about 10 meters. That is the wrong picture for block-level Dallas, and the recent mosaics add a non-commercial term this public site should not assume it meets.

### CARTO dark — leave it unused

The V2 style comment is right to leave CARTO’s public dark tiles unused. They stamp an API-key watermark. They are not a no-key production basemap.

### Local downtown corridors — fine as the offline fallback

`DALLAS_STREET_CORRIDORS` are schematic lines authored in this repository. They are not an Esri, OpenStreetMap, or USGS extract, and they need no third-party tile credit. They are a drafting aid when remote tiles fail. They are not a surveyed street centerline layer. When online tiles are off, omit the Esri, OpenStreetMap, and USGS tile credits so the map does not claim sources it is not drawing. The archival dataset credits (UT GeoData, SMU, USGS quad, OSM buildings) stay with the dataset, in `DATA_LICENSES.md`, and can remain in the custom attribution whenever those layers are on the map.

## What the app-code writer must change

1. Remove the two `services.arcgisonline.com` tile URLs from the default production style. Shipping them on `ghost-earth-jacklong.vercel.app` without an ArcGIS Online or ArcGIS Location Platform subscription conflicts with the 21 April 2025 summary linked from both items.
2. Make the online default a pair of no-key layers:
   - Imagery: USGS Imagery Only, `maxzoom` 16 on the source, attribution set to `USDA, USGS The National Map: Orthoimagery. Data refreshed June, 2024.v1.2`.
   - Streets: load `https://tiles.openfreemap.org/styles/dark`, or a style that preserves the TileJSON credit `OpenFreeMap © OpenMapTiles Data from OpenStreetMap` with the three links above. OpenFreeMap’s own name may be dropped. OpenMapTiles and OpenStreetMap may not.
3. In `GhostMapPane`, stop forcing `compact: true` on desktop. The provider names have to be readable on the map at 1280px and 1440px. Keep one attribution control on every pane that draws third-party tiles, including the time-split pane that currently passes `showControls={false}`.
4. Rewrite the LayerNavigator copy that calls the default “Esri World Imagery + street reference (no API key).”
5. Keep the local corridor style as the failure fallback. Do not cache Esri or OpenFreeMap tiles into the repo.
6. If a later decision keeps Esri imagery, do that only with an access token from an ArcGIS Location Platform or ArcGIS Online subscription, against the current basemap service, and paint the exact Esri credit in the previous section. Until that token exists, the Esri URLs stay out of the production style.

## Sources

- World Imagery item: <https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9> and `https://www.arcgis.com/sharing/rest/content/items/10df2279f9684e4a9f6a7f08febac2a9?f=pjson` (`licenseInfo`, Acknowledgments). Item updated 18 November 2026.
- World Imagery MapServer `copyrightText`, fetched 16 December 2026: `Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community`.
- World Transportation item: <https://www.arcgis.com/home/item.html?id=94f838a535334cf1aa061846514b77c7> (snippet: mature support, retiring). Item Acknowledgments: `Sources: Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS User Community`.
- World Transportation MapServer `copyrightText`, fetched 16 December 2026: `Esri, HERE, Garmin, (c) OpenStreetMap contributors`.
- Esri items FAQ summary, last updated 21 April 2025: <https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf>.
- Esri Master Agreement E204CW, 30 August 2024, sections 3.2 and 3.3: <https://www.esri.com/content/dam/esrisites/en-us/media/legal/ma-translations-2024-08/english-2024-08.pdf>.
- Esri and data attribution (Powered by Esri, always-visible provider names, MapLibre `copyrightText` example): <https://developers.arcgis.com/documentation/esri-and-data-attribution/interactive-maps/>.
- ArcGIS Location Platform requires an access token for basemaps: <https://www.esri.com/en-us/arcgis/products/arcgis-location-platform/overview>.
- OpenFreeMap: <https://openfreemap.org/> and <https://openfreemap.org/tos/> (24 November 2026). Planet TileJSON attribution fetched 16 December 2026 from <https://tiles.openfreemap.org/planet>.
- OpenStreetMap copyright: <https://www.openstreetmap.org/copyright>.
- USGS Imagery Only MapServer `copyrightText` and scale, fetched 16 December 2026: `USDA, USGS The National Map: Orthoimagery. Data refreshed June, 2024.v1.2`. Published max scale 1:9,028.
- EOX WMTS capabilities, fetched 16 December 2026: <https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml>. Recent `s2cloudless` layers are CC BY-NC-SA 4.0; the 2017 layer is CC BY 4.0.
