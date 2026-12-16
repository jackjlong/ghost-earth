import { Box } from "lucide-react";

interface ReconstructionBannerProps {
  selectedYear: number;
  observationLabel: string;
}

export function ReconstructionBanner({
  selectedYear,
  observationLabel,
}: ReconstructionBannerProps) {
  return (
    <div
      className="ge-instrument ge-corner-ticks ge-reconstruction-banner"
      role="status"
      aria-live="polite"
      data-testid="reconstruction-disclosure-banner"
    >
      <Box
        size={16}
        className="ge-reconstruction-banner__icon"
        aria-hidden="true"
      />
      <div className="ge-reconstruction-banner__body">
        <div className="ge-reconstruction-banner__title-row">
          <span className="ge-label-kicker" style={{ color: "var(--parchment)" }}>
            Spatial Reconstruction · {selectedYear}
          </span>
          <span className="ge-mono" style={{ fontSize: "0.68rem", color: "var(--text-secondary)" }}>
            ({observationLabel})
          </span>
        </div>
        <p className="ge-reconstruction-banner__copy">
          Reconstructed massing on real ground — not colored legend blocks. One limestone material;
          <strong> documented</strong> reads solid, <strong>estimated</strong> softer,{" "}
          <strong>illustrative</strong> airier (OSM city fabric in present-day years only). Names
          resolve as you zoom in. Historical years keep the archival map as the streetscape.
        </p>
      </div>
    </div>
  );
}
