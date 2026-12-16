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
          Massing is schematic, not photographic. Geometry classes:{" "}
          <strong>documented</strong> footprints from archival plates or surveys;{" "}
          <strong>estimated</strong> heights from recorded story counts;{" "}
          <strong>illustrative</strong> only when a derivation note says so. Modern satellite
          context remains visible underneath for orientation.
        </p>
      </div>
    </div>
  );
}
