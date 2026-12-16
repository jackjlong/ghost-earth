import { useEffect, useMemo, useState, type FormEvent, type ReactElement } from "react";
import {
  AlertTriangle,
  BookOpen,
  Building2,
  ExternalLink,
  Eye,
  MapPin,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { SourceRecord } from "@ghost-earth/domain";
import { formatConfidenceDimensionLabel } from "@ghost-earth/domain";
import { askThePast, type AskThePastResponse } from "@ghost-earth/evidence-engine";
import { resolveHistoricalAddress, type AddressResolutionResult } from "@ghost-earth/spatial-engine";
import { useExplorerStore } from "../../state/explorerStore";
import { HairlineDivider, InstrumentButton } from "../../design-system/primitives";

const CURATED_STARTER_QUESTIONS: readonly string[] = [
  "What vanished buildings stood here?",
  "What stood on Commerce & Akard before the present building?",
  "What existed along Elm Street in 1921?",
  "How did railways and the Trinity River change downtown?",
  "Which businesses occupied this corridor?",
];

interface InlineParagraphProps {
  text: string;
  sourceById: Map<string, SourceRecord>;
  activeSourceId: string | null;
  onSelectSource: (sourceId: string) => void;
}

function CitedParagraph({
  text,
  sourceById,
  activeSourceId,
  onSelectSource,
}: InlineParagraphProps): ReactElement {
  const tokens = text.split(/(\[[a-zA-Z0-9_.:-]+\])/g);

  return (
    <p className="ge-ask-paragraph">
      {tokens.map((token, idx) => {
        const match = token.match(/^\[([a-zA-Z0-9_.:-]+)\]$/);
        if (match) {
          const sid = match[1]!;
          const src = sourceById.get(sid);
          if (src) {
            return (
              <button
                key={`${sid}-${idx}`}
                type="button"
                className={`ge-inline-cite ${activeSourceId === sid ? "is-active" : ""}`}
                onClick={() => onSelectSource(sid)}
                title={`${src.title} — ${src.institution} (${src.dateLabel})`}
              >
                [{src.shortTitle ?? sid}]
              </button>
            );
          }
        }
        return <span key={idx}>{token}</span>;
      })}
    </p>
  );
}

export function AskThePastPanel(): ReactElement {
  const dataset = useExplorerStore((s) => s.dataset);
  const selectedYear = useExplorerStore((s) => s.selectedYear);
  const mapBounds = useExplorerStore((s) => s.mapBounds);
  const selectedPlaceId = useExplorerStore((s) => s.selectedPlaceId);
  const highlightedEntityIds = useExplorerStore((s) => s.highlightedEntityIds);
  const setHighlightedEntityIds = useExplorerStore((s) => s.setHighlightedEntityIds);
  const selectPlace = useExplorerStore((s) => s.selectPlace);
  const selectStructure = useExplorerStore((s) => s.selectStructure);
  const openEvidenceLens = useExplorerStore((s) => s.openEvidenceLens);
  const flyTo = useExplorerStore((s) => s.flyTo);

  const [questionInput, setQuestionInput] = useState("");
  const [submittedQuestion, setSubmittedQuestion] = useState<string | null>(null);
  const [response, setResponse] = useState<AskThePastResponse | null>(null);
  const [addressLookup, setAddressLookup] = useState<AddressResolutionResult | null>(null);
  const [focusedSourceId, setFocusedSourceId] = useState<string | null>(null);
  const [useViewportBounds, setUseViewportBounds] = useState(false);

  const sourceById = useMemo(() => {
    if (!dataset) return new Map<string, SourceRecord>();
    return new Map(dataset.sources.map((s) => [s.id, s]));
  }, [dataset]);

  const entityMetaById = useMemo(() => {
    const map = new Map<
      string,
      { label: string; kind: "place" | "structure" | "infrastructure" | "organization"; lonLat?: [number, number] }
    >();
    if (!dataset) return map;
    for (const p of dataset.places) {
      map.set(p.id, { label: p.name, kind: "place", lonLat: p.centroid });
    }
    for (const s of dataset.structures) {
      map.set(s.id, { label: s.name, kind: "structure", lonLat: s.centroid });
    }
    for (const o of dataset.organizations) {
      map.set(o.id, { label: o.name, kind: "organization" });
    }
    for (const inf of dataset.infrastructure) {
      const firstCoord =
        inf.geometry.type === "LineString"
          ? inf.geometry.coordinates[0]
          : inf.geometry.coordinates[0]?.[0];
      map.set(inf.id, { label: inf.name, kind: "infrastructure", lonLat: firstCoord });
    }
    return map;
  }, [dataset]);

  const runQuery = (rawQuestion: string): void => {
    const trimmed = rawQuestion.trim();
    if (!dataset || !trimmed) return;

    const ans = askThePast(dataset, trimmed, {
      selectedYear,
      bounds: useViewportBounds && mapBounds ? mapBounds : undefined,
      selectedPlaceId,
    });
    const addr = resolveHistoricalAddress(dataset, trimmed);

    setQuestionInput(trimmed);
    setSubmittedQuestion(trimmed);
    setResponse(ans);
    setAddressLookup(addr.matches.length > 0 ? addr : null);
    setFocusedSourceId(null);
    setHighlightedEntityIds(ans.highlightedEntityIds);
  };

  // Clear highlight on unmount if desired? Keep highlights active while user explores the map!
  useEffect(() => {
    if (!dataset && response) {
      setResponse(null);
    }
  }, [dataset, response]);

  if (!dataset) {
    return (
      <div className="ge-empty-note" role="status">
        Loading Dallas archival index…
      </div>
    );
  }

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault();
    runQuery(questionInput);
  };

  const handleEntityClick = (entityId: string): void => {
    const meta = entityMetaById.get(entityId);
    if (!meta) return;
    if (meta.kind === "structure") {
      selectStructure(entityId);
    } else if (meta.kind === "place") {
      selectPlace(entityId);
    } else if (meta.lonLat) {
      flyTo({ lon: meta.lonLat[0], lat: meta.lonLat[1], zoom: 16.4 });
    }
  };

  const focusedSource = focusedSourceId ? sourceById.get(focusedSourceId) ?? null : null;

  return (
    <div className="ge-panel-stack" data-testid="ask-the-past-panel">
      {/* Grounded Research Assistant Header & Input */}
      <div className="ge-archival-card ge-archival-card--brass">
        <div className="ge-ask-header-row">
          <div>
            <span className="ge-label-kicker">Deterministic Archival Retrieval</span>
            <h3 className="ge-panel-subtitle">Ask the Past</h3>
          </div>
          <span className="ge-badge ge-badge--surviving ge-badge--compact">
            <ShieldCheck size={11} aria-hidden="true" />
            <span>Source-Grounded</span>
          </span>
        </div>

        <p className="ge-help-copy">
          Every answer is deterministically synthesized from validated Dallas archival records,
          georeferenced Sanborn maps, and city directories — zero ungrounded fabrication.
        </p>

        <form onSubmit={handleSubmit} className="ge-ask-form">
          <div className="ge-search-input-wrap">
            <Search size={14} className="ge-search-input-wrap__icon" aria-hidden="true" />
            <input
              type="text"
              className="ge-text-input ge-text-input--with-icon"
              placeholder="Ask about vanished buildings, Elm St in 1921, Commerce & Akard…"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              aria-label="Ask a historical question or enter a Dallas address"
            />
            {questionInput && (
              <button
                type="button"
                className="ge-clear-btn"
                onClick={() => setQuestionInput("")}
                aria-label="Clear question"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="ge-ask-form__footer">
            <label className="ge-checkbox-inline">
              <input
                type="checkbox"
                checked={useViewportBounds}
                onChange={(e) => setUseViewportBounds(e.target.checked)}
              />
              <span>Constrain to current map view ({selectedYear})</span>
            </label>

            <InstrumentButton type="submit" variant="primary" disabled={!questionInput.trim()}>
              <Send size={12} aria-hidden="true" />
              <span>Query Archive</span>
            </InstrumentButton>
          </div>
        </form>
      </div>

      {/* Curated Starter Questions */}
      <section className="ge-section-block" aria-label="Curated research questions">
        <HairlineDivider label="Curated Research Inquiries" />
        <div className="ge-starter-list">
          {CURATED_STARTER_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              className={`ge-starter-btn ${submittedQuestion === q ? "is-active" : ""}`}
              onClick={() => runQuery(q)}
            >
              <Sparkles size={11} className="ge-accent-icon" aria-hidden="true" />
              <span>{q}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Historical Address Resolution Matches (if query resolves an address/intersection/rename) */}
      {addressLookup && addressLookup.matches.length > 0 && (
        <section className="ge-section-block" aria-label="Resolved historical addresses">
          <HairlineDivider label="Historical Address Resolution" />
          <p className="ge-help-copy">{addressLookup.disclosureNote}</p>
          <div className="ge-chip-row">
            {addressLookup.matches.slice(0, 5).map((match) => (
              <button
                key={match.place.id}
                type="button"
                className="ge-entity-chip"
                onClick={() =>
                  match.structure
                    ? selectStructure(match.structure.id)
                    : selectPlace(match.place.id)
                }
                title={match.disclosure}
              >
                <MapPin size={11} aria-hidden="true" />
                <span>{match.place.name}</span>
                <span className="ge-mono ge-entity-chip__meta">
                  {formatConfidenceDimensionLabel(match.certainty)}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Structured Source-Grounded Response */}
      {response && (
        <article className="ge-ask-answer" aria-live="polite" data-testid="ask-the-past-response">
          <header className="ge-ask-answer__header">
            <div className="ge-ask-answer__meta-row">
              <span className="ge-mono ge-badge ge-badge--evidence ge-badge--compact">
                {response.intent.replace(/_/g, " ")}
              </span>
              <span className="ge-mono ge-muted-tag">Target Year: {response.resolvedYear}</span>
            </div>
            <h4 className="ge-ask-answer__headline">{response.headline}</h4>
            <p className="ge-mono ge-ask-answer__obs">{response.observationDisclosure}</p>
          </header>

          {/* Answer paragraphs with clickable inline [sourceId] citations */}
          <div className="ge-ask-paragraphs">
            {response.paragraphs.map((para, i) => (
              <CitedParagraph
                key={i}
                text={para}
                sourceById={sourceById}
                activeSourceId={focusedSourceId}
                onSelectSource={(sid) =>
                  setFocusedSourceId((curr) => (curr === sid ? null : sid))
                }
              />
            ))}
          </div>

          {/* Focused inline citation detail card */}
          {focusedSource && (
            <div className="ge-focused-citation" role="region" aria-label="Selected source citation">
              <div className="ge-compact-list__row">
                <span className="ge-mono ge-source-bib__id">[{focusedSource.id}]</span>
                <button
                  type="button"
                  className="ge-btn ge-btn--ghost ge-btn--icon"
                  onClick={() => setFocusedSourceId(null)}
                  aria-label="Dismiss citation detail"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
              <div className="ge-source-bib__title">{focusedSource.title}</div>
              <div className="ge-source-bib__inst">
                {focusedSource.institution} · {focusedSource.dateLabel}
              </div>
              <p className="ge-source-bib__citation">{focusedSource.citation}</p>
              {focusedSource.url && (
                <a
                  href={focusedSource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ge-source-bib__link"
                >
                  <span>View Archival Record</span>
                  <ExternalLink size={11} aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          {/* Highlighted Entities on Map */}
          {response.highlightedEntityIds.length > 0 && (
            <section className="ge-section-block" aria-label="Matching entities highlighted on map">
              <div className="ge-compact-list__row">
                <span className="ge-label-kicker">
                  Matched Sites ({response.highlightedEntityIds.length})
                </span>
                {highlightedEntityIds.length > 0 && (
                  <button
                    type="button"
                    className="ge-link-btn ge-mono"
                    onClick={() => setHighlightedEntityIds([])}
                  >
                    Clear highlight
                  </button>
                )}
              </div>
              <div className="ge-chip-row">
                {response.highlightedEntityIds.slice(0, 14).map((eid) => {
                  const meta = entityMetaById.get(eid);
                  if (!meta) return null;
                  return (
                    <button
                      key={eid}
                      type="button"
                      className="ge-entity-chip"
                      onClick={() => handleEntityClick(eid)}
                    >
                      {meta.kind === "structure" ? (
                        <Building2 size={11} aria-hidden="true" />
                      ) : (
                        <MapPin size={11} aria-hidden="true" />
                      )}
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Matched Claims with Evidence Lens links */}
          {response.matchedClaims.length > 0 && (
            <section className="ge-section-block" aria-label="Supporting historical claims">
              <HairlineDivider label={`Supporting Claims (${response.matchedClaims.length})`} />
              <ul className="ge-compact-list">
                {response.matchedClaims.slice(0, 4).map((claim) => (
                  <li key={claim.id} className="ge-compact-list__item">
                    <p className="ge-body-copy">{claim.statement}</p>
                    <div className="ge-action-row" style={{ marginTop: 6 }}>
                      <InstrumentButton onClick={() => openEvidenceLens(claim.id)}>
                        <Eye size={11} aria-hidden="true" />
                        <span>Inspect Evidence</span>
                      </InstrumentButton>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Uncertainty & Coverage Gap Notes */}
          {(response.hasEvidenceGap || response.uncertaintyNotes.length > 0) && (
            <div className="ge-uncertainty-box" role="note">
              <div className="ge-uncertainty-box__head">
                <AlertTriangle size={12} aria-hidden="true" />
                <span>
                  {response.hasEvidenceGap
                    ? "Archival Coverage Gap & Uncertainty Disclosure"
                    : "Uncertainty & Methodology Notes"}
                </span>
              </div>
              <ul>
                {response.uncertaintyNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Referenced Sources List */}
          {response.referencedSources.length > 0 && (
            <section className="ge-section-block" aria-label="Cited archival sources">
              <HairlineDivider label={`Cited Sources (${response.referencedSources.length})`} />
              <ul className="ge-source-bib">
                {response.referencedSources.map((src) => (
                  <li
                    key={src.id}
                    className={`ge-source-bib__item ${
                      focusedSourceId === src.id ? "is-highlighted" : ""
                    }`}
                  >
                    <div className="ge-source-bib__top">
                      <span className="ge-mono ge-source-bib__id">[{src.id}]</span>
                      <span className="ge-mono ge-muted-tag">{src.dateLabel}</span>
                    </div>
                    <div className="ge-source-bib__title">{src.title}</div>
                    <div className="ge-source-bib__inst">{src.institution}</div>
                    {src.url && (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ge-source-bib__link"
                      >
                        <BookOpen size={11} aria-hidden="true" />
                        <span>Original Archival Record</span>
                        <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Suggested Follow-Ups */}
          {response.suggestedFollowUps.length > 0 && (
            <section className="ge-section-block" aria-label="Suggested follow-up inquiries">
              <HairlineDivider label="Follow-Up Inquiries" />
              <div className="ge-starter-list">
                {response.suggestedFollowUps.map((followUp) => (
                  <button
                    key={followUp}
                    type="button"
                    className="ge-starter-btn"
                    onClick={() => runQuery(followUp)}
                  >
                    <span>{followUp}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </article>
      )}
    </div>
  );
}
