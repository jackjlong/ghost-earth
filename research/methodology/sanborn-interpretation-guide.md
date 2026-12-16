# Sanborn Fire Insurance Map Interpretation Guide — Dallas

Sanborn Map Company sheets are the single richest primary spatial record for late-19th and early-20th-century Downtown Dallas. Because they were drawn by insurance surveyors to assess fire risk—not to create architectural monographs or cadastral deeds—reading them accurately requires knowing their conventions and blind spots.

## 1. Dallas Editions Used in Ghost Earth

Ghost Earth incorporates georeferenced University of Texas Libraries Sanborn sheets spanning three core historical epochs in downtown Dallas:
- **1892** (post-1890 courthouse fire rebuilding era; early brick commercial blocks along Main, Elm, and Commerce)
- **1905** (dense turn-of-the-century downtown spine from Houston to Harwood, including early hotels, opera houses, and wholesale dry goods blocks prior to the 1911 street renumbering)
- **1921** (post-1911 street numbering, Union Station era, arrival of early steel-frame skyscrapers such as the Adolphus, Kirby, Wilson, and Magnolia site transition)

Standard downtown commercial sheets are drawn at **50 feet to 1 inch (~1:600)**. Overview/index sheets (such as 1921 Sheet 1c) are smaller-scale reference sheets and are not treated as 1:600 footprint sources.

## 2. Construction Material Color Coding

Sanborn lithographic wash colors denote primary wall construction (recorded in `Structure.material`):

| Sheet Wash Color | Construction Type | Typical Dallas Examples |
| :--- | :--- | :--- |
| **Yellow** | Wood frame | Early 1880s–1890s dwellings, sheds, stables, small commercial annexes |
| **Pink / Red** | Brick masonry (load-bearing) | Late-19th-century 2–5 story commercial blocks along Main, Elm, and Commerce |
| **Blue** | Stone masonry (limestone, sandstone, granite) | Old Red Courthouse (red sandstone/granite trim), civic & bank facades |
| **Brown / Olive-Tan** | Fireproof construction (steel frame, reinforced concrete, hollow tile) | Post-1904 skyscrapers (Wilson, Praetorian, Adolphus, Kirby, Magnolia) |
| **Grey** | Iron-clad / corrugated iron / adobe | Rail freight sheds, warehouse extensions, industrial bays |
| **Pink with yellow border** | Brick-veneered frame | Transitional commercial structures |

A diagonal slash or mixed wash indicates composite walls (for example, brick front with frame rear addition).

## 3. Heights, Stories & Structural Abbreviations

- **Story counts** appear as Arabic numerals in the corner of each footprint (`1`, `2`, `3`, `8`, `14`), sometimes followed by `B` for basement (`4 & B`) or `1/2` for half-story/attic.
- **Measured heights** occasionally appear in feet next to fire walls or tall structures (e.g., `65'`), but most footprints carry only story counts.
- **How I derive `estimatedHeightMeters`**:
  - When a documented architectural or survey height exists (e.g., published building height for historic skyscrapers), I record it and cite the source in `heightDerivationNote`.
  - When only a Sanborn story count is documented, I estimate schematic height from story count using explicit floor-to-floor assumptions (typically ~3.8–4.2 m/story for historic commercial masonry, ~3.4–3.6 m/story for hotel/office upper floors, ~3.0 m/story for dwellings) and state the exact multiplier in `heightDerivationNote`.
- **Common Sanborn abbreviations**:
  - `D` — Dwelling; `S` — Store (retail commercial); `OFF` — Office; `WHSE` — Warehouse
  - `F.P.` — Fireproof construction; `S.F.` — Steel Frame; `R.C.` — Reinforced Concrete
  - `C.B.` — Concrete Block; `I.C.` — Iron Clad
  - `X` inside circle/square — Stable or garage; `AUTO` — Automobile garage/sales (common by 1921)
  - Dashed lines — Open porches, iron-clad awnings, or overhanging cornices (excluded from primary enclosed structural footprint where distinguishable)
  - Solid heavy wall lines with notches — Firewalls/parapets extending above the roofline (notches indicate height above roof in feet)

## 4. Dallas Street Renumbering & Address Matching (Pre-1911 vs Post-1911)

Downtown Dallas underwent a major house-number rationalization around **1911**, shifting early 1892/1905 Sanborn street numbers (for example, 200–500 series blocks along Main, Elm, and Commerce) onto the modern 1000+ grid anchored east of the Trinity River/Houston Street.

Because of this:
- Never match a 1902 City Directory or 1905 Sanborn street number directly against a modern OSM address without cross-checking the cross-streets and Sanborn block number.
- Ghost Earth stores both `Place.modernAddress` and timestamped `Place.historicalAddresses[]` (with `validFromYear`, `validToYear`, `blockNumber`, and `sourceId`), and `resolveHistoricalAddress()` uses both historical address records and `city.streetRenameNotes` while disclosing spatial precision.

## 5. What Sanborn Maps Do NOT Prove

To prevent over-interpretation during extraction and QA:
1. **Sheet boundaries are not city boundaries.** If a building appears on a 1905 sheet but the corresponding block was not downloaded or surveyed in my 1921 subset, that absence is an **archival coverage gap (`unobserved`)**, not proof of demolition.
2. **Publication year is not construction date.** A building appearing for the first time on the 1905 sheet was built *on or before* 1905 (`latestPossibleConstruction: 1905`), not necessarily *in* 1905. Likewise, disappearance between 1905 and 1921 bounds demolition to `(1905, 1921]` unless corroborated by newspapers, municipal permits, or dated photographs.
3. **Occupancy labels reflect fire-risk categories, not full tenant rosters.** A Sanborn label reading `"Offices"` or `"Dry Goods"` indicates primary use, whereas specific firm names (e.g., Sanger Bros., A.H. Belo, Southwestern Bell) are corroborated against Dallas City Directories (1902, 1918, 1930) and institutional archives and stored separately in `Organization` + `Occupancy` records.
4. **Footprints reflect ground-floor coverage, not setbacks.** Upper-story light wells, H-shaped towers (like the Adolphus or Baker Hotel), or corner spires may step back above a full-lot podium; 3D Reconstruction mode therefore discloses that extrusions represent schematic massing rather than sculpted upper-story facades.
