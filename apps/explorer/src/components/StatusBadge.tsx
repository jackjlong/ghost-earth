import type { ReactElement } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Clock,
  Ghost,
  HelpCircle,
  Layers,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import type { ReviewStatus, StructureStatus } from "@ghost-earth/domain";
import type { StructureTemporalState } from "@ghost-earth/temporal-engine";
import type { UrbanChangeClassification } from "@ghost-earth/spatial-engine";

export interface StatusBadgeProps {
  status: StructureStatus;
  compact?: boolean;
  className?: string;
}

interface StatusMeta {
  label: string;
  symbol: string;
  tone: "vanished" | "surviving" | "altered" | "unresolved";
  description: string;
}

const STRUCTURE_STATUS_META: Record<StructureStatus, StatusMeta> = {
  vanished: {
    label: "Vanished",
    symbol: "✕",
    tone: "vanished",
    description: "Documented structure no longer standing on site.",
  },
  surviving: {
    label: "Surviving",
    symbol: "■",
    tone: "surviving",
    description: "Historical structure documented as still standing.",
  },
  altered: {
    label: "Altered",
    symbol: "◐",
    tone: "altered",
    description: "Surviving structure with documented major modifications.",
  },
  unresolved: {
    label: "Unresolved",
    symbol: "◌",
    tone: "unresolved",
    description: "Contemporary survival status not conclusively verified.",
  },
};

export function StatusBadge({ status, compact = false, className = "" }: StatusBadgeProps): ReactElement {
  const meta = STRUCTURE_STATUS_META[status];
  const iconSize = compact ? 11 : 12;

  return (
    <span
      className={`ge-badge ge-badge--${meta.tone} ${compact ? "ge-badge--compact" : ""} ${className}`.trim()}
      title={meta.description}
      aria-label={`Structure status: ${meta.label}`}
    >
      <span className="ge-badge__icon" aria-hidden="true">
        {status === "vanished" && <Ghost size={iconSize} strokeWidth={1.75} />}
        {status === "surviving" && <CheckCircle2 size={iconSize} strokeWidth={1.75} />}
        {status === "altered" && <SlidersHorizontal size={iconSize} strokeWidth={1.75} />}
        {status === "unresolved" && <CircleDashed size={iconSize} strokeWidth={1.75} />}
      </span>
      <span className="ge-badge__label">{meta.label}</span>
    </span>
  );
}

export interface ReviewStatusBadgeProps {
  status: ReviewStatus;
  compact?: boolean;
  className?: string;
}

const REVIEW_STATUS_LABELS: Record<ReviewStatus, { label: string; tone: string; desc: string }> = {
  corroborated: {
    label: "Corroborated",
    tone: "surviving",
    desc: "Verified across multiple independent archival sources.",
  },
  reviewed: {
    label: "Reviewed",
    tone: "evidence",
    desc: "Checked against primary archival documentation.",
  },
  pending: {
    label: "Pending Review",
    tone: "unresolved",
    desc: "Preliminary record awaiting cross-source review.",
  },
  conflicted: {
    label: "Conflicted",
    tone: "vanished",
    desc: "Sources disagree; see provenance and conflict notes.",
  },
  rejected: {
    label: "Rejected",
    tone: "vanished",
    desc: "Excluded from published historical synthesis.",
  },
};

export function ReviewStatusBadge({
  status,
  compact = false,
  className = "",
}: ReviewStatusBadgeProps): ReactElement {
  const meta = REVIEW_STATUS_LABELS[status];
  const iconSize = compact ? 11 : 12;

  return (
    <span
      className={`ge-badge ge-badge--${meta.tone} ${compact ? "ge-badge--compact" : ""} ${className}`.trim()}
      title={meta.desc}
      aria-label={`Review status: ${meta.label}`}
    >
      <span className="ge-badge__icon" aria-hidden="true">
        {status === "corroborated" && <ShieldCheck size={iconSize} strokeWidth={1.75} />}
        {status === "reviewed" && <CheckCircle2 size={iconSize} strokeWidth={1.75} />}
        {status === "pending" && <Clock size={iconSize} strokeWidth={1.75} />}
        {status === "conflicted" && <AlertTriangle size={iconSize} strokeWidth={1.75} />}
        {status === "rejected" && <MinusCircle size={iconSize} strokeWidth={1.75} />}
      </span>
      <span className="ge-badge__label">{meta.label}</span>
    </span>
  );
}

export interface TemporalStateBadgeProps {
  state: StructureTemporalState;
  year: number;
  className?: string;
}

const TEMPORAL_STATE_META: Record<StructureTemporalState, { label: string; tone: string }> = {
  documented_present: { label: "Documented Standing", tone: "surviving" },
  inferred_present: { label: "Inferred Standing", tone: "evidence" },
  before_construction: { label: "Before Construction", tone: "unresolved" },
  after_demolition: { label: "After Demolition", tone: "vanished" },
  uncertain: { label: "Temporal Uncertainty", tone: "altered" },
};

export function TemporalStateBadge({
  state,
  year,
  className = "",
}: TemporalStateBadgeProps): ReactElement {
  const meta = TEMPORAL_STATE_META[state];
  return (
    <span
      className={`ge-badge ge-badge--${meta.tone} ${className}`.trim()}
      aria-label={`Status in ${year}: ${meta.label}`}
    >
      <span className="ge-badge__icon" aria-hidden="true">
        {state === "documented_present" && <CheckCircle2 size={11} strokeWidth={1.75} />}
        {state === "inferred_present" && <Clock size={11} strokeWidth={1.75} />}
        {state === "before_construction" && <CircleDashed size={11} strokeWidth={1.75} />}
        {state === "after_demolition" && <Ghost size={11} strokeWidth={1.75} />}
        {state === "uncertain" && <HelpCircle size={11} strokeWidth={1.75} />}
      </span>
      <span className="ge-badge__label">
        {year}: {meta.label}
      </span>
    </span>
  );
}

export interface ChangeClassificationBadgeProps {
  classification: UrbanChangeClassification;
  compact?: boolean;
  className?: string;
}

const CHANGE_META: Record<UrbanChangeClassification, { label: string; tone: string }> = {
  constructed: { label: "Constructed", tone: "surviving" },
  demolished: { label: "Demolished", tone: "vanished" },
  persisting: { label: "Persisting", tone: "neutral" },
  expanded: { label: "Expanded", tone: "altered" },
  reduced: { label: "Reduced", tone: "altered" },
  use_changed: { label: "Use Changed", tone: "evidence" },
  unobserved: { label: "Unobserved (Gap)", tone: "unresolved" },
};

export function ChangeClassificationBadge({
  classification,
  compact = false,
  className = "",
}: ChangeClassificationBadgeProps): ReactElement {
  const meta = CHANGE_META[classification];
  const iconSize = compact ? 11 : 12;

  return (
    <span
      className={`ge-badge ge-badge--${meta.tone} ${compact ? "ge-badge--compact" : ""} ${className}`.trim()}
      aria-label={`Urban change classification: ${meta.label}`}
    >
      <span className="ge-badge__icon" aria-hidden="true">
        {classification === "constructed" && <PlusCircle size={iconSize} strokeWidth={1.75} />}
        {classification === "demolished" && <MinusCircle size={iconSize} strokeWidth={1.75} />}
        {classification === "persisting" && <Layers size={iconSize} strokeWidth={1.75} />}
        {(classification === "expanded" ||
          classification === "reduced" ||
          classification === "use_changed") && <RefreshCw size={iconSize} strokeWidth={1.75} />}
        {classification === "unobserved" && <CircleDashed size={iconSize} strokeWidth={1.75} />}
      </span>
      <span className="ge-badge__label">{meta.label}</span>
    </span>
  );
}
