# Dallas coverage report

Coverage is the set of ground that a given epoch actually observed. I do not read a blank area outside that set as a demolition.

## Polygons in the published dataset

`public/datasets/dallas-core.json` contains 16 coverage polygons:

| Year | Polygons |
| ---: | ---: |
| 1892 | 2 |
| 1905 | 5 |
| 1921 | 5 |
| 1930 | 1 |
| 1945 | 1 |
| 1958 | 1 |
| 2026 | 1 |

1892 is two downtown plates (sheets 7 and 16), not a citywide mosaic. 1905 and 1921 are five plates each, concentrated on the Main–Elm–Commerce core, the courthouse, and the south side of downtown toward Young Street. 1930, 1945, and 1958 are single frames that cover a wider downtown extent at coarser scale. 2026 is the contemporary OpenStreetMap survey of the study box.

The downtown research core remains longitude −96.822 to −96.782 and latitude 32.768 to 32.793 (`city.downtownStudyBbox`). The published city exploration bbox is the 1958 USGS crop: longitude −96.86 to −96.75 and latitude 32.745 to 32.855 (~126 km²). The default year is 1958 so the first view opens on city-scale topographic coverage rather than a single Sanborn plate.

## What I checked after publication

`pipelines/validation/audit_dataset.py` re-rendered nine alignment overlays and checked the published dataset:

- 67 of 67 evidence crops fall inside their sheet's pixel bounds.
- Median distance from a crop center to the subject centroid is **0.35 m**.
- The largest offsets are four linear features, where a point crop cannot sit on a long centerline's centroid: the pre-1930 Trinity channel (276.46 m on the 1930 aerial), the T&P Pacific Avenue tracks (167.35 m on 1905 sheet 7), the GC&SF Murphy spur (330.71 m on 1905 sheet 106), and the H&TC corridor (241.11 m on the 1958 quad). The audit records these as warnings, not errors.
- Sheet pixel sizes on disk match the dataset.
- Center shift between the WGS84 point and the Web Mercator inverse transform is under 0.06 m on every checked sheet.
- `npm run validate:data` reports the file valid, with no rejected records.

Historic structure outlines drawn on the 1930 Fairchild overlay: 170. On the 1905 mosaic overlay: 137. On 1921 sheet 7: 33. Those counts are structures whose centroids fall on that raster, not a claim that every footprint was traced from that sheet.

## Gaps I am leaving visible

- Years between surveys (for example 1908) have no observation of their own. The timeline discloses the nearest real survey.
- 1899 Sanborn sheets exist at UT GeoData and are not in this bundle.
- Most of the 1905 and 1921 volumes (28 and 27 downtown sheets were cataloged) are outside the plates I processed. Blocks beyond the 16 coverage polygons are unobserved for that epoch.
- The 1905 and 1921 seam mosaics in `public/imagery/maps/` (`dallas_1905_sanborn_mosaic.webp`, `dallas_1921_sanborn_mosaic.webp`) are alignment products. The explorer draws the individual plates, not those mosaics.
- USGS 1958 is a 1:24,000 quadrangle with a stated uncertainty of 12.2 m. I use it for streets, rails, and the floodway, not for building footprints.
- The 1958 sheet's collar notes a 1981 photorevision. I did not split that revision into its own epoch.
