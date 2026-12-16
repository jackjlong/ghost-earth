import type { ReactElement } from "react";
import { AlertCircle, Building2, Calendar, Compass, HelpCircle } from "lucide-react";
import type { GhostEarthDataset, SourceRecord } from "@ghost-earth/domain";
import { buildLocationSuccession, type LocationSuccession, type SuccessionStep } from "@ghost-earth/temporal-engine";
import { StatusBadge } from "../../components/StatusBadge";
import { SourceCitationChip } from "../../components/SourceCitationChip";

export interface SuccessionTimelineProps {
  dataset: GhostEarthDataset;
  placeId: string;
  precomputed?: LocationSuccession | null;
  activeStructureId?: string | null;
  onSelectStructure?: (structureId: string) => void;
}

function StepIcon({ step }: { step: SuccessionStep }): ReactElement {
  if (step.kind === "undocumented_gap") {
    return <HelpCircle size={13} strokeWidth={1.75} />;
  }
  if (step.kind === "event") {
    return <Calendar size={13} strokeWidth={1.75} />;
  }
  if (step.kind === "contemporary_state") {
    return <Compass size={13} strokeWidth={1.75} />;
  }
  return <Building2 size={13} strokeWidth={1.75} />;
}

export function SuccessionTimeline({
  dataset,
  placeId,
  precomputed,
  activeStructureId,
  onSelectStructure,
}: SuccessionTimelineProps): ReactElement {
  const succession = precomputed !== undefined ? precomputed : buildLocationSuccession(dataset, placeId);

  if (!succession) {
    return (
      <div className="ge-empty-note" role="status">
        No stratigraphic succession record found for place <code>{placeId}</code>.
      </div>
    );
  }

  const sourceById = new Map<string, SourceRecord>(dataset.sources.map((s) => [s.id, s]));

  return (
    <section className="ge-succession" aria-label="Historical site succession timeline">
      <div className="ge-succession__meta">
        <span className="ge-mono ge-succession__count">
          {succession.steps.length} stratigraphic phase{succession.steps.length === 1 ? "" : "s"}
        </span>
        {succession.hasUndocumentedGaps && (
          <span className="ge-succession__gap-flag">
            <AlertCircle size={11} aria-hidden="true" />
            <span>
              {succession.gapCount} undocumented interval{succession.gapCount === 1 ? "" : "s"} disclosed
            </span>
          </span>
        )}
      </div>

      <ol className="ge-succession__list">
        {succession.steps.map((step) => {
          const isSelectedStruct =
            step.kind === "structure_state" && step.entityId !== undefined && step.entityId === activeStructureId;
          const canSelectStruct =
            step.kind === "structure_state" && Boolean(step.entityId) && Boolean(onSelectStructure);

          return (
            <li
              key={step.id}
              className={`ge-succession__item ge-succession__item--${step.kind} ${
                isSelectedStruct ? "is-selected" : ""
              }`}
            >
              <div className="ge-succession__rail" aria-hidden="true">
                <span className={`ge-succession__node ge-succession__node--${step.kind}`}>
                  <StepIcon step={step} />
                </span>
                <span className="ge-succession__stem" />
              </div>

              <div className="ge-succession__card">
                <div className="ge-succession__card-top">
                  <span className="ge-mono ge-succession__date">{step.dateLabel}</span>
                  {step.structureStatus && <StatusBadge status={step.structureStatus} compact />}
                  {step.isGap && <span className="ge-badge ge-badge--unresolved ge-badge--compact">Archival Gap</span>}
                  {step.kind === "event" && (
                    <span className="ge-badge ge-badge--evidence ge-badge--compact">Transition Event</span>
                  )}
                  {step.kind === "contemporary_state" && (
                    <span className="ge-badge ge-badge--neutral ge-badge--compact">Present Site</span>
                  )}
                </div>

                {canSelectStruct ? (
                  <button
                    type="button"
                    className="ge-succession__title-btn"
                    onClick={() => onSelectStructure!(step.entityId!)}
                    aria-current={isSelectedStruct ? "true" : undefined}
                  >
                    {step.title}
                  </button>
                ) : (
                  <h4 className="ge-succession__title">{step.title}</h4>
                )}

                <p className="ge-succession__summary">{step.summary}</p>

                {step.occupants && step.occupants.length > 0 && (
                  <div className="ge-succession__occupants">
                    <span className="ge-mono ge-succession__occ-label">OCCUPANTS:</span>
                    <span>{step.occupants.join(" · ")}</span>
                  </div>
                )}

                {step.sourceIds.length > 0 && (
                  <div className="ge-chip-row ge-succession__sources">
                    {step.sourceIds.slice(0, 3).map((sid) => (
                      <SourceCitationChip key={sid} sourceId={sid} source={sourceById.get(sid)} compact />
                    ))}
                    {step.sourceIds.length > 3 && (
                      <span className="ge-mono ge-muted-tag">+{step.sourceIds.length - 3} more</span>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
