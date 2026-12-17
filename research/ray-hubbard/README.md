# Before the Water

An offline research atlas of ten places around Lake Ray Hubbard. The comparison starts at the old Bankhead Highway crossing. Open **What survived?** for three image sequences. Click a row, a point identifier or double-click a location to see all observations there. On a phone, pan until the location is centered and tap **Spot**. **Records** includes sources, uncertainty and a GeoJSON export.

This is a sample of the valley. It is neither a census at impoundment nor an inventory of surviving underwater structures. The last photographic layer is from 2022. The Dallas application and its dataset are separate.

## Build and check

Run from this directory. Python 3.10+ and its standard library are enough to check the catalog. Building requires a local copy of the 36 matching WebPs. The research archive has a sibling layers folder. A clean Git checkout deliberately excludes imagery and generated pages.

```sh
python3 -m unittest
python3 atlas.py ../layers atlas.built.html
node check_viewer.cjs atlas.built.html
```

The compiler verifies every layer name and SHA-256. The browser test uses the repository's Playwright dependency and installed Chromium. It decodes every image, exercises all places and spot views, tests the family search, timeline, toll and award controls, checks the export and captures local screenshots under qa/. It flags unexpected HTTP requests. Open the built file in a browser without a server. External sources require internet access.

Optional source checks use the project's NumPy, Shapely and pyproj. Use a local copy of the [TWDB levels CSV](https://waterdatafortexas.org/reservoirs/individual/ray-hubbard.csv) and the original PointZ file from the [TWDB 2015 survey](https://www.twdb.texas.gov/surfacewater/surveys/completed/files/RayHubbard/2015-08/Shapefiles.zip).

```sh
python3 verify_records.py /path/to/ray-hubbard.csv /path/to/RH15_surveypts_ALL.shp
python3 retrace_strip.py
```

The first check reprojects the geometry, validates polygon winding and topology, matches seven daily observations and searches 757,057 survey points for each of 13 reference locations. The second retraces the 2018 Tract 14 description, checks closure and area and writes strip.geojson.

## Evidence and interpretation

- **Register.** places.json links to sources.json by key. Each assessment lists source reliability, spatial precision, temporal precision and interpretive certainty in that order. The 33 reference points and 13 paths or polygons include approximate interpretations. memories.json holds three accounts with insufficient evidence for precise locations. A deed proves a transfer. A family account can establish residence at a ranch without identifying a particular roof.
- **Dates.** Dallas began deliberate impoundment on December 1, 1968. The [TWDB history](https://www.twdb.texas.gov/surfacewater/rivers/reservoirs/ray_hubbard/) distinguishes this from reaching full extent. USGS sheets from 1959 and 1963 supply the earlier roads and symbols. The 1961 plan depicts a proposed lake. The [1968 mosaic](https://www.arcgis.com/home/item.html?id=d1f41026c5e64a55a74e0fbb5eb69947) includes standing water, construction, seams and gaps. The day of exposure is unknown. No inference of demolition follows from a missing roof.
- **Geometry.** Each box is west, south, east, north in NAD83 Texas North Central, US survey feet (EPSG 2276). North-up raster edges map to this box. The site register preserves the manually read projected coordinates. Export coordinates are longitude then latitude. Precision in the file is for registration, independent of real-world accuracy. Generalized USGS symbols and aerial displacement can move features tens of feet. The Glen Hill affine fit has six ties, a 399 ft in-sample RMS residual and a 793 ft maximum. Its five divisions are for neighborhood context.
- **Hydrology.** flights.json matches central USDA NAIP tile 3296044 capture dates from TxGIO to TWDB daily mean elevations. The two comparison dates differ by 7.38 ft. No instantaneous level is known. At Chaha the depth field samples an earlier 24 ft display grid below the 435.5 ft reference pool. The reading is the nearest PointZ depth, distance is horizontal feet, and index is the zero-based row. A vertical sounding cannot establish what an object is. The supplied verifier checks the nearest readings separately from the modeled grid. It does not recreate the original interpolated terrain.
- **Survival.** E-Bar-S uses separately read centers for the junction and roof in each image. The vectors differ by about 13 ft. Similar shape and location cannot establish continuity of materials. Barnes Bridge Road's main trace intersects the reference pool for about 11,720 ft. Its spur is excluded. The Fridge survey shows one segment. The 2.745-acre highway strip references two earlier deeds without reconstructing either parent parcel. The 130 ft rings at approximate locations are visual guides. They are not error estimates or property boundaries.

## Review and delivery order

1. Check the active worktree, local changes, remote refs and open PRs. Branch from verified origin/main. This study is independent of Dallas console and Rockwall work.
2. Record sources, dates, coordinate systems and uncertainty first. Preserve original files outside Git. Test the register before building local image comparisons.
3. Run the checks above. At repository root run npm run validate:data, npm test, npm run lint, npm run typecheck and npm run build. Review the staged diff and all filenames. Keep imagery, screenshots, built HTML and archives local pending redistribution review.
4. Push only the research branch and open a draft against main. Check the head SHA, changed files, build status and preview policy. The branch-specific Vercel exclusion is scoped to feat/ray-hubbard-homesteads. Review its removal before integrating. No automated merge or deployment is part of this work.

## Highest-value missing records

Start with Dallas Water Utilities 610 R-1 around the Chaha loop drive in H. McMillan A-853. Find a tract number and obtain its acquisition file, deed, appraisal photographs and improvement inventory. Seek occupancy evidence independently. For the I-30 corridor, compare 612 D-1 sheet 159 and S-4 through S-7 against Rockwall County deed volume 62 pages 312 and 323. The 2019 Dallas exhibit is a later reference to those transfers. Neither original deed was inspected. For physical survival, seek the locations and documentation behind Rockwall's August 2024 bridge drilling report before associating any find with a named family.
