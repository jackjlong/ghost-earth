import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import {
  Building2,
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  MapPin,
  Shield,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PhotoLocationCertainty } from "@ghost-earth/domain";
import { useExplorerStore } from "../../state/explorerStore";
import { InstrumentButton } from "../../design-system/primitives";

const LOCATION_CERTAINTY_LABELS: Record<PhotoLocationCertainty, string> = {
  exact_camera_position: "Exact Camera Position",
  intersection_approximate: "Intersection Approximate",
  block_approximate: "Block Approximate",
  corridor_approximate: "Corridor Approximate",
  city_unplaced: "City-Level (Unplaced)",
};

function bearingToCardinal(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const idx = Math.round(normalized / 22.5) % 16;
  return `${Math.round(normalized)}° ${dirs[idx]!}`;
}

export function PhotoLightbox(): ReactElement | null {
  const dataset = useExplorerStore((s) => s.dataset);
  const selectedPhotoId = useExplorerStore((s) => s.selectedPhotoId);
  const selectPhoto = useExplorerStore((s) => s.selectPhoto);
  const selectPlace = useExplorerStore((s) => s.selectPlace);
  const selectStructure = useExplorerStore((s) => s.selectStructure);
  const flyTo = useExplorerStore((s) => s.flyTo);

  const [zoomed, setZoomed] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const photos = useMemo(
    () => (dataset ? dataset.photographs.filter((p) => p.reviewStatus !== "rejected") : []),
    [dataset],
  );

  const activeIndex = useMemo(
    () => photos.findIndex((p) => p.id === selectedPhotoId),
    [photos, selectedPhotoId],
  );

  const photo = activeIndex >= 0 ? photos[activeIndex] ?? null : null;

  useEffect(() => {
    setZoomed(false);
    if (selectedPhotoId) {
      closeBtnRef.current?.focus();
    }
  }, [selectedPhotoId]);

  // Keyboard arrow navigation between archival photographs
  useEffect(() => {
    if (!photo || photos.length <= 1) return;
    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        const prevIdx = (activeIndex - 1 + photos.length) % photos.length;
        selectPhoto(photos[prevIdx]!.id);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const nextIdx = (activeIndex + 1) % photos.length;
        selectPhoto(photos[nextIdx]!.id);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [photo, photos, activeIndex, selectPhoto]);

  const linkedEntities = useMemo(() => {
    if (!dataset || !photo) return [];
    const results: Array<{
      id: string;
      kind: "structure" | "place";
      name: string;
      centroid: [number, number];
    }> = [];
    const seen = new Set<string>();

    for (const relId of photo.relatedEntityIds) {
      if (seen.has(relId)) continue;
      const struct = dataset.structures.find((s) => s.id === relId && s.reviewStatus !== "rejected");
      if (struct) {
        seen.add(relId);
        results.push({ id: struct.id, kind: "structure", name: struct.name, centroid: struct.centroid });
        continue;
      }
      const place = dataset.places.find((p) => p.id === relId && p.reviewStatus !== "rejected");
      if (place) {
        seen.add(relId);
        results.push({ id: place.id, kind: "place", name: place.name, centroid: place.centroid });
      }
    }
    return results;
  }, [dataset, photo]);

  if (!selectedPhotoId || !photo) return null;

  const hasMultiple = photos.length > 1;
  const goPrev = (): void => {
    if (!hasMultiple) return;
    const prevIdx = (activeIndex - 1 + photos.length) % photos.length;
    selectPhoto(photos[prevIdx]!.id);
  };
  const goNext = (): void => {
    if (!hasMultiple) return;
    const nextIdx = (activeIndex + 1) % photos.length;
    selectPhoto(photos[nextIdx]!.id);
  };

  const handleFlyToLinked = (entity: (typeof linkedEntities)[number]): void => {
    selectPhoto(null);
    if (entity.kind === "structure") {
      selectStructure(entity.id, { openDossier: true, fly: true });
    } else {
      selectPlace(entity.id, { openDossier: true, fly: true });
    }
    flyTo({ lon: entity.centroid[0], lat: entity.centroid[1], zoom: 17.4 });
  };

  const handleFlyToCamera = (): void => {
    if (!photo.cameraLocation) return;
    selectPhoto(null);
    flyTo({
      lon: photo.cameraLocation[0],
      lat: photo.cameraLocation[1],
      zoom: 17.2,
      bearing: photo.viewBearingDeg ?? undefined,
    });
  };

  return (
    <div
      className="ge-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) selectPhoto(null);
      }}
    >
      <div
        className="ge-modal ge-photo-modal ge-corner-ticks"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ge-photo-lightbox-title"
        data-testid="photo-lightbox-modal"
      >
        {/* Header */}
        <header className="ge-modal__header">
          <div className="ge-modal__header-left">
            <span className="ge-brand-mark" aria-hidden="true">
              <Camera size={15} />
            </span>
            <div>
              <span className="ge-label-kicker">
                Archival Photograph · {photo.dateLabel}
                {hasMultiple ? ` · ${activeIndex + 1} of ${photos.length}` : ""}
              </span>
              <h2 id="ge-photo-lightbox-title" className="ge-modal__title">
                {photo.title}
              </h2>
            </div>
          </div>

          <div className="ge-modal__header-right">
            <InstrumentButton
              variant="icon"
              onClick={() => setZoomed((z) => !z)}
              aria-label={zoomed ? "Fit photograph to frame" : "Zoom photograph"}
              title={zoomed ? "Fit to frame" : "Zoom image"}
            >
              {zoomed ? <ZoomOut size={14} aria-hidden="true" /> : <ZoomIn size={14} aria-hidden="true" />}
            </InstrumentButton>
            {hasMultiple && (
              <>
                <InstrumentButton
                  variant="icon"
                  onClick={goPrev}
                  aria-label="Previous archival photograph"
                >
                  <ChevronLeft size={15} aria-hidden="true" />
                </InstrumentButton>
                <InstrumentButton
                  variant="icon"
                  onClick={goNext}
                  aria-label="Next archival photograph"
                >
                  <ChevronRight size={15} aria-hidden="true" />
                </InstrumentButton>
              </>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              className="ge-btn ge-btn--icon"
              onClick={() => selectPhoto(null)}
              aria-label="Close archival photograph lightbox"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="ge-photo-modal__body">
          {/* Full Archival Image Stage */}
          <div className={`ge-photo-stage ${zoomed ? "is-zoomed" : ""}`}>
            <img
              src={photo.imageUrl}
              alt={`${photo.title} — ${photo.subject} (${photo.dateLabel}, ${photo.institution})`}
              className="ge-photo-stage__img"
              onClick={() => setZoomed((z) => !z)}
            />
          </div>

          {/* Archival Metadata Sidebar */}
          <aside className="ge-photo-meta-col" aria-label="Archival photograph provenance">
            <section className="ge-section-block">
              <span className="ge-label-kicker">Subject &amp; Description</span>
              <p className="ge-body-copy">{photo.subject}</p>
              {photo.description && (
                <p className="ge-compact-list__sub">{photo.description}</p>
              )}
            </section>

            <section className="ge-section-block">
              <span className="ge-label-kicker">Repository &amp; Rights</span>
              <dl className="ge-kv-list">
                <div className="ge-kv-list__row">
                  <dt>Institution</dt>
                  <dd>{photo.institution}</dd>
                </div>
                <div className="ge-kv-list__row">
                  <dt>Date</dt>
                  <dd className="ge-mono">{photo.dateLabel}</dd>
                </div>
                <div className="ge-kv-list__row">
                  <dt>Rights</dt>
                  <dd className="ge-inline-icon-text">
                    <Shield size={11} className="ge-accent-icon" aria-hidden="true" />
                    <span>{photo.rights}</span>
                  </dd>
                </div>
              </dl>

              {photo.sourceUrl && (
                <a
                  href={photo.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ge-btn ge-btn--primary ge-source-external-btn"
                >
                  <span>View Original Institutional Record</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              )}
            </section>

            {/* Camera Geolocation & Bearing Indicator */}
            <section className="ge-section-block" aria-label="Camera position and view bearing">
              <span className="ge-label-kicker">Camera Position &amp; Bearing</span>
              <div className="ge-camera-box">
                <div className="ge-camera-box__compass" aria-hidden="true">
                  <svg viewBox="0 0 56 56" width="52" height="52">
                    <circle
                      cx="28"
                      cy="28"
                      r="24"
                      fill="rgba(17, 21, 18, 0.7)"
                      stroke="rgba(232, 230, 219, 0.24)"
                      strokeWidth="1"
                    />
                    <text x="28" y="11" textAnchor="middle" fill="#9CA49A" fontSize="7" fontFamily="var(--font-mono)">
                      N
                    </text>
                    <text x="47" y="30.5" textAnchor="middle" fill="#7D867C" fontSize="6.5" fontFamily="var(--font-mono)">
                      E
                    </text>
                    <text x="28" y="50" textAnchor="middle" fill="#7D867C" fontSize="6.5" fontFamily="var(--font-mono)">
                      S
                    </text>
                    <text x="9" y="30.5" textAnchor="middle" fill="#7D867C" fontSize="6.5" fontFamily="var(--font-mono)">
                      W
                    </text>
                    {photo.viewBearingDeg !== null ? (
                      <g transform={`rotate(${photo.viewBearingDeg} 28 28)`}>
                        <path d="M 28 28 L 21 10 A 19 19 0 0 1 35 10 Z" fill="rgba(200, 164, 110, 0.28)" />
                        <line x1="28" y1="28" x2="28" y2="9" stroke="#C8A46E" strokeWidth="1.75" />
                        <circle cx="28" cy="28" r="2.5" fill="#E4D9BF" />
                      </g>
                    ) : (
                      <circle cx="28" cy="28" r="3" fill="#5F747F" />
                    )}
                  </svg>
                </div>

                <div className="ge-camera-box__meta">
                  <div className="ge-badge ge-badge--evidence ge-badge--compact">
                    {LOCATION_CERTAINTY_LABELS[photo.locationCertainty]}
                  </div>
                  <div className="ge-mono ge-compact-list__sub">
                    {photo.viewBearingDeg !== null
                      ? `Bearing: ${bearingToCardinal(photo.viewBearingDeg)}`
                      : "Bearing: Not established"}
                  </div>
                  {photo.cameraLocation ? (
                    <div className="ge-mono ge-muted-tag">
                      {photo.cameraLocation[1].toFixed(5)}° N,{" "}
                      {Math.abs(photo.cameraLocation[0]).toFixed(5)}° W
                    </div>
                  ) : (
                    <div className="ge-mono ge-muted-tag">Camera coordinates approximate / unplaced</div>
                  )}
                </div>
              </div>

              {photo.cameraLocation && (
                <InstrumentButton onClick={handleFlyToCamera} style={{ marginTop: 8, width: "100%" }}>
                  <Compass size={12} aria-hidden="true" />
                  <span>Fly to Camera Location on Map</span>
                </InstrumentButton>
              )}
            </section>

            {/* Linked Structures / Places */}
            {linkedEntities.length > 0 && (
              <section className="ge-section-block" aria-label="Linked historical structures and places">
                <span className="ge-label-kicker">Linked Historical Sites</span>
                <div className="ge-linked-site-list">
                  {linkedEntities.map((entity) => (
                    <button
                      key={entity.id}
                      type="button"
                      className="ge-linked-site-btn"
                      onClick={() => handleFlyToLinked(entity)}
                    >
                      <span className="ge-inline-icon-text">
                        {entity.kind === "structure" ? (
                          <Building2 size={12} className="ge-accent-icon" aria-hidden="true" />
                        ) : (
                          <MapPin size={12} className="ge-accent-icon" aria-hidden="true" />
                        )}
                        <strong>{entity.name}</strong>
                      </span>
                      <span className="ge-mono ge-linked-site-btn__cta">Fly to site on map →</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
