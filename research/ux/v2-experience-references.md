# Ghost Earth V2 — experience references

Interaction references for a first session that feels like Google Earth with a time machine: a recognizable city, a real earlier picture of that city, and one story. These notes borrow gestures and sequencing. They do not propose cloning anyone’s visual system.

The palette already in `tokens.css` (forest slate, parchment, brass) can stay on the thin chrome. The ground has to stay a picture. A dark archival frame around a bright map reads as a museum. A dark wash over an empty canvas reads as a broken GIS.

## What the published bundle can show

Counts below are from `public/datasets/dallas-core.json` and `research/coverage/dallas-coverage-report.md`. They are the ceiling for the first session.

| On disk | Count | What a visitor can actually see |
| --- | ---: | --- |
| Epochs | 7 | 1892, 1905, 1921 (Sanborn sheets), 1930 Fairchild aerial, 1945 USDA aerial, 1958 USGS topo, 2026 OSM baseline |
| Map sheets | 15 | Individual plates, not the seam mosaics |
| Coverage polygons | 16 | 1892 has 2 plates; 1905 and 1921 have 5 each; 1930, 1945, 1958, and 2026 have 1 each |
| Structures | 170 | 20 vanished, 15 altered, 135 surviving. Most of the surviving set is the 2026 OSM context, not a historic survey of every block |
| Photographs | 23 | Mostly SMU DeGolyer / George W. Cook views of downtown streets and buildings, plus a few Wikimedia frames (Adolphus, Baker demolition, Majestic lobby, Wilson, Municipal Building) |
| Dated events | 19 | Fires, openings, demolitions, the 1908 flood, the Trinity diversion, Pegasus, Central Expressway |
| Replacement chains | 13 | `REPLACED_BY` edges. The richest corner is Oriental Hotel → Baker Hotel → Whitacre Tower |

There is no annual imagery, no Street View panorama, no citywide photo layer, and no measured 3D city. Years between surveys have no map of their own. 1908 has a flood event and the Oriental Hotel postcard; it does not have a sheet. 1899 Sanborn sheets exist at UT GeoData and are not in this bundle. Most cataloged 1905 and 1921 downtown sheets are outside the plates that were processed. The 1958 quad states 12.2 m uncertainty and still includes its 1981 photorevision. The 2026 epoch is OpenStreetMap footprints and streets, not a photograph. Building heights carry a `heightDerivationNote` and are schematic.

The best-covered *building* survey is **1905**: five large-scale Sanborn plates on the Main–Elm–Commerce core (Old City Hall, Oriental Hotel, Wilson Building, post office, Carnegie library). **1921** is the same density a step later (Adolphus, Praetorian, Neiman Marcus, the Oriental in its last years). The best *single picture of the whole downtown* is the **1930 Fairchild aerial**. The widest local sheet is the **1958 USGS quad** (~126 km²). Those are three different kinds of document. A first session that crossfades them as one timelapse makes the city feel unreliable.

The current shell fights the brief in a few concrete ways:

- The store opens at `selectedYear: 1958`, so a skipped or deep-linked arrival is a topographic map, not today’s city.
- `OpeningSequence` spends about 3.6 seconds flying from 2026 to 1905 to a vanished landmark while the card talks about georeferenced plates and schematic massing. Skip drops the visitor at 1905.
- On a wide screen the layer navigator starts open (`layerNavOpen` follows the viewport). The top bar already carries Explore / Compare / Discover / 3D / Change plus Find, Story, X-Ray, Ask, morphology, and lineage.
- The online style in `basemapStyle.ts` paints a photographic ground and then a `#0c100e` wash over it (0.32 opacity in the Esri style; 0.28 in the in-progress USGS style). Offline, the ground is `#141a16` with hairline streets. Either one, under glass panels, can leave downtown looking empty.
- `research/licensing/v2-basemap-licensing.md` (16 December 2026) says the unauthenticated Esri World Imagery URL is a stop for production. The no-key aerial it clears is USGS Imagery Only, native through about zoom 16 and softer when overzoomed. OpenFreeMap’s public street style is cleared, and the style this repo points at is the dark one. A dark vector style under a dark wash is the empty-map failure even when the license is fine.

## Product references

### 1. Google Earth — historical imagery, and Voyager as an optional tour

- Product: [Google Earth](https://earth.google.com/). Historical imagery behavior is documented in [View a map over time](https://developers.google.com/maps/documentation/earth/view-map-over-time) (updated 2026-04-30). Voyager tours live behind the ship’s-wheel entry, described in [Explore Earth](https://www.google.com/earth/education/explore-earth/).
- Gesture to borrow: the planet stays put. A timeline appears only while history is on. Dots mark years that exist for *this view*. Smaller dots are extra months. A year that does not cover the current view goes gray. Previous / next step between real images. The visitor can collapse the timeline to a chip and keep looking.
- Story pattern to borrow: Voyager is a catalog you enter on purpose (a guided flight with media at stops). The default Earth is not a tour and not a dashboard.
- A detail worth copying: Google turns 3D buildings off when historical imagery is on, because the extruded present sitting on an old photo is a lie. Ghost Earth’s schematic masses should stay off until the visitor asks for 3D, and the 3D view should say the masses are estimated.
- What we cannot copy: continuous satellite history back to the 1930s, global coverage, or a flight that reveals new surveyed ground as you pan. Our “dots” are seven epochs for one downtown. Panning off a Sanborn plate is a coverage hole, and the dot for that year should read as unavailable in *this* view while the modern picture remains underneath.

### 2. Google Maps Street View — “See more dates”

- Product: Street View inside Google Maps. [Desktop help](https://support.google.com/maps/answer/3093484): drop the person on a blue line, then “See more dates,” then a thumbnail strip of panoramas that were actually taken there. Historic imagery is explicitly not available everywhere.
- Gesture to borrow: the place is fixed, and time is a filmstrip of real captures with dates on them. “Back to latest” is one action. Missing dates are a normal state, not an error.
- Where it fits: inside a story, on a corner that has photographs. Commerce & Akard can show the 1908 Oriental postcard, the 1970s Adolphus-and-Baker frame, and the 1980 Baker demolition frame. That is a filmstrip of three pictures, not a walk down the block.
- What we cannot copy: a draggable person, a continuous street, or a panorama. Twenty-three photos cannot populate Dallas at street-corner density. Do not draw a path that implies you can step to the next block and find another view.

### 3. IGN Remonter le temps

- Product: [Remonter le temps](https://remonterletemps.ign.fr/). The public compare view offers vertical side-by-side, a loupe, a horizontal split, and a vertical split, and it asks you to pick an epoch that exists (today, a photo campaign such as 1950–1965, or a named historic map such as the Cassini sheet). The home page leads with a few famous views (“Chamonix en 1952,” “Paris (Notre-Dame) en 1949”) and a place search.
- Gesture to borrow: compare is a gesture, and the two sides are named collections. The loupe is “show me the other year under the pointer” without leaving the map. Incomplete campaigns are marked incomplete; uncovered departments are not silently treated as empty land.
- Where it fits: 1930 Fairchild against the modern aerial, and 1945 USDA against the modern aerial, are the two pairs that feel like this product, because both sides are photographs of the same downtown. Sanborn-against-today is the same gesture with different captions (“1905 fire-insurance map” / “Today”), so a visitor does not think the colored blocks are a faded aerial. “Today” has to be a picture we can actually ship: USGS Imagery Only on the no-key path, not the unauthenticated Esri tiles the licensing note stops.
- What we cannot copy: France-wide campaigns, a search that works for any address in the country, or oblique aerials. Our place search covers 39 places in one downtown.

### 4. National Library of Scotland — spyglass and side-by-side

- Product: [Spy viewer](https://maps.nls.uk/geo/explore/spy/), [side-by-side viewer](https://maps.nls.uk/geo/explore/side-by-side/), help at [maps.nls.uk/geo/explore/help.html](https://maps.nls.uk/geo/explore/help.html).
- Gesture to borrow: a circular spyglass shows the historic sheet; the modern map stays outside it. The radius is adjustable. Side-by-side adds an optional vertical swipe. The sheet list updates to maps that cover the current view, and “zoom to this layer” jumps to a town plan that only makes sense up close. Transparency is a slider on the overlay, not a mode.
- Where it fits: this is the right gesture for Sanborn. 1905 and 1921 are large-scale plates with real edges. A spyglass lets someone stay in Explore, over today’s downtown, and drag 1905 across a block without opening the layer navigator. “Zoom to this sheet” is how 1892’s two plates and 1905’s five plates should be offered: as sheets you can fly to, not as a stack of checkboxes.
- Difference to keep visible: NLS mosaics a cropped series into a seamless overlay. This bundle draws individual plates. Seams and unswept blocks are research facts. A faint plate edge when the pointer is near the boundary is enough; a permanent “sheet boundary” layer on first paint looks like GIS furniture.
- David Rumsey’s georeferenced-map viewer taught the same overlay idea to a wide audience (historic map draped on a modern globe). NLS is the tighter reference because the spyglass, the swipe, and the “only list sheets in view” behavior are spelled out.

### 5. OldNYC

- Product: [OldNYC](https://www.oldnyc.org/) ([about](https://www.oldnyc.org/about.html)). Dan Vanderkam’s map of the NYPL Milstein photographic views. A dot on the modern map opens the photographs of that corner, large, with the transcribed caption. The holding library keeps the copyright line.
- Gesture to borrow: the photograph is the discovery. The map is the index. Click a dot, the picture takes over, the caption says what street and which year, and the institution is credited. Comments and “what’s here now” are a community layer we do not have; leave them out rather than inventing them.
- Where it fits: the 1908 Oriental postcard (`photo-smu-gcd-044-oriental-hotel-1908`, SMU DeGolyer, title “Oriental Hotel, Dallas, Texas”) is the model payoff. Rights text from the dataset has to travel with the image. The same pattern works for the 1900 Main and Elm street views, the Wilson Building under construction, and the 1938 Pegasus frame.
- Scale gap: OldNYC sits on tens of thousands of corner photos, so the map looks inhabited at city zoom. Twenty-three photos will look like a bug if they are drawn as a speckle across an otherwise empty downtown, and they will look like a false census if every OSM footprint gets a dot. Show one invited story first. After it is dismissed, show dots only for places that have a photograph or a vanished building with a written succession.

Yale’s [Photogrammar](https://photogrammar.org/) is the archive-scale cousin: the map is an index, and a time filter decides which photos appear. With 23 photos, a second time slider for pictures barely changes the map. Keep one year control, for the surveys. Let photographs hang off places.

### 6. Layers of London

- Product: [Layers of London](https://www.layersoflondon.org/) (Institute of Historical Research). The [user guide](https://assets-production.humap.me/2022/10/05134400/LOL-user-guide.pdf) separates overlays (georeferenced maps you fade, hide, and reorder) from records (a pin with a story, photos, sometimes audio) and collections (records grouped by theme).
- Gesture to borrow: the record is the heartbeat; the overlay is a tool. Pins preview before they open. “Hide pins” exists so the historic map can be read. Collections match a structure we already have: the five `historicalCorridors` (Elm / Theater Row, Main, Commerce, Houston, Pacific). A collection can be “hotels on Commerce” or “theaters on Elm,” told as a few pins, not a new mode.
- What we cannot copy: public contributions, borough-wide overlay directories, audio memories. A directory of every overlay on first open is the Layers of London screen to avoid. Their overlay browser is a destination. Ours should stay behind the map until someone asks which sheet they are looking at.

### 7. Ancient Earth

- Product: [Ancient Earth](https://dinosaurpictures.org/ancient-earth), by Ian Webster. The prompt is one question: what did Earth look like then? Arrow keys or the timeline step through published reconstruction years. A sentence says where “here” was. The paleogeography citations sit on the page, under the globe, not in the first sentence. The view holds still while the world changes. (The page states accuracy on the order of 100 km and says which reconstruction is rougher. That honesty is part of the tone.)
- Gesture to borrow: one sentence, then the year changes under a stable view. Keyboard left/right already steps Ghost Earth’s observation years; the caption should be the epoch `summary` in plain words, not “epoch” or “observation.”
- What we cannot copy: a spinning globe, geological time, or a search that works for any town on Earth. Downtown Dallas wants a close camera. The lesson is the restraint.

### 8. Mapping Inequality (American Panorama)

- Product: [Mapping Inequality](https://dsl.richmond.edu/panorama/redlining/) (Digital Scholarship Lab, University of Richmond). A short explanation of redlining stands apart from the map. On the map, you choose a city and click a neighborhood. The panel gives the area description; “Show scan” opens the original HOLC sheet when one exists. Method and downloads live off the canvas.
- Gesture to borrow: click the place, read the human document, and open the scan from there. For this bundle the “scan” is the evidence crop on the Sanborn or aerial, plus the source line. The georeferencing protocol and the Sanborn reading guide stay in `research/`, linked once as “How this map was made.”
- Subject limit: Dallas in this file is not a redlining map. Do not import HOLC grades, choropleths, or a national city picker. The interaction is the reference. The side panel is appropriate *after* a place is chosen. It is the wrong thing to have open on arrival.

### 9. earth.nullschool.net and Radio Garden — chrome, not content

- Products: Cameron Beccario’s [earth.nullschool.net](https://earth.nullschool.net/) and [Radio Garden](https://radio.garden/).
- Gesture to borrow: the canvas is the product. Nullschool puts the live field full-bleed and the menu in a corner. Radio Garden’s discovery is direct: you move to a place and the place answers. Neither opens a cockpit of metrics beside the view.
- Where it fits: Explore should boot like this. Discover should feel like turning toward a nearby story (a pin, a photo), not like opening a chart. Wind fields and live radio are not our content. The chrome discipline is.

A tenth pattern sits inside Compare rather than as a whole product: Northwestern University Knight Lab’s [Juxtapose](https://juxtapose.knightlab.com/). Two pictures, one handle, a caption on each side. That is the swipe, with the document type written on the handle (“1905 map” / “Today”). Newsroom scroll-stories (the Times, The Pudding) are a later format. This bundle has 19 events and epoch summaries, which can fill three beats. It does not yet have a long essay that deserves a scrollytelling article.

Assassin’s Creed Discovery Tour is the wrong fidelity target. Its value is the sequencing: a few narrated stops, then the place is yours, with the game HUD gone. We can do the sequencing. We cannot do a street you walk through. The 3D mode is extruded footprints from story counts.

## Recommended first session

Open → orient on modern Dallas → travel to 1905, the best-covered building survey → discover the Oriental Hotel.

The visitor can skip. Skipping should leave them on today’s downtown with the same invitation still on the map. A URL that already names a year, place, or mode should skip the invitation, as the current intro already does for deep links. Reduced motion cuts to each frame instead of flying.

### Beat A — Today, and a city you can recognize

- Year: 2026, Explore.
- Ground: a photographic “today,” **without** the archival wash on this first frame. Street names may stay. The dark palette belongs to the bar and the dock. On the no-key path recorded in `research/licensing/v2-basemap-licensing.md`, that photograph is USGS Imagery Only (`USDA, USGS The National Map: Orthoimagery. Data refreshed June, 2024.v1.2`), with the credit visible on the map. It reads as aerial photography of Dallas and goes soft past about zoom 16, because that is the published scale (1:9,028); deeper zooms are overzoom, not a sharper metro mosaic. Settle the arrival near zoom 15, where the ortho is still native. Do not promise Esri World Imagery sharpness unless a later build has a real ArcGIS token and paints Esri’s own credit. OpenFreeMap may supply streets, but not via `styles/dark` as the ground: that style plus a wash is a black city with a license. If the streets are a vector overlay, draw them in parchment on top of the aerial.
- Camera: one ease from the city centroid `[-96.805, 32.8]` (wide enough to see the downtown cluster and the Trinity) in to the Main–Elm–Commerce core, stopping near zoom 15. One move. No orbit.
- Chrome: map, a year dock of the seven real stops with “Now” selected, and one line: “Downtown Dallas, along Main, Elm, and Commerce.” One button: “See 1905.” Layer navigator closed. Right drawer closed. X-Ray, Ask, lineage, and morphology not in the top bar.
- If tiles fail: do not fall through to the offline drafting style (`#141a16` and hairline streets). That is the empty map. Show the 1958 USGS sheet, which is on disk and covers the published city bbox, and say so: “1958 topographic map — the widest picture stored here. Today’s aerial needs a connection.” Then still offer “See 1905.” Calling that sheet “today” would be false. The local corridor lines can sit on top in a light ink so the modern grid is visible. They are a drafting aid, not a surveyed centerline.

### Beat B — 1905, camera mostly still

- The visitor taps “See 1905,” or the 1905 stop on the dock.
- The year changes under a view that eases once, to the Oriental Hotel centroid `[-96.79903, 32.77958]` (Commerce & Akard, 1905 sheet 107). Zoom so the sheet fills the block and today’s imagery remains visible past the plate edge.
- Caption, in ordinary words, drawn from the epoch summary and the coverage report: “1905. A fire-insurance map of these blocks — five sheets, the closest building-by-building survey in this collection. Color is the surveyor’s ink. Past the edge of the sheet, 1905 was not mapped.”
- Outside a coverage polygon the ground stays today’s picture (or the 1958 sheet offline), dimmed, with that sentence. It does not go black, and it does not read as demolition.
- Do not also pan across downtown during the year change. One channel at a time: the camera arrives, then the sheet fades in. Google Earth and Ancient Earth both keep the place stable while time moves. The current intro flies and changes year together, so the visitor never sees the change.

1905 is the first historical stop because it is the densest building coverage that still matches a photograph of a vanished building on the same corner. 1921 is as well covered and is the right *second* survey (the Adolphus is up, the Oriental is still in its last years). 1930 is the right aerial, offered after the story, because it shows the Baker Hotel that replaced the Oriental and because it is a photograph, not a map. 1958 stays the wide topographic reference and the offline fallback, not the “historic city” moment. The published `defaultYear` of 1958 is the right extent for “don’t open on a single plate.” It is the wrong picture for “orient on modern Dallas.”

### Beat C — One story: the Oriental Hotel

A single footprint is already lit on the southeast corner of Commerce and Akard. The name is “Oriental Hotel.” Everything else waits.

Tap opens the 1908 postcard large, map dimmed behind it:

- Title on the object: “Oriental Hotel, Dallas, Texas.”
- Date: 1908. Creator line from the dataset: copyright 1908, A. Newman. Institution: SMU DeGolyer Library, George W. Cook Dallas/Texas Image Collection. The rights sentence in the photograph record stays under the image.
- Place line: stood on this corner from 1893 to 1924.
- What happened next, as one optional step, not a second essay: the Baker Hotel replaced it (1925–1980); the dataset dates a controlled implosion to 1980 and includes that photograph; the 2026 successor on the chain is Whitacre Tower. The 1970s frame of the Adolphus with the Baker is the “still standing, later” picture.
- Location honesty: `locationCertainty` is `intersection_approximate`, and the camera bearing on the record is 140°. The card can say the view is placed at this intersection and the camera position is approximate. It should not rotate the map to fake a Street View match.
- One compare control on the card: a swipe of this block only, handle labeled “1905 map” and “Today.” Enable it when both sides cover the block. 1905 sheet 107 does.
- How we know: one disclosure, closed by default, with the four `ConfidenceProfile` labels written out (`sourceReliability`, `spatialPrecision`, `temporalPrecision`, `interpretiveCertainty`). No single percentage.

Dismiss the photo. The dock is now the visitor’s. Quieter pins may appear for the other vanished places that have a succession or a photograph (Old City Hall / Adolphus, Palace and Majestic on Elm, Praetorian, Carnegie library, Magnolia and Pegasus). The 135 surviving OSM footprints stay off until someone searches or turns on a layer. That is the end of the guided session. Play, if offered, steps the seven surveys, shows the one-line epoch summary, and waits long enough to read it. It stops on Now. It does not invent years in between.

### Why this story and not a tour of the whole core

Oriental → Baker → Whitacre is the chain with a period photograph of the lost building, a later photograph of its replacement, a demolition photograph, three dated events (1924, 1980, and the hotel’s life span), and a sheet under the footprint. Old City Hall → Adolphus is the other strong succession, and the opening sequence already hunts for it, but the photographs on disk of that corner are of the Adolphus, the building that is still there. The first emotional proof should be a picture of something gone.

## Panels that stay secondary

Primary on the first screen: the map, the seven-stop year dock, the one-line caption, the “See 1905” invitation, and — only after a tap — the photograph and its three sentences.

These stay in the product and stay closed until a place or a deliberate tool opens them:

| Surface today | Why it waits |
| --- | --- |
| Historical layer navigator (opacity, per-sheet toggles, coverage mask, sheet boundaries, infrastructure, research gaps, ghost footprints, online tiles) | This is the NLS side panel. It is the right place to adjust a sheet. Open on arrival, it is a cockpit. Default it closed on every width. |
| Spatial X-Ray | A coordinate excavation. Powerful after someone cares about one point. Illegible as a toolbar peer of “Story.” |
| Ask the Past | 67 claims, source-grounded. Useful on a selected place. As a front door it looks like a chatbot that knows Dallas. It does not. |
| Lineage graph | 63 edges. Show it from a site that has a succession (this corner has two `REPLACED_BY` steps). A global icon opens an empty-feeling graph for most clicks. |
| Morphology | Metrics. A research surface. The visitor should see the Baker Hotel appear between 1921 and 1930 before they see a bar chart. |
| Evidence lens | The “show the scan” step from inside a story. The crop is the proof. It is not a mode. |
| Change | Coverage-aware and necessary. It is a classification view (built, gone, still here, not surveyed). Offer it after someone has swiped one block with their own eyes. Lead with the pictures, then the classes. |
| 3D | A modest pitch of schematic masses, with the height note in the first sentence of that mode. Not the arrival, and not on while a historic sheet is the ground. |
| Browse / Find | Search by place or historical address is primary-adjacent: a person who knows “Adolphus” or “1400 Commerce” should find it immediately. A directory of 170 structures, most of them 2026 context buildings, is a database and stays behind search. |

Story is primary once a place is chosen, and absent as a button that opens an empty dossier. Compare is the swipe and the spyglass, reachable from the story and from the mode list, not a second map the visitor has to configure before the first reveal.

The four confidence dimensions stay on the story, labeled, one disclosure down. Collapsing them into a percent is out of bounds. Leading the card with four meters is how a museum label becomes a methodology wall.

## Motion, camera, and compare

The wonder is a stable place and a changing picture, plus one sentence that says what the picture is.

- **Time under a still camera.** Change the year, then move, or move, then change the year. Ease about 700–900 ms, ease-out, no bounce, no spin. Arrow keys step surveys. The dock’s stops are only 1892, 1905, 1921, 1930, 1945, 1958, and Now. Dragging snaps to a survey. Between stops, the caption names the survey actually on screen (`resolveObservationForYear` already knows when the selected year and the sheet year differ — 1908 is the case to get right).
- **Unavailable in this view.** If the camera leaves a coverage polygon, that year’s stop grays for this view and today’s picture remains, with “Not mapped here in 1905.” Google Earth grays a dot the same way. Absence stays unobserved.
- **Spyglass on Explore.** Pointer-dragged circle, historic sheet inside, modern ground outside, radius adjustable (NLS). This is the everyday compare. It does not require a mode switch.
- **Swipe and two-up.** A handle with the document type and year on each side (IGN, NLS, Juxtapose). Use it for 1905-or-1921 against today, and for 1930 or 1945 against today. When one side has no coverage, that side shows the “not mapped” state, not a black pane.
- **Opacity** lives in the layer tool, as a way to read the sheet against the streets. It is not the hero gesture. A full-map fade with no caption is how Sanborn and aerial get mistaken for each other.
- **Play.** Step to the next real survey, show that epoch’s summary, hold long enough to read (the current 2.2 s interval is short for a sentence), then step. Stop on Now. Do not interpolate a morph between a colored insurance map and a black-and-white aerial.
- **Photograph.** The image scales up from its pin; the map stays dimly behind it (OldNYC). Credit and date are on the image. No Ken Burns move that pretends we know the lens.
- **3D.** One tilt to a modest pitch. Footprints extrude. First line: heights are estimated from story counts on the fire-insurance maps, not from a survey of the roofs. No fly-through, no interior, no orbit on entry.
- **Reduced motion and skip.** Cut. Leave the visitor on the frame they asked for, with the caption.

The current opening does the opposite of the still-camera rule: at 1.1 s it jumps to 1905 and flies, at 2.3 s it highlights a building and flies again, and at 3.6 s it dismisses itself. The card’s three phases talk about positioning, draping, and massing. Replace that choreography with Beat A’s single ease and a button the visitor presses.

## Anti-patterns

These are the failures that make an ordinary visitor think they opened a research console.

- **The cockpit.** Five mode tabs plus Find, Story, X-Ray, Ask, a chart icon, a graph icon, an open 288 px layer drawer, a 440 px dossier, and a 98 px timeline. The map becomes a slot between instruments. First paint is the city and the year.
- **The methodology wall.** “Georeferenced,” “epoch,” “coverage polygon,” “schematic massing,” “archival spatial instrument,” RMS, GCP residuals. True, and already written in `research/`. The first sentence a visitor reads is about a hotel on Commerce Street.
- **Purple SaaS.** Indigo gradients, glowing glass cards, rounded metric tiles, a chatbot hero, “insights,” a marketing-map demo where the interface is more colorful than the city. The brass-on-forest chrome is already a point of view. It fails only when it replaces the photograph.
- **The black city.** Background `#0c1010`, a ~30% black wash on the aerial, offline ground `#141a16`, panels at ~90% opacity, or OpenFreeMap’s dark style used as the ground because it is the licensed street style. Dark ink on the frame; a readable picture on the ground. Unsurveyed blocks show today’s aerial, dimmed and labeled, never a void and never a demolition.
- **A smooth year.** A slider that implies 1893, 1908, or 1954 have their own maps. Those years have events or photos. The map jumps to the nearest survey and says so.
- **One timelapse, four media.** Sanborn ink, a Fairchild aerial, a USGS quad, and OSM outlines are not frames of one film. The caption changes when the document type changes.
- **Historic-looking dots on modern footprints.** 135 surviving OSM buildings styled as ghosts will invent a 19th-century city we did not survey.
- **3D that looks measured.** Extruded boxes without the height sentence. Discovery Tour interiors. A pitch that starts while the visitor is still trying to recognize Main Street.
- **Layers before a picture.** Asking someone to toggle sheets, masks, and infrastructure before they have seen 1905.
- **Ask as the front door.** A question box over 67 claims will either refuse in a way that feels broken or answer past the sources.
- **Change as the landing.** A four-class choropleth is the lab view of a story the visitor has not yet seen.
- **Cloned chrome.** Google Earth’s voyager wheel, a Mapbox gallery layout, NLS’s full left-hand catalog on every visit. Borrow the gesture. Keep Ghost Earth’s type and its thin frame.
- **Fake density and fake community.** Scattered pins for photos we do not have. Comment threads. Oral histories. A “your neighborhood” promise outside the downtown plates.

## Practical order if the shell changes around this

1. First frame is today’s downtown, bright enough to recognize, with a closed layer drawer and one invitation.
2. “See 1905” holds the camera and fades in sheet 107, with the unsurveyed ground still a picture.
3. The Oriental postcard is the first story, with the 1905 / today swipe on that block and the four confidence labels one tap down.
4. Spyglass and swipe become the compare gestures; sheet lists, X-Ray, lineage, morphology, and Ask open from a place or from a quiet tools menu.
5. 1930 aerial is the offered second trip (“See the city from the air”), captioned as a photograph, showing the Baker Hotel that replaced the Oriental.
6. 3D and Change remain modes with their disclosures, after the visitor has a place in mind.
