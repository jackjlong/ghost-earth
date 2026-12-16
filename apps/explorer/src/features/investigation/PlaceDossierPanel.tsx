import { useMemo, type ReactElement } from "react";
import {
  AlertTriangle,
  Building2,
  Calendar,
  Camera,
  Compass,
  ExternalLink,
  Eye,
  FileSearch,
  GitFork,
  Layers,
  MapPin,
  Ruler,
  Users,
} from "lucide-react";
import type { SourceRecord, TemporalBounds } from "@ghost-earth/domain";
import { getEntityDossier } from "@ghost-earth/evidence-engine";
import { evaluateStructureTemporalState } from "@ghost-earth/temporal-engine";
import { useExplorerStore } from "../../state/explorerStore";
import { StatusBadge, ReviewStatusBadge, TemporalStateBadge } from "../../components/StatusBadge";
import { ConfidenceBadges } from "../../components/ConfidenceBadges";
import { SourceCitationChip } from "../../components/SourceCitationChip";
import { ConfidenceMatrix } from "./ConfidenceMatrix";
import { SuccessionTimeline } from "./SuccessionTimeline";
import { HairlineDivider, InstrumentButton } from "../../design-system/primitives";

function formatValidPeriod(tb: TemporalBounds): {
  documented: string;
  inferredBounds: string | null;
} {
  const documented =
    tb.displayLabel ??
    (tb.earliestKnown !== null && tb.latestKnown !== null
      ? `${tb.earliestKnown}–${tb.latestKnown}`
      : tb.earliestKnown !== null
        ? `${tb.earliestKnown}–present`
        : tb.latestKnown !== null
          ? `Until ${tb.latestKnown}`
          : "Undated");

  const parts: string[] = [];
  if (
    tb.earliestPossibleConstruction !== null ||
    tb.latestPossibleConstruction !== null
  ) {
    const lo = tb.earliestPossibleConstruction ?? "?";
    const hi = tb.latestPossibleConstruction ?? "?";
    parts.push(`Construction window: ${lo}–${hi}`);
  }
  if (tb.earliestPossibleDemolition !== null || tb.latestPossibleDemolition !== null) {
    const lo = tb.earliestPossibleDemolition ?? "?";
    const hi = tb.latestPossibleDemolition ?? "?";
    parts.push(`Demolition window: ${lo}–${hi}`);
  }

  return {
    documented,
    inferredBounds: parts.length > 0 ? parts.join(" · ") : null,
  };
}

export function PlaceDossierPanel(): ReactElement {
  const dataset = useExplorerStore((s) => s.dataset);
  const selectedPlaceId = useExplorerStore((s) => s.selectedPlaceId);
  const selectedStructureId = useExplorerStore((s) => s.selectedStructureId);
  const selectedYear = useExplorerStore((s) => s.selectedYear);
  const selectPlace = useExplorerStore((s) => s.selectPlace);
  const selectStructure = useExplorerStore((s) => s.selectStructure);
  const selectPhoto = useExplorerStore((s) => s.selectPhoto);
  const openEvidenceLens = useExplorerStore((s) => s.openEvidenceLens);
  const openRightPanel = useExplorerStore((s) => s.openRightPanel);
  const flyTo = useExplorerStore((s) => s.flyTo);

  const targetEntityId = selectedStructureId ?? selectedPlaceId;

  const dossier = useMemo(() => {
    if (!dataset || !targetEntityId) return null;
    return getEntityDossier(dataset, targetEntityId);
  }, [dataset, targetEntityId]);

  const sourceById = useMemo(() => {
    if (!dataset) return new Map<string, SourceRecord>();
    return new Map(dataset.sources.map((s) => [s.id, s]));
  }, [dataset]);

  const sortedClaims = useMemo(() => {
    if (!dossier) return [];
    // Prioritize claims that have visual pixel-crop evidence on an archival map sheet
    return [...dossier.claims].sort((a, b) => {
      const aVis = a.evidenceLensTarget?.hasVisualEvidence ? 1 : 0;
      const bVis = b.evidenceLensTarget?.hasVisualEvidence ? 1 : 0;
      return bVis - aVis;
    });
  }, [dossier]);

  if (!dataset) {
    return (
      <div className="ge-empty-note" role="status">
        Loading archival case file…
      </div>
    );
  }

  if (!dossier) {
    const featured =
      dataset.structures.find((s) => s.status === "vanished" && s.reviewStatus !== "rejected") ??
      dataset.structures[0];

    return (
      <div className="ge-empty-excavation" data-testid="place-dossier-empty">
        <FileSearch size={22} className="ge-accent-icon" aria-hidden="true" />
        <h3 className="ge-serif">No Archival Case File Open</h3>
        <p className="ge-help-copy">
          Select any historical building footprint or landmark on the Dallas map, or browse the
          accessible place directory to inspect provenance, site succession, and original Sanborn
          evidence crops.
        </p>
        <div className="ge-action-row">
          {featured && (
            <InstrumentButton variant="primary" onClick={() => selectStructure(featured.id)}>
              <Building2 size={12} aria-hidden="true" />
              <span>Inspect {featured.name}</span>
            </InstrumentButton>
          )}
          <InstrumentButton onClick={() => openRightPanel("browse")}>
            <span>Browse All Places</span>
          </InstrumentButton>
        </div>
      </div>
    );
  }

  const place = dossier.place;
  const primary = dossier.primaryStructure;
  const temporalBounds = primary?.temporalBounds ?? place?.temporalBounds ?? null;
  const periodInfo = temporalBounds ? formatValidPeriod(temporalBounds) : null;
  const temporalEval = primary ? evaluateStructureTemporalState(primary, selectedYear) : null;

  const alternateNames = Array.from(
    new Set([...(primary?.alternateNames ?? []), ...(place?.alternateNames ?? [])]),
  ).filter((n) => n.toLowerCase() !== dossier.title.toLowerCase());

  const handleFlyToSite = (): void => {
    const pt = primary?.centroid ?? place?.centroid;
    if (pt) {
      flyTo({ lon: pt[0], lat: pt[1], zoom: 17.5 });
    }
  };

  const relatedPlacesAndStructures = dossier.relatedNeighbors.filter(
    (n) => n.entityType === "place" || n.entityType === "structure",
  );

  return (
    <article className="ge-dossier" data-testid="place-dossier-panel" aria-label={`Dossier: ${dossier.title}`}>
      {/* Archival Case-File Masthead */}
      <header className="ge-dossier__masthead">
        <div className="ge-dossier__catalog-row">
          <span className="ge-mono ge-dossier__cat-id">
            CAT. NO. {dossier.entityId.toUpperCase()}
          </span>
          <div className="ge-dossier__masthead-badges">
            {primary && <StatusBadge status={primary.status} compact />}
            {dossier.reviewStatus && <ReviewStatusBadge status={dossier.reviewStatus} compact />}
          </div>
        </div>

        <h2 className="ge-dossier__title">{dossier.title}</h2>

        {place && primary && place.name !== primary.name && (
          <div className="ge-dossier__site-subtitle">
            <MapPin size={12} aria-hidden="true" />
            <span>Site: {place.name}</span>
          </div>
        )}

        {alternateNames.length > 0 && (
          <p className="ge-dossier__alt-names">
            <span className="ge-mono ge-dossier__alt-label">ALSO KNOWN AS:</span>{" "}
            {alternateNames.join(" · ")}
          </p>
        )}

        <p className="ge-dossier__summary">{dossier.summary}</p>

        {/* Quick Dossier Actions */}
        <div className="ge-action-row">
          <InstrumentButton onClick={handleFlyToSite}>
            <Compass size={12} aria-hidden="true" />
            <span>Center on Map</span>
          </InstrumentButton>
          <InstrumentButton onClick={() => openRightPanel("lineage")}>
            <GitFork size={12} aria-hidden="true" />
            <span>Lineage Graph</span>
          </InstrumentButton>
          {sortedClaims[0] && (
            <InstrumentButton
              variant="primary"
              onClick={() => openEvidenceLens(sortedClaims[0]!.claim.id)}
            >
              <Eye size={12} aria-hidden="true" />
              <span>Inspect Evidence</span>
            </InstrumentButton>
          )}
        </div>

        {/* Multi-structure parcel switcher */}
        {dossier.structures.length > 1 && (
          <div className="ge-parcel-switcher" aria-label="Documented structures at this site">
            <span className="ge-label-kicker">
              Structures on this parcel ({dossier.structures.length})
            </span>
            <div className="ge-chip-row">
              {dossier.structures.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`ge-entity-chip ${primary?.id === s.id ? "is-active" : ""}`}
                  onClick={() => selectStructure(s.id, { openDossier: true, fly: false })}
                  aria-current={primary?.id === s.id ? "true" : undefined}
                >
                  <Building2 size={11} aria-hidden="true" />
                  <span>{s.name}</span>
                  <span className="ge-mono ge-entity-chip__meta">
                    {s.temporalBounds.earliestKnown ?? "?"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Addresses & Location Metadata */}
      {place && (
        <section className="ge-section-block" aria-label="Historical and modern addresses">
          <HairlineDivider label="Location &amp; Street Addressing" />
          <dl className="ge-kv-list">
            {place.modernAddress && (
              <div className="ge-kv-list__row">
                <dt>Modern Address</dt>
                <dd className="ge-mono">{place.modernAddress}</dd>
              </div>
            )}
            {place.corridor && (
              <div className="ge-kv-list__row">
                <dt>Corridor / District</dt>
                <dd>
                  {place.corridor}
                  {place.neighborhood ? ` · ${place.neighborhood}` : ""}
                </dd>
              </div>
            )}
            <div className="ge-kv-list__row">
              <dt>Coordinates (WGS84)</dt>
              <dd className="ge-mono">
                {place.centroid[1].toFixed(5)}° N, {Math.abs(place.centroid[0]).toFixed(5)}° W
              </dd>
            </div>
          </dl>

          {place.historicalAddresses.length > 0 && (
            <div className="ge-subblock">
              <span className="ge-mono ge-sublist-kicker">Documented Historical Addresses</span>
              <ul className="ge-address-list">
                {place.historicalAddresses.map((addr, i) => (
                  <li key={`${addr.address}-${i}`} className="ge-address-list__item">
                    <span className="ge-mono ge-address-list__val">{addr.address}</span>
                    {(addr.validFromYear !== undefined || addr.validToYear !== undefined) && (
                      <span className="ge-mono ge-muted-tag">
                        {addr.validFromYear ?? "?"}–{addr.validToYear ?? "?"}
                      </span>
                    )}
                    {addr.blockNumber && (
                      <span className="ge-mono ge-muted-tag">Block {addr.blockNumber}</span>
                    )}
                    {addr.notes && <span className="ge-address-list__note">{addr.notes}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Documented Observation Period */}
      {periodInfo && temporalBounds && (
        <section className="ge-section-block" aria-label="Documented observation period">
          <HairlineDivider label="Documented Observation Period" />
          <div className="ge-temporal-card">
            <div className="ge-temporal-card__top">
              <div>
                <span className="ge-label-kicker">
                  Valid Time ({temporalBounds.kind === "exact" ? "Exact" : "Approximate"})
                </span>
                <div className="ge-mono ge-temporal-card__span">{periodInfo.documented}</div>
              </div>
              {temporalEval && (
                <TemporalStateBadge state={temporalEval.state} year={selectedYear} />
              )}
            </div>

            {periodInfo.inferredBounds && (
              <p className="ge-temporal-card__bounds ge-mono">{periodInfo.inferredBounds}</p>
            )}

            {temporalEval && (
              <p className="ge-temporal-card__reason">{temporalEval.reason}</p>
            )}

            {primary && primary.footprintObservations.length > 0 && (
              <div className="ge-epoch-pill-row">
                <span className="ge-mono ge-muted-tag">Observed in epochs:</span>
                {primary.footprintObservations
                  .slice()
                  .sort((a, b) => a.year - b.year)
                  .map((fo) => (
                    <span key={fo.observationId} className="ge-mono ge-year-chip">
                      {fo.year}
                    </span>
                  ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Four-Dimension Confidence Matrix */}
      {dossier.confidence && (
        <section className="ge-section-block" aria-label="Confidence assessment">
          <ConfidenceMatrix confidence={dossier.confidence} />
          {dossier.uncertaintyNotes.length > 0 && (
            <div className="ge-uncertainty-box" role="note">
              <div className="ge-uncertainty-box__head">
                <AlertTriangle size={12} aria-hidden="true" />
                <span>Documented Uncertainty &amp; Provenance Notes</span>
              </div>
              <ul>
                {dossier.uncertaintyNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Physical Attributes & Height Derivation Disclosure */}
      {primary && (
        <section className="ge-section-block" aria-label="Physical architectural attributes">
          <HairlineDivider label="Physical Attributes &amp; Massing" />
          <dl className="ge-attr-grid">
            <div className="ge-attr-cell">
              <dt>Stories</dt>
              <dd className="ge-mono">
                {primary.stories !== null ? `${primary.stories} stories` : "Unrecorded"}
              </dd>
            </div>
            <div className="ge-attr-cell">
              <dt>Est. Height</dt>
              <dd className="ge-mono">
                {primary.estimatedHeightMeters !== null
                  ? `~${primary.estimatedHeightMeters.toFixed(1)} m`
                  : "Not estimated"}
              </dd>
            </div>
            <div className="ge-attr-cell">
              <dt>Material</dt>
              <dd>{primary.material ?? "Not specified"}</dd>
            </div>
            <div className="ge-attr-cell">
              <dt>Architectural Style</dt>
              <dd>{primary.architecturalStyle ?? "Not specified"}</dd>
            </div>
            {primary.architect && (
              <div className="ge-attr-cell ge-attr-cell--wide">
                <dt>Architect / Designer</dt>
                <dd>{primary.architect}</dd>
              </div>
            )}
          </dl>

          <div className="ge-height-note">
            <Ruler size={12} aria-hidden="true" />
            <div>
              <span className="ge-mono ge-sublist-kicker">Height Derivation Disclosure</span>
              <p>{primary.heightDerivationNote}</p>
            </div>
          </div>
        </section>
      )}

      {/* Historical Uses (Strictly Separated from Occupants!) */}
      {primary && (
        <section className="ge-section-block" aria-label="Historical building uses">
          <HairlineDivider label="Historical Building Uses" />
          <div className="ge-chip-row">
            <span className="ge-badge ge-badge--evidence">
              Primary: {primary.primaryUseCategory.replace(/_/g, " ")}
            </span>
            {primary.historicalUses.map((use) => (
              <span key={use} className="ge-tag-chip">
                {use}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Historical Occupants (Organizations + Roles + Dates) */}
      <section className="ge-section-block" aria-label="Historical occupants and organizations">
        <HairlineDivider label={`Historical Occupants (${dossier.occupancies.length})`} />
        {dossier.occupancies.length === 0 ? (
          <p className="ge-muted-text">
            No organization occupancies from city directories or archival records are linked to this
            entity yet.
          </p>
        ) : (
          <ul className="ge-compact-list">
            {dossier.occupancies.map(({ occupancy, organization, structure }) => (
              <li key={occupancy.id} className="ge-compact-list__item">
                <div className="ge-compact-list__row">
                  <span className="ge-inline-icon-text">
                    <Users size={12} className="ge-accent-icon" aria-hidden="true" />
                    <strong>{organization?.name ?? occupancy.organizationId}</strong>
                  </span>
                  <span className="ge-mono ge-muted-tag">
                    {occupancy.temporalBounds.displayLabel ??
                      `${occupancy.temporalBounds.earliestKnown ?? "?"}–${occupancy.temporalBounds.latestKnown ?? "?"}`}
                  </span>
                </div>
                <div className="ge-compact-list__sub">
                  <span>{occupancy.role}</span>
                  {occupancy.floorOrSuite && <span> · {occupancy.floorOrSuite}</span>}
                  {occupancy.addressAsRecorded && (
                    <span className="ge-mono"> · Recorded: {occupancy.addressAsRecorded}</span>
                  )}
                  {structure && primary && structure.id !== primary.id && (
                    <span> · In {structure.name}</span>
                  )}
                </div>
                {occupancy.summary && <p className="ge-compact-list__sub">{occupancy.summary}</p>}
                {occupancy.sourceIds.length > 0 && (
                  <div className="ge-chip-row">
                    {occupancy.sourceIds.map((sid) => (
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
        )}
      </section>

      {/* Contemporary Site Status */}
      {(place?.contemporaryContext || primary?.demolitionNote || primary?.contemporaryReplacement) && (
        <section className="ge-section-block" aria-label="Contemporary site status">
          <HairlineDivider label="Contemporary Site Status" />
          {place?.contemporaryContext && (
            <p className="ge-body-copy">{place.contemporaryContext}</p>
          )}
          {primary?.demolitionNote && (
            <div className="ge-demolition-note">
              <span className="ge-mono ge-sublist-kicker">Demolition / Loss Record</span>
              <p>{primary.demolitionNote}</p>
            </div>
          )}
          {primary?.contemporaryReplacement && (
            <p className="ge-compact-list__sub">
              <strong>Present replacement:</strong> {primary.contemporaryReplacement}
            </p>
          )}
        </section>
      )}

      {/* Source-Linked Claims + Inspect Evidence Trigger */}
      <section className="ge-section-block" aria-label="Source-linked historical claims">
        <HairlineDivider label={`Source-Linked Claims (${sortedClaims.length})`} />
        {sortedClaims.length === 0 ? (
          <p className="ge-muted-text">No discrete provenance claims catalogued for this record.</p>
        ) : (
          <ul className="ge-claim-list">
            {sortedClaims.map(({ claim, sources, evidenceLensTarget }) => {
              const hasCrop = Boolean(evidenceLensTarget?.hasVisualEvidence);
              return (
                <li key={claim.id} className="ge-claim-card">
                  <div className="ge-claim-card__top">
                    <span className="ge-mono ge-claim-card__pred">
                      {claim.predicate.replace(/_/g, " ")}
                    </span>
                    <ReviewStatusBadge status={claim.reviewStatus} compact />
                  </div>

                  <p className="ge-claim-card__statement">{claim.statement}</p>

                  {claim.conflictNote && (
                    <p className="ge-claim-card__conflict">
                      <AlertTriangle size={11} aria-hidden="true" /> {claim.conflictNote}
                    </p>
                  )}

                  <ConfidenceBadges confidence={claim.confidence} compact />

                  <div className="ge-claim-card__footer">
                    <div className="ge-chip-row">
                      {sources.length > 0
                        ? sources.map((src) => (
                            <SourceCitationChip
                              key={src.id}
                              sourceId={src.id}
                              source={src}
                              compact
                            />
                          ))
                        : claim.sourceIds.map((sid) => (
                            <SourceCitationChip
                              key={sid}
                              sourceId={sid}
                              source={sourceById.get(sid)}
                              compact
                            />
                          ))}
                    </div>

                    <InstrumentButton
                      variant={hasCrop ? "primary" : "default"}
                      className="ge-inspect-btn"
                      onClick={() => openEvidenceLens(claim.id)}
                    >
                      <Eye size={12} aria-hidden="true" />
                      <span>Inspect Evidence</span>
                      {hasCrop && <span className="ge-mono ge-inspect-btn__tag">MAP CROP</span>}
                    </InstrumentButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Vertical Historical Succession Timeline */}
      {place && (
        <section className="ge-section-block" aria-label="Historical site succession">
          <HairlineDivider label="Historical Succession" />
          <SuccessionTimeline
            dataset={dataset}
            placeId={place.id}
            precomputed={dossier.succession}
            activeStructureId={primary?.id ?? null}
            onSelectStructure={(sid) => selectStructure(sid)}
          />
        </section>
      )}

      {/* Linked Archival Photographs */}
      {dossier.photographs.length > 0 && (
        <section className="ge-section-block" aria-label="Linked archival photographs">
          <HairlineDivider label={`Archival Photographs (${dossier.photographs.length})`} />
          <div className="ge-photo-grid" data-testid="dossier-photos">
            {dossier.photographs.map((photo) => (
              <button
                key={photo.id}
                type="button"
                className="ge-photo-thumb"
                onClick={() => selectPhoto(photo.id)}
                aria-label={`Inspect archival photograph: ${photo.title} (${photo.dateLabel})`}
              >
                <img
                  src={photo.thumbnailUrl || photo.imageUrl}
                  alt={`${photo.title} — ${photo.dateLabel} (${photo.institution})`}
                  loading="lazy"
                />
                <span className="ge-photo-thumb__caption">
                  <span className="ge-photo-thumb__title">{photo.title}</span>
                  <span className="ge-mono ge-photo-thumb__meta">
                    <Camera size={10} aria-hidden="true" /> {photo.dateLabel} · {photo.institution}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Linked Historical Events */}
      {dossier.events.length > 0 && (
        <section className="ge-section-block" aria-label="Linked historical events">
          <HairlineDivider label={`Historical Events (${dossier.events.length})`} />
          <ul className="ge-compact-list">
            {dossier.events.map((evt) => (
              <li key={evt.id} className="ge-compact-list__item">
                <div className="ge-compact-list__row">
                  <span className="ge-inline-icon-text">
                    <Calendar size={12} className="ge-accent-icon" aria-hidden="true" />
                    <strong>{evt.title}</strong>
                  </span>
                  <span className="ge-mono ge-muted-tag">{evt.dateLabel}</span>
                </div>
                <p className="ge-compact-list__sub">{evt.summary}</p>
                {evt.sourceIds.length > 0 && (
                  <div className="ge-chip-row">
                    {evt.sourceIds.map((sid) => (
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

      {/* Related Places & Entities */}
      {relatedPlacesAndStructures.length > 0 && (
        <section className="ge-section-block" aria-label="Related places and structures">
          <HairlineDivider label="Related Places &amp; Structures" />
          <div className="ge-chip-row">
            {relatedPlacesAndStructures.map((node) => (
              <button
                key={node.id}
                type="button"
                className="ge-entity-chip"
                onClick={() =>
                  node.entityType === "structure"
                    ? selectStructure(node.id)
                    : selectPlace(node.id)
                }
              >
                {node.entityType === "structure" ? (
                  <Building2 size={11} aria-hidden="true" />
                ) : (
                  <MapPin size={11} aria-hidden="true" />
                )}
                <span>{node.label}</span>
                {node.dateLabel && (
                  <span className="ge-mono ge-entity-chip__meta">{node.dateLabel}</span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Full Source Registry for this Case File */}
      {dossier.sources.length > 0 && (
        <section className="ge-section-block" aria-label="Archival source bibliography">
          <HairlineDivider label={`Archival Sources (${dossier.sources.length})`} />
          <ul className="ge-source-bib">
            {dossier.sources.map((src) => (
              <li key={src.id} className="ge-source-bib__item">
                <div className="ge-source-bib__top">
                  <span className="ge-mono ge-source-bib__id">[{src.id}]</span>
                  <span className="ge-mono ge-muted-tag">{src.dateLabel}</span>
                </div>
                <div className="ge-source-bib__title">{src.title}</div>
                <div className="ge-source-bib__inst">
                  {src.institution} · {src.rights}
                </div>
                {src.url && (
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ge-source-bib__link"
                  >
                    <Layers size={11} aria-hidden="true" />
                    <span>Open Original Archival Record</span>
                    <ExternalLink size={11} aria-hidden="true" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
