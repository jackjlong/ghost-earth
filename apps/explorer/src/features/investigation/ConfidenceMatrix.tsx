import type { ReactElement } from "react";
import { Info } from "lucide-react";
import type { ConfidenceProfile } from "@ghost-earth/domain";
import { describeConfidenceProfile } from "../../components/ConfidenceBadges";

export interface ConfidenceMatrixProps {
  confidence: ConfidenceProfile;
  title?: string;
  compact?: boolean;
  className?: string;
}

const TIER_INDICATORS: Record<"high" | "medium" | "caution" | "conflict", { symbol: string; label: string }> = {
  high: { symbol: "●", label: "High archival grounding" },
  medium: { symbol: "◐", label: "Bounded archival grounding" },
  caution: { symbol: "△", label: "Approximate / inferred" },
  conflict: { symbol: "!", label: "Conflicted across sources" },
};

export function ConfidenceMatrix({
  confidence,
  title = "Four-Dimension Confidence Assessment",
  compact = false,
  className = "",
}: ConfidenceMatrixProps): ReactElement {
  const dimensions = describeConfidenceProfile(confidence);

  return (
    <section
      className={`ge-conf-matrix ${compact ? "ge-conf-matrix--compact" : ""} ${className}`.trim()}
      aria-label={title}
    >
      <div className="ge-conf-matrix__header">
        <span className="ge-label-kicker">{title}</span>
        <span
          className="ge-conf-matrix__method-hint"
          title="Each dimension is assessed independently using documentary criteria — never collapsed into an opaque percentage."
        >
          <Info size={11} aria-hidden="true" />
          <span>Qualitative rubric</span>
        </span>
      </div>

      <dl className="ge-conf-matrix__grid">
        {dimensions.map((dim) => {
          const indicator = TIER_INDICATORS[dim.tier];
          return (
            <div key={dim.key} className={`ge-conf-matrix__cell ge-conf-matrix__cell--${dim.tier}`}>
              <dt className="ge-conf-matrix__dim">{dim.title}</dt>
              <dd className="ge-conf-matrix__val-wrap">
                <span className="ge-conf-matrix__val">
                  <span
                    className={`ge-conf-matrix__sym ge-conf-matrix__sym--${dim.tier}`}
                    aria-hidden="true"
                    title={indicator.label}
                  >
                    {indicator.symbol}
                  </span>
                  <span>{dim.formatted}</span>
                </span>
                {!compact && <span className="ge-conf-matrix__desc">{dim.explanation}</span>}
              </dd>
            </div>
          );
        })}
      </dl>

      {confidence.notes && (
        <p className="ge-conf-matrix__note">
          <span className="ge-mono ge-conf-matrix__note-tag">NOTE</span>
          <span>{confidence.notes}</span>
        </p>
      )}
    </section>
  );
}
