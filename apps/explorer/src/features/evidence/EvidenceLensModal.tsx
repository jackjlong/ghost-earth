import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  FileText,
  Maximize2,
  RotateCcw,
  ScanSearch,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { getEvidenceLensTarget } from "@ghost-earth/evidence-engine";
import { useExplorerStore } from "../../state/explorerStore";
import { ReviewStatusBadge } from "../../components/StatusBadge";
import { ConfidenceMatrix } from "../investigation/ConfidenceMatrix";
import { InstrumentButton } from "../../design-system/primitives";

type LensViewMode = "crop" | "full";

export function EvidenceLensModal(): ReactElement | null {
  const dataset = useExplorerStore((s) => s.dataset);
  const claimId = useExplorerStore((s) => s.evidenceLensClaimId);
  const openEvidenceLens = useExplorerStore((s) => s.openEvidenceLens);

  const [viewMode, setViewMode] = useState<LensViewMode>("crop");
  const [userZoom, setUserZoom] = useState(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 680, h: 480 });
  const [imgStatus, setImgStatus] = useState<"loading" | "loaded" | "error">("loading");

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dragOriginRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(
    null,
  );

  const target = useMemo(() => {
    if (!dataset || !claimId) return null;
    return getEvidenceLensTarget(dataset, claimId);
  }, [dataset, claimId]);

  // Reset view controls whenever a different claim is opened
  useEffect(() => {
    setViewMode("crop");
    setUserZoom(1);
    setPanOffset({ x: 0, y: 0 });
    setImgStatus("loading");
  }, [claimId]);

  // Focus close button on mount for keyboard accessibility
  useEffect(() => {
    if (claimId) {
      closeBtnRef.current?.focus();
    }
  }, [claimId]);

  // Track viewport size cleanly so zoom/reticle math stays exact across desktop & mobile
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const measure = (): void => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: rect.width, h: rect.height });
      }
    };
    measure();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [claimId]);

  if (!claimId || !target) return null;

  const { claim, sources, primarySource, mapSheet, cropBox, normalizedCropBox, caption } = target;
  const hasVisual = Boolean(target.hasVisualEvidence && mapSheet && cropBox && normalizedCropBox);

  // Compute pixel-locked base stage size & camera transform
  let baseW = viewportSize.w - 24;
  let baseH = viewportSize.h - 24;
  let effectiveScale = userZoom;
  let tx = panOffset.x;
  let ty = panOffset.y;

  if (hasVisual && mapSheet && normalizedCropBox) {
    const sheetW = Math.max(1, mapSheet.imageWidthPx);
    const sheetH = Math.max(1, mapSheet.imageHeightPx);
    const pad = 24;
    const fitScale = Math.min(
      Math.max(80, viewportSize.w - pad) / sheetW,
      Math.max(80, viewportSize.h - pad) / sheetH,
    );
    baseW = sheetW * fitScale;
    baseH = sheetH * fitScale;

    if (viewMode === "crop") {
      const cropBaseW = Math.max(12, normalizedCropBox.widthNorm * baseW);
      const cropBaseH = Math.max(12, normalizedCropBox.heightNorm * baseH);
      const autoCropScale = Math.min(
        (viewportSize.w * 0.5) / cropBaseW,
        (viewportSize.h * 0.5) / cropBaseH,
      );
      const clampedAuto = Math.min(7.5, Math.max(1.5, autoCropScale));
      effectiveScale = clampedAuto * userZoom;

      const cxOffset = (normalizedCropBox.xNorm + normalizedCropBox.widthNorm / 2 - 0.5) * baseW;
      const cyOffset = (normalizedCropBox.yNorm + normalizedCropBox.heightNorm / 2 - 0.5) * baseH;
      tx = -cxOffset * effectiveScale + panOffset.x;
      ty = -cyOffset * effectiveScale + panOffset.y;
    } else {
      effectiveScale = userZoom;
      tx = panOffset.x;
      ty = panOffset.y;
    }
  }

  const handleResetView = (): void => {
    setUserZoom(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const handleSwitchMode = (mode: LensViewMode): void => {
    setViewMode(mode);
    setUserZoom(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!hasVisual) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      panX: panOffset.x,
      panY: panOffset.y,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!isDragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.startX;
    const dy = e.clientY - dragOriginRef.current.startY;
    setPanOffset({
      x: dragOriginRef.current.panX + dx,
      y: dragOriginRef.current.panY + dy,
    });
  };

  const handlePointerUp = (): void => {
    setIsDragging(false);
    dragOriginRef.current = null;
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>): void => {
    if (!hasVisual) return;
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setUserZoom((z) => Math.min(3.5, Math.max(0.6, Number((z + delta).toFixed(2)))));
  };

  const externalSources = sources.length > 0 ? sources : primarySource ? [primarySource] : [];

  return (
    <div
      className="ge-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) openEvidenceLens(null);
      }}
    >
      <div
        className="ge-modal ge-evidence-modal ge-corner-ticks"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ge-evidence-lens-title"
        data-testid="evidence-lens-modal"
      >
        {/* Top Modal Header */}
        <header className="ge-modal__header">
          <div className="ge-modal__header-left">
            <span className="ge-brand-mark" aria-hidden="true">
              <ScanSearch size={15} />
            </span>
            <div>
              <span className="ge-label-kicker">
                Evidence Lens · Claim {claim.id.toUpperCase()}
              </span>
              <h2 id="ge-evidence-lens-title" className="ge-modal__title">
                Primary Archival Proof Inspection
              </h2>
            </div>
          </div>

          <div className="ge-modal__header-right">
            <ReviewStatusBadge status={claim.reviewStatus} compact />
            <button
              ref={closeBtnRef}
              type="button"
              className="ge-btn ge-btn--icon"
              onClick={() => openEvidenceLens(null)}
              aria-label="Close Evidence Lens"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Modal Body: Archival Sheet Viewport + Provenance Rail */}
        <div className="ge-evidence-modal__body">
          {/* Left Stage: Pixel-Crop Archival Map Sheet Viewer */}
          <div className="ge-evidence-stage-col">
            {hasVisual && mapSheet && cropBox && normalizedCropBox ? (
              <>
                <div className="ge-evidence-toolbar">
                  <div className="ge-evidence-toolbar__group" role="group" aria-label="Evidence view mode">
                    <InstrumentButton
                      active={viewMode === "crop"}
                      variant={viewMode === "crop" ? "primary" : "default"}
                      onClick={() => handleSwitchMode("crop")}
                    >
                      <Crosshair size={12} aria-hidden="true" />
                      <span>Zoomed Crop View</span>
                    </InstrumentButton>
                    <InstrumentButton
                      active={viewMode === "full"}
                      variant={viewMode === "full" ? "primary" : "default"}
                      onClick={() => handleSwitchMode("full")}
                    >
                      <Maximize2 size={12} aria-hidden="true" />
                      <span>Full Sheet Context</span>
                    </InstrumentButton>
                  </div>

                  <div className="ge-evidence-toolbar__group">
                    <InstrumentButton
                      variant="icon"
                      onClick={() => setUserZoom((z) => Math.max(0.6, Number((z - 0.35).toFixed(2))))}
                      aria-label="Zoom out"
                      title="Zoom out"
                    >
                      <ZoomOut size={13} aria-hidden="true" />
                    </InstrumentButton>
                    <span className="ge-mono ge-evidence-zoom-readout">
                      {effectiveScale.toFixed(1)}×
                    </span>
                    <InstrumentButton
                      variant="icon"
                      onClick={() => setUserZoom((z) => Math.min(3.5, Number((z + 0.35).toFixed(2))))}
                      aria-label="Zoom in"
                      title="Zoom in"
                    >
                      <ZoomIn size={13} aria-hidden="true" />
                    </InstrumentButton>
                    <InstrumentButton
                      variant="icon"
                      onClick={handleResetView}
                      aria-label="Reset zoom and pan"
                      title="Reset zoom and pan"
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                    </InstrumentButton>
                  </div>
                </div>

                {/* Interactive Viewport */}
                <div
                  ref={viewportRef}
                  className={`ge-evidence-viewport ${isDragging ? "is-dragging" : ""}`}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onWheel={handleWheel}
                >
                  {/* Pixel-locked sheet & brass reticle stage */}
                  <div
                    className="ge-evidence-sheet-stage"
                    style={{
                      width: `${baseW}px`,
                      height: `${baseH}px`,
                      transform: `translate(${tx}px, ${ty}px) scale(${effectiveScale})`,
                    }}
                  >
                    <img
                      src={mapSheet.imageUrl}
                      alt={`${mapSheet.title} (${mapSheet.year})${caption ? ` — ${caption}` : ""}`}
                      className="ge-evidence-sheet-img"
                      draggable={false}
                      onLoad={() => setImgStatus("loaded")}
                      onError={() => setImgStatus("error")}
                    />

                    {/* Crisp Brass Architectural Reticle */}
                    <div
                      className={`ge-evidence-reticle ${
                        viewMode === "full" ? "ge-evidence-reticle--context" : ""
                      }`}
                      style={
                        {
                          left: `${normalizedCropBox.xNorm * 100}%`,
                          top: `${normalizedCropBox.yNorm * 100}%`,
                          width: `${normalizedCropBox.widthNorm * 100}%`,
                          height: `${normalizedCropBox.heightNorm * 100}%`,
                          borderWidth: `${Math.max(0.25, 1.5 / effectiveScale)}px`,
                          "--reticle-bracket-w": `${Math.max(0.4, 2.2 / effectiveScale)}px`,
                          "--reticle-hairline": `${Math.max(0.2, 1 / effectiveScale)}px`,
                          "--reticle-corner-len": `${Math.max(3, 12 / effectiveScale)}px`,
                        } as CSSProperties
                      }
                      aria-label={`Highlighted archival crop region at pixel ${cropBox.x}, ${cropBox.y}`}
                    >
                      <span className="ge-reticle-corner ge-reticle-corner--tl" aria-hidden="true" />
                      <span className="ge-reticle-corner ge-reticle-corner--tr" aria-hidden="true" />
                      <span className="ge-reticle-corner ge-reticle-corner--bl" aria-hidden="true" />
                      <span className="ge-reticle-corner ge-reticle-corner--br" aria-hidden="true" />
                      <span className="ge-reticle-cross-h" aria-hidden="true" />
                      <span className="ge-reticle-cross-v" aria-hidden="true" />
                    </div>
                  </div>

                  {/* Viewport overlay coordinate & crop status chip */}
                  <div className="ge-evidence-hud-strip ge-mono">
                    <span>
                      {viewMode === "crop" ? "CROP RETICLE" : "FULL SHEET CONTEXT"} · px ({cropBox.x},{" "}
                      {cropBox.y}) {cropBox.width}×{cropBox.height}
                    </span>
                    <span>Drag to pan</span>
                  </div>

                  {imgStatus === "error" && (
                    <div className="ge-evidence-img-fallback" role="alert">
                      <AlertTriangle size={18} aria-hidden="true" />
                      <span>Unable to load archival raster image ({mapSheet.imageUrl}).</span>
                    </div>
                  )}
                </div>

                {/* Sheet Provenance & Georeferencing Caption Bar */}
                <div className="ge-evidence-sheet-meta">
                  <div className="ge-evidence-sheet-meta__title">
                    <strong>{mapSheet.title}</strong>
                    <span className="ge-mono ge-muted-tag">
                      {mapSheet.year}
                      {mapSheet.scaleLabel ? ` · ${mapSheet.scaleLabel}` : ""}
                      {mapSheet.georef.rmsErrorMeters !== null
                        ? ` · Georef RMS ${mapSheet.georef.rmsErrorMeters.toFixed(1)} m`
                        : ""}
                    </span>
                  </div>
                  {caption && <p className="ge-evidence-sheet-meta__caption">{caption}</p>}
                  <p className="ge-mono ge-evidence-sheet-meta__note">{target.disclosureNote}</p>
                </div>
              </>
            ) : (
              <div className="ge-evidence-textual-stage">
                <FileText size={28} className="ge-accent-icon" aria-hidden="true" />
                <h3 className="ge-serif">Textual Archival Evidence Record</h3>
                <p className="ge-body-copy">{target.disclosureNote}</p>
                {primarySource && (
                  <div className="ge-archival-card">
                    <span className="ge-label-kicker">{primarySource.institution}</span>
                    <h4>{primarySource.title}</h4>
                    <p className="ge-compact-list__sub">{primarySource.citation}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Rail: Claim Statement, Confidence Matrix & Institutional Source Citations */}
          <aside className="ge-evidence-info-col" aria-label="Claim metadata and source citations">
            <section className="ge-section-block">
              <span className="ge-label-kicker">
                Documented Claim · {claim.predicate.replace(/_/g, " ")}
              </span>
              <blockquote className="ge-claim-blockquote">{claim.statement}</blockquote>

              {claim.yearRange && (claim.yearRange[0] !== null || claim.yearRange[1] !== null) && (
                <div className="ge-mono ge-muted-tag">
                  Valid years: {claim.yearRange[0] ?? "?"}–{claim.yearRange[1] ?? "?"}
                </div>
              )}

              {claim.conflictNote && (
                <div className="ge-uncertainty-box" role="note">
                  <div className="ge-uncertainty-box__head">
                    <AlertTriangle size={12} aria-hidden="true" />
                    <span>Source Conflict Disclosure</span>
                  </div>
                  <p>{claim.conflictNote}</p>
                </div>
              )}
            </section>

            <section className="ge-section-block">
              <ConfidenceMatrix confidence={claim.confidence} compact />
            </section>

            <section className="ge-section-block" aria-label="Originating archival sources">
              <span className="ge-label-kicker">
                Originating Archival Source{externalSources.length === 1 ? "" : "s"}
              </span>
              <ul className="ge-source-bib">
                {externalSources.map((src) => (
                  <li key={src.id} className="ge-source-bib__item ge-source-bib__item--card">
                    <div className="ge-source-bib__top">
                      <span className="ge-mono ge-source-bib__id">[{src.id}]</span>
                      <span className="ge-mono ge-muted-tag">{src.dateLabel}</span>
                    </div>
                    <div className="ge-source-bib__title">{src.title}</div>
                    <div className="ge-source-bib__inst">{src.institution}</div>
                    {src.collection && (
                      <div className="ge-compact-list__sub">Collection: {src.collection}</div>
                    )}
                    {src.callNumber && (
                      <div className="ge-mono ge-muted-tag">Call No: {src.callNumber}</div>
                    )}
                    <p className="ge-source-bib__citation">{src.citation}</p>
                    <div className="ge-compact-list__sub">
                      <strong>Rights:</strong> {src.rights}
                    </div>
                    {src.url && (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ge-btn ge-btn--primary ge-source-external-btn"
                      >
                        <span>Open Original Archival Source</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
