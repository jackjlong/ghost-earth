import type { ReactElement } from "react";
import { BookOpen, ExternalLink, FileText, Map as MapIcon, Camera, Landmark } from "lucide-react";
import type { SourceRecord, SourceType } from "@ghost-earth/domain";

export interface SourceCitationChipProps {
  source?: SourceRecord;
  sourceId: string;
  compact?: boolean;
  onSelect?: (sourceId: string) => void;
  className?: string;
}

function renderSourceIcon(sourceType: SourceType | undefined): ReactElement {
  const size = 11;
  switch (sourceType) {
    case "sanborn_map":
    case "official_survey":
    case "contemporary_vector":
      return <MapIcon size={size} strokeWidth={1.75} />;
    case "aerial_photograph":
    case "archival_photograph":
      return <Camera size={size} strokeWidth={1.75} />;
    case "city_directory":
    case "secondary_monograph":
      return <BookOpen size={size} strokeWidth={1.75} />;
    case "municipal_record":
      return <Landmark size={size} strokeWidth={1.75} />;
    default:
      return <FileText size={size} strokeWidth={1.75} />;
  }
}

export function SourceCitationChip({
  source,
  sourceId,
  compact = false,
  onSelect,
  className = "",
}: SourceCitationChipProps): ReactElement {
  const label = source?.shortTitle ?? source?.title ?? sourceId;
  const metaTitle = source
    ? `${source.title} — ${source.institution} (${source.dateLabel}). ${source.citation}`
    : `Source record: ${sourceId}`;

  if (onSelect) {
    return (
      <button
        type="button"
        className={`ge-source-chip ${compact ? "ge-source-chip--compact" : ""} ${className}`.trim()}
        onClick={() => onSelect(sourceId)}
        title={metaTitle}
      >
        <span className="ge-source-chip__icon" aria-hidden="true">
          {renderSourceIcon(source?.sourceType)}
        </span>
        <span className="ge-source-chip__label">{label}</span>
        {source?.dateLabel && !compact && (
          <span className="ge-source-chip__year">{source.dateLabel}</span>
        )}
      </button>
    );
  }

  if (source?.url) {
    return (
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`ge-source-chip ge-source-chip--link ${compact ? "ge-source-chip--compact" : ""} ${className}`.trim()}
        title={metaTitle}
      >
        <span className="ge-source-chip__icon" aria-hidden="true">
          {renderSourceIcon(source.sourceType)}
        </span>
        <span className="ge-source-chip__label">{label}</span>
        {source.dateLabel && !compact && (
          <span className="ge-source-chip__year">{source.dateLabel}</span>
        )}
        <ExternalLink size={10} strokeWidth={1.75} className="ge-source-chip__ext" aria-hidden="true" />
      </a>
    );
  }

  return (
    <span
      className={`ge-source-chip ${compact ? "ge-source-chip--compact" : ""} ${className}`.trim()}
      title={metaTitle}
    >
      <span className="ge-source-chip__icon" aria-hidden="true">
        {renderSourceIcon(source?.sourceType)}
      </span>
      <span className="ge-source-chip__label">{label}</span>
      {source?.dateLabel && !compact && (
        <span className="ge-source-chip__year">{source.dateLabel}</span>
      )}
    </span>
  );
}
