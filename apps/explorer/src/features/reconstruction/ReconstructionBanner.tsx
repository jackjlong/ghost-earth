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
            Schematic 3D Massing · {selectedYear}
          </span>
          <span className="ge-mono" style={{ fontSize: "0.68rem", color: "var(--text-secondary)" }}>
            ({observationLabel})
          </span>
        </div>
        <p className="ge-reconstruction-banner__copy">
          Schematic massing derived from documented footprints &amp; story counts — not photographic
          facades. Heights follow each structure&apos;s recorded derivation note; structures without
          recorded story heights remain near-flat footprints.
        </p>
      </div>
    </div>
  );
}
