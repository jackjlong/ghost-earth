import { useMemo, type ReactElement } from "react";
import { Box, Eye } from "lucide-react";
import { InstrumentButton } from "../../design-system/primitives";
import { useExplorerStore } from "../../state/explorerStore";
import { buildPlaceInspectorModel } from "./placeInspectorModel";
import "./placeInspector.css";

export function PlaceInspector(): ReactElement {
  const dataset = useExplorerStore((s) => s.dataset);
  const selectedStructureId = useExplorerStore((s) => s.selectedStructureId);
  const selectedYear = useExplorerStore((s) => s.selectedYear);
  const mode = useExplorerStore((s) => s.mode);
  const setMode = useExplorerStore((s) => s.setMode);
  const setSelectedYear = useExplorerStore((s) => s.setSelectedYear);

  const structure = useMemo(() => {
    if (!dataset || !selectedStructureId) return null;
    return dataset.structures.find((s) => s.id === selectedStructureId) ?? null;
  }, [dataset, selectedStructureId]);

  const model = useMemo(() => {
    if (!dataset || !structure) return null;
    return buildPlaceInspectorModel({
      dataset,
      structure,
      activeYear: selectedYear,
      mode,
    });
  }, [dataset, structure, selectedYear, mode]);

  if (!model) {
    return (
      <aside
        className="ge-place-inspector ge-instrument ge-corner-ticks"
        data-testid="place-inspector"
        aria-label="Place inspector"
      >
        <p className="ge-place-inspector__empty" data-testid="place-inspector-empty">
          Choose a place on the map to inspect it.
        </p>
      </aside>
    );
  }

  const honestyWord =
    model.honesty === "unknown" ? "unknown" : model.honesty;

  const onNextLook = (): void => {
    if (!model.nextLook) return;
    if (model.nextLook.kind === "reconstruction") {
      setMode("reconstruction");
      return;
    }
    if (model.nextLook.kind === "year" && model.nextLook.year !== undefined) {
      setSelectedYear(model.nextLook.year);
    }
  };

  const imageCount =
    (model.evidence.before ? 1 : 0) + (model.evidence.after ? 1 : 0);

  return (
    <aside
      className="ge-place-inspector ge-instrument ge-corner-ticks"
      data-testid="place-inspector"
      aria-label={`Inspector: ${model.name}`}
    >
      <header className="ge-place-inspector__header">
        <span className="ge-label-kicker">Place</span>
        <h2 className="ge-place-inspector__title" data-testid="place-inspector-name">
          {model.name}
        </h2>
        <div className="ge-place-inspector__meta-row">
          <span className="ge-mono" data-testid="place-inspector-year">
            Year {model.activeYear}
            {model.recordYearsLabel ? ` · Record ${model.recordYearsLabel}` : ""}
          </span>
        </div>
        <div className="ge-place-inspector__status-row">
          <div
            className="ge-place-inspector__status"
            data-testid="place-inspector-honesty"
          >
            <span className="ge-place-inspector__status-label">Honesty</span>
            <strong>{honestyWord}</strong>
          </div>
          <div className="ge-place-inspector__status">
            <span className="ge-place-inspector__status-label">Massing</span>
            <strong>schematic</strong>
          </div>
        </div>
      </header>

      <p className="ge-place-inspector__note" data-testid="place-inspector-note">
        {model.note}
      </p>

      <section className="ge-place-inspector__evidence" aria-label="Evidence">
        <div className="ge-place-inspector__section-head">
          <span className="ge-label-kicker">Evidence</span>
          <span className="ge-mono ge-place-inspector__count">
            {imageCount} image{imageCount === 1 ? "" : "s"}
          </span>
        </div>

        {imageCount === 0 ? (
          <p className="ge-place-inspector__pair-note">{model.evidence.pairNote}</p>
        ) : (
          <div
            className={`ge-place-inspector__pair ${model.evidence.after ? "has-pair" : "has-single"}`}
          >
            {model.evidence.before ? (
              <figure className="ge-place-inspector__shot">
                <img
                  src={model.evidence.before.imageUrl}
                  alt={model.evidence.before.label}
                  loading="lazy"
                />
                <figcaption className="ge-mono">
                  Before
                  {model.evidence.before.year !== null
                    ? ` · ${model.evidence.before.year}`
                    : ""}
                </figcaption>
              </figure>
            ) : null}
            {model.evidence.after ? (
              <figure className="ge-place-inspector__shot">
                <img
                  src={model.evidence.after.imageUrl}
                  alt={model.evidence.after.label}
                  loading="lazy"
                />
                <figcaption className="ge-mono">
                  After
                  {model.evidence.after.year !== null
                    ? ` · ${model.evidence.after.year}`
                    : ""}
                </figcaption>
              </figure>
            ) : null}
          </div>
        )}

        {model.evidence.pairNote && imageCount > 0 ? (
          <p
            className="ge-place-inspector__pair-note"
            data-testid="place-inspector-pair-note"
          >
            {model.evidence.pairNote}
          </p>
        ) : null}
      </section>

      {model.nextLook ? (
        <div className="ge-place-inspector__next">
          <span className="ge-label-kicker">Next look</span>
          <InstrumentButton
            variant="primary"
            onClick={onNextLook}
            data-testid="place-inspector-next"
          >
            {model.nextLook.kind === "reconstruction" ? (
              <Box size={12} aria-hidden="true" />
            ) : (
              <Eye size={12} aria-hidden="true" />
            )}
            <span>{model.nextLook.label}</span>
          </InstrumentButton>
        </div>
      ) : null}
    </aside>
  );
}
