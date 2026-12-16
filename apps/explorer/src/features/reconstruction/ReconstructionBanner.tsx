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
          Pitched limestone massing on real ground. <strong>Documented</strong> solid,{" "}
          <strong>estimated</strong> softer, <strong>illustrative</strong> airier. Present-day years
          add OSM city fabric (illustrative only). Historical years extrude researched structures on
          the archival streetscape — no invented buildings. Names resolve as you zoom in.
        </p>
      </div>
    </div>
  );
}
