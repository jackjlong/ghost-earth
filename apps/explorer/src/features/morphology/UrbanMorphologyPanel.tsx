import { useMemo, type ReactElement } from "react";
import { AlertCircle, ArrowLeftRight, BarChart3, Building2, Info, Layers } from "lucide-react";
import type { StructureUseCategory } from "@ghost-earth/domain";
import { computeUrbanMorphology, detectUrbanChange } from "@ghost-earth/spatial-engine";
import { useExplorerStore } from "../../state/explorerStore";
import { ChangeClassificationBadge } from "../../components/StatusBadge";
import { HairlineDivider } from "../../design-system/primitives";

const USE_COLORS: Record<StructureUseCategory, string> = {
  commercial: "#C8A46E",
  office: "#9CA49A",
  hospitality: "#C16C52",
  civic: "#7D9C91",
  entertainment: "#B88C64",
  industrial: "#5F747F",
  warehouse: "#6E7F79",
  rail_transport: "#8B7465",
  religious: "#A99A7E",
  mixed_use: "#8E9C8B",
  residential: "#78858E",
  unknown: "#4C585A",
};

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function formatCategoryLabel(cat: string): string {
  return cat
    .split("_")
    .map((part) => (part.length > 0 ? `${part[0]!.toUpperCase()}${part.slice(1)}` : part))
    .join(" ");
}

export function UrbanMorphologyPanel(): ReactElement {
  const dataset = useExplorerStore((s) => s.dataset);
  const selectedYear = useExplorerStore((s) => s.selectedYear);
  const comparisonYear = useExplorerStore((s) => s.comparisonYear);
  const setSelectedYear = useExplorerStore((s) => s.setSelectedYear);
  const setComparisonYear = useExplorerStore((s) => s.setComparisonYear);
  const selectStructure = useExplorerStore((s) => s.selectStructure);

  const sortedEpochs = useMemo(() => {
    if (!dataset) return [];
    return [...dataset.epochs].sort((a, b) => a.year - b.year);
  }, [dataset]);

  const report = useMemo(() => {
    if (!dataset) return null;
    return computeUrbanMorphology(dataset, selectedYear);
  }, [dataset, selectedYear]);

  const changeReport = useMemo(() => {
    if (!dataset) return null;
    const fromY = Math.min(comparisonYear, selectedYear);
    const toY = Math.max(comparisonYear, selectedYear);
    return detectUrbanChange(dataset, fromY, toY);
  }, [dataset, comparisonYear, selectedYear]);

  if (!dataset || !report || !changeReport) {
    return (
      <div className="ge-empty-note" role="status">
        Loading urban morphology metrics…
      </div>
    );
  }

  const maxBucketCount = Math.max(
    1,
    ...report.footprintAreaDistribution.buckets.map((b) => b.count),
  );
  const builtHectares = report.totalBuiltFootprintAreaM2 / 10_000;
  const denomHectares = report.denominatorAreaM2 / 10_000;
  const coveragePct =
    report.builtCoverageRatio !== null ? (report.builtCoverageRatio * 100).toFixed(1) : "N/A";
  const persistencePct =
    report.persistenceVsEarliestEpoch.persistenceRate !== null
      ? `${(report.persistenceVsEarliestEpoch.persistenceRate * 100).toFixed(1)}%`
      : "N/A";

  const notableChanges = changeReport.items
    .filter((i) => i.classification !== "persisting")
    .slice(0, 8);

  return (
    <div className="ge-panel-stack" data-testid="urban-morphology-panel">
      {/* Epoch Selector Header */}
      <div className="ge-archival-card ge-archival-card--brass">
        <div className="ge-morphology-header">
          <div>
            <span className="ge-label-kicker">Temporal Urban Morphology</span>
            <h3 className="ge-panel-subtitle">
              {report.observationYear ?? selectedYear} Built Fabric Analysis
            </h3>
          </div>
          <BarChart3 size={18} className="ge-accent-icon" aria-hidden="true" />
        </div>

        <div className="ge-epoch-select-grid">
          <label className="ge-field-label">
            <span className="ge-label-kicker">Target Epoch</span>
            <select
              className="ge-select"
              value={report.observationYear ?? selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              aria-label="Target morphology observation epoch"
            >
              {sortedEpochs.map((ep) => (
                <option key={ep.id} value={ep.year}>
                  {ep.year} — {ep.label}
                </option>
              ))}
            </select>
          </label>
          <label className="ge-field-label">
            <span className="ge-label-kicker">Compare Against</span>
            <select
              className="ge-select"
              value={comparisonYear}
              onChange={(e) => setComparisonYear(Number(e.target.value))}
              aria-label="Comparison observation epoch"
            >
              {sortedEpochs.map((ep) => (
                <option key={ep.id} value={ep.year}>
                  {ep.year} — {ep.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!report.isExactEpochMatch && report.observationYear !== null && (
          <div className="ge-disclosure-inline">
            <AlertCircle size={12} aria-hidden="true" />
            <span>
              Selected year <strong>{report.requestedYear}</strong> resolved to nearest documented
              observation epoch <strong>{report.observationYear}</strong> ({report.epochLabel}).
            </span>
          </div>
        )}
      </div>

      {/* Primary KPI Grid */}
      <section className="ge-kpi-grid" aria-label="Morphology summary metrics">
        <div className="ge-kpi-cell">
          <span className="ge-label-kicker">Observed Buildings</span>
          <span className="ge-kpi-cell__val ge-mono">{report.structureCount}</span>
          <span className="ge-kpi-cell__sub">
            {report.statusBreakdown.vanished} vanished · {report.statusBreakdown.surviving} surviving
          </span>
        </div>

        <div className="ge-kpi-cell">
          <span className="ge-label-kicker">Total Built Footprint</span>
          <span className="ge-kpi-cell__val ge-mono">
            {formatNumber(report.totalBuiltFootprintAreaM2)} m²
          </span>
          <span className="ge-kpi-cell__sub">{builtHectares.toFixed(2)} ha mapped footprint</span>
        </div>

        <div className="ge-kpi-cell">
          <span className="ge-label-kicker">Median Footprint</span>
          <span className="ge-kpi-cell__val ge-mono">
            {formatNumber(report.medianFootprintAreaM2)} m²
          </span>
          <span className="ge-kpi-cell__sub">Mean {formatNumber(report.meanFootprintAreaM2)} m²</span>
        </div>

        <div className="ge-kpi-cell">
          <span className="ge-label-kicker">Persistence vs {report.persistenceVsEarliestEpoch.baselineYear ?? "Base"}</span>
          <span className="ge-kpi-cell__val ge-mono">{persistencePct}</span>
          <span className="ge-kpi-cell__sub">
            {report.persistenceVsEarliestEpoch.persistedCount}/
            {report.persistenceVsEarliestEpoch.comparableBaselineCount} comparable
          </span>
        </div>
      </section>

      {/* Footprint Size Distribution SVG Bar Chart */}
      <section className="ge-section-block" aria-label="Footprint size distribution">
        <HairlineDivider label="Footprint Size Distribution (m²)" />
        <div className="ge-svg-chart-wrap">
          <svg
            viewBox="0 0 380 156"
            className="ge-morphology-svg"
            role="img"
            aria-label={`Bar chart of building footprint size distribution across ${report.structureCount} documented structures`}
          >
            {/* Subtle drafting baseline grid */}
            <line x1="108" y1="8" x2="108" y2="146" stroke="rgba(232,230,219,0.22)" strokeWidth="1" />
            <line x1="220" y1="8" x2="220" y2="146" stroke="rgba(232,230,219,0.08)" strokeDasharray="2 3" />
            <line x1="332" y1="8" x2="332" y2="146" stroke="rgba(232,230,219,0.08)" strokeDasharray="2 3" />

            {report.footprintAreaDistribution.buckets.map((bucket, idx) => {
              const y = 14 + idx * 27;
              const barMaxWidth = 224;
              const barWidth =
                bucket.count > 0 ? Math.max(4, (bucket.count / maxBucketCount) * barMaxWidth) : 0;

              return (
                <g key={bucket.label}>
                  <text
                    x="100"
                    y={y + 13}
                    textAnchor="end"
                    fill="#9CA49A"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                  >
                    {bucket.label}
                  </text>
                  <rect
                    x="108"
                    y={y + 2}
                    width={barMaxWidth}
                    height="15"
                    fill="rgba(232,230,219,0.04)"
                    stroke="rgba(232,230,219,0.08)"
                    strokeWidth="0.75"
                  />
                  {barWidth > 0 && (
                    <rect
                      x="108"
                      y={y + 2}
                      width={barWidth}
                      height="15"
                      fill="rgba(200,164,110,0.48)"
                      stroke="#C8A46E"
                      strokeWidth="1"
                    />
                  )}
                  <text
                    x={108 + barWidth + 6}
                    y={y + 13}
                    fill="#E4D9BF"
                    fontSize="10.5"
                    fontFamily="var(--font-mono)"
                  >
                    {bucket.count}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="ge-quartile-strip ge-mono">
          <span>Min {formatNumber(report.footprintAreaDistribution.minM2)} m²</span>
          <span>P25 {formatNumber(report.footprintAreaDistribution.p25M2)} m²</span>
          <span>Med {formatNumber(report.footprintAreaDistribution.medianM2)} m²</span>
          <span>P75 {formatNumber(report.footprintAreaDistribution.p75M2)} m²</span>
          <span>Max {formatNumber(report.footprintAreaDistribution.maxM2)} m²</span>
        </div>
      </section>

      {/* Land-Use Composition */}
      <section className="ge-section-block" aria-label="Land-use composition">
        <HairlineDivider label="Land-Use Composition" />
        {report.landUseBreakdown.length === 0 ? (
          <p className="ge-muted-text">No documented structure uses in this epoch.</p>
        ) : (
          <>
            <div className="ge-stacked-bar" aria-hidden="true">
              {report.landUseBreakdown.map((slice) => (
                <div
                  key={slice.category}
                  style={{
                    width: `${Math.max(2, slice.shareOfArea * 100)}%`,
                    backgroundColor: USE_COLORS[slice.category] ?? "#5F747F",
                  }}
                  title={`${formatCategoryLabel(slice.category)}: ${formatNumber(slice.totalAreaM2)} m² (${(slice.shareOfArea * 100).toFixed(1)}%)`}
                />
              ))}
            </div>

            <ul className="ge-use-list">
              {report.landUseBreakdown.map((slice) => (
                <li key={slice.category} className="ge-use-list__row">
                  <span className="ge-use-list__name">
                    <span
                      className="ge-use-dot"
                      style={{ backgroundColor: USE_COLORS[slice.category] ?? "#5F747F" }}
                      aria-hidden="true"
                    />
                    <span>{formatCategoryLabel(slice.category)}</span>
                  </span>
                  <span className="ge-mono ge-use-list__nums">
                    <span>{slice.count} bldg</span>
                    <span>{formatNumber(slice.totalAreaM2)} m²</span>
                    <span>{(slice.shareOfArea * 100).toFixed(1)}%</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Epoch-to-Epoch Change Comparison */}
      <section className="ge-section-block" aria-label="Epoch change comparison">
        <HairlineDivider
          label={`Urban Change (${changeReport.fromObservationYear ?? changeReport.fromYear} → ${changeReport.toObservationYear ?? changeReport.toYear})`}
        />

        <div className="ge-change-counts-grid ge-mono">
          <div className="ge-change-pill ge-change-pill--surviving">
            <span>Constructed</span>
            <strong>{changeReport.summary.constructed}</strong>
          </div>
          <div className="ge-change-pill ge-change-pill--vanished">
            <span>Demolished</span>
            <strong>{changeReport.summary.demolished}</strong>
          </div>
          <div className="ge-change-pill ge-change-pill--neutral">
            <span>Persisting</span>
            <strong>{changeReport.summary.persisting}</strong>
          </div>
          <div className="ge-change-pill ge-change-pill--altered">
            <span>Altered / Use</span>
            <strong>
              {changeReport.summary.expanded +
                changeReport.summary.reduced +
                changeReport.summary.use_changed}
            </strong>
          </div>
          <div className="ge-change-pill ge-change-pill--unresolved">
            <span>Unobserved</span>
            <strong>{changeReport.summary.unobserved}</strong>
          </div>
          <div className="ge-change-pill ge-change-pill--evidence">
            <span>Net Δ Area</span>
            <strong>
              {changeReport.summary.netBuiltAreaDeltaM2 >= 0 ? "+" : ""}
              {formatNumber(changeReport.summary.netBuiltAreaDeltaM2)} m²
            </strong>
          </div>
        </div>

        <p className="ge-help-copy">
          <ArrowLeftRight size={11} aria-hidden="true" /> {changeReport.coverageNote}
        </p>

        {notableChanges.length > 0 && (
          <ul className="ge-compact-list">
            {notableChanges.map((item) => (
              <li key={`${item.structureId}-${item.classification}`} className="ge-compact-list__item">
                <button
                  type="button"
                  className="ge-inline-row-btn"
                  onClick={() => selectStructure(item.structureId)}
                >
                  <span className="ge-inline-icon-text">
                    <Building2 size={12} aria-hidden="true" />
                    <strong>{item.name}</strong>
                  </span>
                  <ChangeClassificationBadge classification={item.classification} compact />
                </button>
                <p className="ge-compact-list__sub">{item.explanation}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Mandatory Denominator, Study Extent & Method Disclosure */}
      <section
        className="ge-method-disclosure"
        aria-label="Denominator, study extent, coverage, and calculation methodology"
      >
        <div className="ge-method-disclosure__title">
          <Info size={13} aria-hidden="true" />
          <span>Mandatory Methodological &amp; Denominator Disclosure</span>
        </div>

        <dl className="ge-disclosure-dl">
          <div>
            <dt>Denominator Area</dt>
            <dd className="ge-mono">
              {formatNumber(report.denominatorAreaM2)} m² ({denomHectares.toFixed(2)} ha) · Built
              coverage ratio: {coveragePct}%
            </dd>
          </div>
          <div>
            <dt>Study Extent</dt>
            <dd>
              {report.studyExtent.description}
              <span className="ge-mono ge-block-meta">
                BBox [{report.studyExtent.bbox.map((v) => v.toFixed(4)).join(", ")}] ·{" "}
                {report.studyExtent.coveragePolygonCount} coverage polygon(s)
              </span>
            </dd>
          </div>
          <div>
            <dt>Observation Coverage</dt>
            <dd>{report.coverageNote}</dd>
          </div>
          <div>
            <dt>Persistence Rule</dt>
            <dd>{report.persistenceVsEarliestEpoch.note}</dd>
          </div>
          <div>
            <dt>Calculation Method</dt>
            <dd>
              <Layers size={11} aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 4 }} />
              {report.method}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
