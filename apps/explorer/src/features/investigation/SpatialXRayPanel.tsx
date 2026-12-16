import { useMemo, type ReactElement } from "react";
import {
  AlertTriangle,
  Building2,
  Camera,
  Crosshair,
  Layers,
  MapPin,
  Radar,
  Route,
  Users,
} from "lucide-react";
import type { LonLat, SourceRecord } from "@ghost-earth/domain";
import { runSpatialXRay } from "@ghost-earth/spatial-engine";
import { useExplorerStore } from "../../state/explorerStore";
import { StatusBadge } from "../../components/StatusBadge";
import { SourceCitationChip } from "../../components/SourceCitationChip";
import { InstrumentButton, HairlineDivider } from "../../design-system/primitives";

function formatCoordinate(coord: LonLat): string {
  const [lon, lat] = coord;
  const latDir = lat >= 0 ? "N" : "S";
  const lonDir = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lon).toFixed(5)}° ${lonDir}`;
}

export function SpatialXRayPanel(): ReactElement {
  const dataset = useExplorerStore((s) => s.dataset);
  const xrayPoint = useExplorerStore((s) => s.xrayPoint);
  const xrayRadiusMeters = useExplorerStore((s) => s.xrayRadiusMeters);
  const xrayModeActive = useExplorerStore((s) => s.xrayModeActive);
  const selectedPlaceId = useExplorerStore((s) => s.selectedPlaceId);
  const setXRayRadiusMeters = useExplorerStore((s) => s.setXRayRadiusMeters);
  const setXRayModeActive = useExplorerStore((s) => s.setXRayModeActive);
  const triggerXRay = useExplorerStore((s) => s.triggerXRay);
  const selectPlace = useExplorerStore((s) => s.selectPlace);
  const selectStructure = useExplorerStore((s) => s.selectStructure);
  const selectPhoto = useExplorerStore((s) => s.selectPhoto);
  const flyTo = useExplorerStore((s) => s.flyTo);

  const sourceById = useMemo(() => {
    if (!dataset) return new Map<string, SourceRecord>();
    return new Map(dataset.sources.map((s) => [s.id, s]));
  }, [dataset]);

  const result = useMemo(() => {
    if (!dataset || !xrayPoint) return null;
    return runSpatialXRay(dataset, xrayPoint, xrayRadiusMeters);
  }, [dataset, xrayPoint, xrayRadiusMeters]);

  if (!dataset) {
    return (
      <div className="ge-empty-note" role="status">
        Loading Dallas spatial dataset…
      </div>
    );
  }

  const clampedSliderVal = Math.min(150, Math.max(25, xrayRadiusMeters));
  const selectedPlace = selectedPlaceId
    ? dataset.places.find((p) => p.id === selectedPlaceId) ?? null
    : null;
  const samplePlace = selectedPlace ?? dataset.places[0] ?? null;

  const excavatePoint = (pt: LonLat): void => {
    triggerXRay(pt);
    flyTo({ lon: pt[0], lat: pt[1], zoom: 17.2 });
  };

  return (
    <div className="ge-panel-stack" data-testid="spatial-xray-panel">
      {/* Surveyor Header & Probe Controls */}
      <div className="ge-archival-card ge-archival-card--brass">
        <div className="ge-xray-header-row">
          <div>
            <span className="ge-label-kicker">Stratigraphic Point Probe</span>
            <h3 className="ge-panel-subtitle">Spatial X-Ray Excavation</h3>
          </div>
          <InstrumentButton
            active={xrayModeActive}
            variant={xrayModeActive ? "primary" : "default"}
            onClick={() => setXRayModeActive(!xrayModeActive)}
            aria-pressed={xrayModeActive}
          >
            <Crosshair size={13} aria-hidden="true" />
            <span>{xrayModeActive ? "Map Probe Armed" : "Arm Map Probe"}</span>
          </InstrumentButton>
        </div>

        <p className="ge-help-copy">
          Click any location on the map to drill vertically through georeferenced archival epochs,
          documented building footprints, city directory occupants, and honest coverage gaps.
        </p>

        {/* Coordinate readout */}
        <div className="ge-coord-readout-box">
          <div className="ge-coord-readout-box__row">
            <span className="ge-label-kicker">WGS84 Coordinate</span>
            {xrayPoint ? (
              <span className="ge-mono ge-coord-readout-box__val">
                {formatCoordinate(xrayPoint)}
              </span>
            ) : (
              <span className="ge-mono ge-muted-text">No coordinate excavated yet</span>
            )}
          </div>
          {xrayPoint && (
            <div className="ge-coord-readout-box__raw ge-mono">
              EPSG:4326 [{xrayPoint[0].toFixed(5)}, {xrayPoint[1].toFixed(5)}]
            </div>
          )}
        </div>

        {/* Search / positional uncertainty radius slider (25m - 150m) */}
        <div className="ge-slider-field">
          <div className="ge-slider-field__top">
            <label htmlFor="ge-xray-radius-slider" className="ge-label-kicker">
              Search &amp; Uncertainty Radius
            </label>
            <span className="ge-mono ge-slider-field__val">{clampedSliderVal} m</span>
          </div>
          <input
            id="ge-xray-radius-slider"
            type="range"
            className="ge-range"
            min={25}
            max={150}
            step={5}
            value={clampedSliderVal}
            onChange={(e) => setXRayRadiusMeters(Number(e.target.value))}
            aria-label="Spatial X-Ray search radius in meters"
            aria-valuetext={`${clampedSliderVal} meters`}
          />
          <div className="ge-slider-field__ticks ge-mono">
            <span>25 m (parcel)</span>
            <span>85 m (block)</span>
            <span>150 m (corridor)</span>
          </div>
        </div>
      </div>

      {/* Empty state prior to map click */}
      {!result && (
        <div className="ge-empty-excavation">
          <Radar size={20} className="ge-accent-icon" aria-hidden="true" />
          <h4 className="ge-serif">Select a Coordinate to Excavate</h4>
          <p className="ge-help-copy">
            With <strong>Map Probe Armed</strong>, click directly on the Dallas map canvas — or test an
            excavation immediately using a researched site or an unmapped edge coordinate:
          </p>
          <div className="ge-action-row">
            {samplePlace && (
              <InstrumentButton
                variant="primary"
                onClick={() => excavatePoint(samplePlace.centroid)}
              >
                <MapPin size={12} aria-hidden="true" />
                <span>Excavate {samplePlace.name}</span>
              </InstrumentButton>
            )}
            <InstrumentButton
              onClick={() => excavatePoint([-96.8195, 32.7945])}
              title="Test an outer coordinate to inspect honest archival coverage gap reporting"
            >
              <AlertTriangle size={12} aria-hidden="true" />
              <span>Probe Outer Edge (Gap Test)</span>
            </InstrumentButton>
          </div>
        </div>
      )}

      {/* Excavation Results */}
      {result && (
        <>
          {/* Honest Disclosure Banner */}
          <div
            className={`ge-disclosure-box ${
              !result.hasHistoricalEvidence
                ? "ge-disclosure-box--gap"
                : result.coverageGaps.length > 0
                  ? "ge-disclosure-box--caution"
                  : "ge-disclosure-box--verified"
            }`}
            role="status"
          >
            <div className="ge-disclosure-box__title">
              <AlertTriangle size={13} aria-hidden="true" />
              <span>
                {result.hasHistoricalEvidence
                  ? "Archival Excavation Summary"
                  : "No Documented Historical Observations at Coordinate"}
              </span>
            </div>
            <p className="ge-disclosure-box__text">{result.disclosureNote}</p>
            {!result.hasHistoricalEvidence && (
              <p className="ge-disclosure-box__subtext">
                Ghost Earth does not interpolate or invent structures where georeferenced archival
                records are absent. Try increasing the uncertainty radius or clicking inside a
                covered Sanborn sheet boundary.
              </p>
            )}
          </div>

          {/* Contemporary Geographic Context */}
          <section className="ge-section-block" aria-label="Contemporary site context">
            <HairlineDivider label="Contemporary Context" />
            <p className="ge-body-copy">{result.contemporaryContext.summary}</p>
            {result.matchedPlaces.length > 0 && (
              <div className="ge-chip-row">
                {result.matchedPlaces.map(({ place, distanceMeters, isDirectHit }) => (
                  <button
                    key={place.id}
                    type="button"
                    className="ge-entity-chip"
                    onClick={() => selectPlace(place.id)}
                  >
                    <MapPin size={11} aria-hidden="true" />
                    <span>{place.name}</span>
                    <span className="ge-mono ge-entity-chip__meta">
                      {isDirectHit ? "Direct" : `${Math.round(distanceMeters)}m`}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Chronological Vertical Stack */}
          <section className="ge-section-block" aria-label="Chronological epoch stack">
            <HairlineDivider label="Chronological Vertical Stack" />
            <ol className="ge-xray-stack">
              {result.chronologicalLayers.map((layer) => {
                const hasFindings =
                  layer.structures.length > 0 ||
                  layer.observations.length > 0 ||
                  layer.occupancies.length > 0 ||
                  layer.events.length > 0;

                return (
                  <li
                    key={layer.epoch.id}
                    className={`ge-xray-layer ${
                      !layer.isCovered
                        ? "ge-xray-layer--uncovered"
                        : hasFindings
                          ? "ge-xray-layer--documented"
                          : "ge-xray-layer--empty-covered"
                    }`}
                  >
                    <div className="ge-xray-layer__header">
                      <div className="ge-xray-layer__epoch">
                        <span className="ge-mono ge-xray-layer__year">{layer.epoch.year}</span>
                        <span className="ge-xray-layer__label">{layer.epoch.label}</span>
                      </div>
                      <span
                        className={`ge-badge ge-badge--compact ${
                          layer.isCovered ? "ge-badge--surviving" : "ge-badge--unresolved"
                        }`}
                      >
                        {layer.isCovered ? "Covered" : "Outside Coverage"}
                      </span>
                    </div>

                    {layer.structures.length > 0 && (
                      <div className="ge-xray-layer__items">
                        {layer.structures.map((struct) => {
                          const matchInfo = result.matchingStructures.find(
                            (m) => m.structure.id === struct.id,
                          );
                          const obsHit = layer.observations.find(
                            (o) => o.structure?.id === struct.id,
                          );
                          return (
                            <button
                              key={struct.id}
                              type="button"
                              className="ge-xray-hit-btn"
                              onClick={() => selectStructure(struct.id)}
                            >
                              <div className="ge-xray-hit-btn__top">
                                <span className="ge-xray-hit-btn__name">
                                  <Building2 size={12} aria-hidden="true" />
                                  <span>{struct.name}</span>
                                </span>
                                <StatusBadge status={struct.status} compact />
                              </div>
                              <div className="ge-xray-hit-btn__meta ge-mono">
                                <span>
                                  {matchInfo?.isDirectHit || obsHit?.hitKind === "direct_hit"
                                    ? "Direct footprint hit"
                                    : matchInfo
                                      ? `Within ${Math.round(matchInfo.distanceMeters)} m uncertainty radius`
                                      : "Observed in epoch"}
                                </span>
                                {struct.stories !== null && <span>{struct.stories} stories</span>}
                                {struct.material && <span>{struct.material}</span>}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {layer.occupancies.length > 0 && (
                      <div className="ge-xray-sublist">
                        <span className="ge-mono ge-sublist-kicker">
                          <Users size={11} aria-hidden="true" /> Occupants documented
                        </span>
                        <ul>
                          {layer.occupancies.map(({ occupancy, organization }) => (
                            <li key={occupancy.id}>
                              <strong>{organization?.name ?? occupancy.organizationId}</strong> —{" "}
                              {occupancy.role}
                              {occupancy.temporalBounds.displayLabel
                                ? ` (${occupancy.temporalBounds.displayLabel})`
                                : ""}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {layer.events.length > 0 && (
                      <div className="ge-xray-sublist">
                        <span className="ge-mono ge-sublist-kicker">Historical Events</span>
                        <ul>
                          {layer.events.map((evt) => (
                            <li key={evt.id}>
                              <span className="ge-mono">{evt.dateLabel}</span> · {evt.title}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {layer.gapDisclosure && (
                      <p className="ge-xray-layer__gap">{layer.gapDisclosure}</p>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Former Occupants Summary */}
          {result.occupancies.length > 0 && (
            <section className="ge-section-block" aria-label="Former occupants at location">
              <HairlineDivider label={`Former Occupants (${result.occupancies.length})`} />
              <ul className="ge-compact-list">
                {result.occupancies.map(({ occupancy, organization }) => (
                  <li key={occupancy.id} className="ge-compact-list__item">
                    <div className="ge-compact-list__row">
                      <strong>{organization?.name ?? occupancy.organizationId}</strong>
                      <span className="ge-mono ge-muted-tag">
                        {occupancy.temporalBounds.displayLabel ??
                          `${occupancy.temporalBounds.earliestKnown ?? "?"}–${occupancy.temporalBounds.latestKnown ?? "?"}`}
                      </span>
                    </div>
                    <div className="ge-compact-list__sub">
                      {occupancy.role}
                      {occupancy.addressAsRecorded ? ` · ${occupancy.addressAsRecorded}` : ""}
                    </div>
                    {occupancy.sourceIds.length > 0 && (
                      <div className="ge-chip-row">
                        {occupancy.sourceIds.slice(0, 2).map((sid) => (
                          <SourceCitationChip
                            key={sid}
                            sourceId={sid}
                            source={sourceById.get(sid)}
                            compact
                          />
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Linked Historical Events */}
          {result.events.length > 0 && (
            <section className="ge-section-block" aria-label="Historical events at location">
              <HairlineDivider label={`Historical Events (${result.events.length})`} />
              <ul className="ge-compact-list">
                {result.events.map((evt) => (
                  <li key={evt.id} className="ge-compact-list__item">
                    <div className="ge-compact-list__row">
                      <strong>{evt.title}</strong>
                      <span className="ge-mono ge-muted-tag">{evt.dateLabel}</span>
                    </div>
                    <p className="ge-compact-list__sub">{evt.summary}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Nearby Archival Photographs */}
          {result.nearbyPhotographs.length > 0 && (
            <section className="ge-section-block" aria-label="Nearby archival photographs">
              <HairlineDivider
                label={`Nearby Archival Photographs (${result.nearbyPhotographs.length})`}
              />
              <div className="ge-photo-grid">
                {result.nearbyPhotographs.slice(0, 6).map(({ photograph, distanceMeters }) => (
                  <button
                    key={photograph.id}
                    type="button"
                    className="ge-photo-thumb"
                    onClick={() => selectPhoto(photograph.id)}
                  >
                    <img
                      src={photograph.thumbnailUrl || photograph.imageUrl}
                      alt={`${photograph.title} (${photograph.dateLabel})`}
                      loading="lazy"
                    />
                    <span className="ge-photo-thumb__caption">
                      <span className="ge-photo-thumb__title">{photograph.title}</span>
                      <span className="ge-mono ge-photo-thumb__meta">
                        <Camera size={10} aria-hidden="true" /> {photograph.dateLabel}
                        {distanceMeters > 0 ? ` · ${Math.round(distanceMeters)}m` : ""}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Nearby Historical Infrastructure */}
          {result.nearbyInfrastructure.length > 0 && (
            <section className="ge-section-block" aria-label="Nearby historical infrastructure">
              <HairlineDivider
                label={`Historical Infrastructure (${result.nearbyInfrastructure.length})`}
              />
              <ul className="ge-compact-list">
                {result.nearbyInfrastructure.map(({ infrastructure, distanceMeters }) => (
                  <li key={infrastructure.id} className="ge-compact-list__item">
                    <div className="ge-compact-list__row">
                      <span className="ge-inline-icon-text">
                        <Route size={12} aria-hidden="true" />
                        <strong>{infrastructure.name}</strong>
                      </span>
                      <span className="ge-mono ge-muted-tag">{Math.round(distanceMeters)} m</span>
                    </div>
                    <p className="ge-compact-list__sub">{infrastructure.summary}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Honest Coverage & Research Gaps */}
          <section className="ge-section-block" aria-label="Coverage and research gaps">
            <HairlineDivider label="Coverage &amp; Research Gaps" />
            {result.coverageGaps.length === 0 ? (
              <div className="ge-info-banner">
                <Layers size={13} aria-hidden="true" />
                <span>
                  All {result.chronologicalLayers.length} loaded epochs contain georeferenced
                  coverage polygons intersecting this coordinate.
                </span>
              </div>
            ) : (
              <ul className="ge-gap-list">
                {result.coverageGaps.map((gap) => (
                  <li key={gap.epochId} className="ge-gap-list__item">
                    <div className="ge-compact-list__row">
                      <span className="ge-mono ge-gap-list__year">{gap.year}</span>
                      <span className="ge-gap-list__label">{gap.label}</span>
                    </div>
                    <p className="ge-compact-list__sub">{gap.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
