import { useMemo, useState, type ReactElement } from "react";
import {
  Building2,
  Compass,
  GitFork,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { Place, Structure, StructureStatus } from "@ghost-earth/domain";
import { formatConfidenceDimensionLabel } from "@ghost-earth/domain";
import { resolveHistoricalAddress } from "@ghost-earth/spatial-engine";
import { useExplorerStore } from "../../state/explorerStore";
import { StatusBadge } from "../../components/StatusBadge";
import { HairlineDivider } from "../../design-system/primitives";

type StatusFilter = "all" | "vanished" | "surviving" | "altered";
type SortMode = "chronological" | "name" | "status";

interface DirectoryEntry {
  id: string;
  kind: "structure" | "place";
  place: Place;
  structure: Structure | null;
  name: string;
  addressLabel: string;
  status: StructureStatus;
  earliestYear: number | null;
  dateLabel: string;
  useLabel: string;
  sourceCount: number;
  isCoreResearched: boolean;
  searchBlob: string;
}

function getStartYear(s: Structure | null, p: Place): number | null {
  const tb = s ? s.temporalBounds : p.temporalBounds;
  return tb.earliestKnown ?? tb.earliestPossibleConstruction ?? null;
}

function getDateLabel(s: Structure | null, p: Place): string {
  const tb = s ? s.temporalBounds : p.temporalBounds;
  if (tb.displayLabel) return tb.displayLabel;
  const start = tb.earliestKnown ?? tb.earliestPossibleConstruction;
  const end = tb.latestPossibleDemolition ?? tb.latestKnown;
  if (start !== null && end !== null) return `${start}–${end}`;
  if (start !== null) return `${start}–present`;
  return "Undated";
}

export function PlaceBrowserPanel(): ReactElement {
  const dataset = useExplorerStore((s) => s.dataset);
  const selectedPlaceId = useExplorerStore((s) => s.selectedPlaceId);
  const selectedStructureId = useExplorerStore((s) => s.selectedStructureId);
  const selectPlace = useExplorerStore((s) => s.selectPlace);
  const selectStructure = useExplorerStore((s) => s.selectStructure);
  const openRightPanel = useExplorerStore((s) => s.openRightPanel);
  const flyTo = useExplorerStore((s) => s.flyTo);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("chronological");
  const [researchedOnly, setResearchedOnly] = useState(true);

  const addressResolution = useMemo(() => {
    if (!dataset || query.trim().length < 2) return null;
    return resolveHistoricalAddress(dataset, query);
  }, [dataset, query]);

  const allEntries = useMemo<DirectoryEntry[]>(() => {
    if (!dataset) return [];
    const placeById = new Map(dataset.places.map((p) => [p.id, p]));
    const placesWithStructures = new Set<string>();
    const entries: DirectoryEntry[] = [];

    for (const s of dataset.structures) {
      if (s.reviewStatus === "rejected") continue;
      const place = placeById.get(s.placeId);
      if (!place || place.reviewStatus === "rejected") continue;
      placesWithStructures.add(place.id);

      // Distinguish researched archival landmarks from bulk OSM contemporary baseline context footprints
      const isBaselineContext =
        s.id.startsWith("osm-") ||
        s.id.startsWith("ctx-") ||
        (s.confidence.sourceReliability === "contemporary_survey" &&
          s.sourceIds.length <= 1 &&
          s.footprintObservations.length <= 1 &&
          place.historicalAddresses.length === 0);

      const addr =
        place.modernAddress ??
        place.historicalAddresses[0]?.address ??
        place.corridor ??
        "Downtown Dallas";

      const searchBlob = [
        s.name,
        ...(s.alternateNames ?? []),
        place.name,
        ...place.alternateNames,
        place.modernAddress ?? "",
        place.corridor ?? "",
        ...place.historicalAddresses.map((h) => `${h.address} ${h.blockNumber ?? ""}`),
        s.primaryUseCategory,
        ...s.historicalUses,
        s.summary,
      ]
        .join(" ")
        .toLowerCase();

      entries.push({
        id: s.id,
        kind: "structure",
        place,
        structure: s,
        name: s.name,
        addressLabel: addr,
        status: s.status,
        earliestYear: getStartYear(s, place),
        dateLabel: getDateLabel(s, place),
        useLabel: s.historicalUses[0] ?? s.primaryUseCategory.replace(/_/g, " "),
        sourceCount: new Set([...s.sourceIds, ...place.sourceIds]).size,
        isCoreResearched: !isBaselineContext,
        searchBlob,
      });
    }

    for (const p of dataset.places) {
      if (p.reviewStatus === "rejected" || placesWithStructures.has(p.id)) continue;
      const addr =
        p.modernAddress ?? p.historicalAddresses[0]?.address ?? p.corridor ?? "Downtown Dallas";
      entries.push({
        id: p.id,
        kind: "place",
        place: p,
        structure: null,
        name: p.name,
        addressLabel: addr,
        status: "unresolved",
        earliestYear: getStartYear(null, p),
        dateLabel: getDateLabel(null, p),
        useLabel: p.placeType.replace(/_/g, " "),
        sourceCount: p.sourceIds.length,
        isCoreResearched: true,
        searchBlob: [
          p.name,
          ...p.alternateNames,
          p.modernAddress ?? "",
          p.corridor ?? "",
          ...p.historicalAddresses.map((h) => `${h.address} ${h.blockNumber ?? ""}`),
          p.summary,
        ]
          .join(" ")
          .toLowerCase(),
      });
    }

    return entries;
  }, [dataset]);

  const counts = useMemo(() => {
    const scope = researchedOnly ? allEntries.filter((e) => e.isCoreResearched) : allEntries;
    return {
      all: scope.length,
      vanished: scope.filter((e) => e.status === "vanished").length,
      surviving: scope.filter((e) => e.status === "surviving").length,
      altered: scope.filter((e) => e.status === "altered").length,
      totalIncludingBaseline: allEntries.length,
      researchedCount: allEntries.filter((e) => e.isCoreResearched).length,
    };
  }, [allEntries, researchedOnly]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = allEntries.filter((entry) => {
      if (researchedOnly && !entry.isCoreResearched && q.length === 0) return false;
      if (statusFilter !== "all" && entry.status !== statusFilter) return false;
      if (q.length > 0 && !entry.searchBlob.includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === "name") return a.name.localeCompare(b.name);
      if (sortMode === "status") {
        const rank: Record<StructureStatus, number> = {
          vanished: 0,
          altered: 1,
          surviving: 2,
          unresolved: 3,
        };
        if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
        return a.name.localeCompare(b.name);
      }
      const ay = a.earliestYear ?? 9999;
      const by = b.earliestYear ?? 9999;
      if (ay !== by) return ay - by;
      return a.name.localeCompare(b.name);
    });
  }, [allEntries, researchedOnly, statusFilter, query, sortMode]);

  if (!dataset) {
    return (
      <div className="ge-empty-note" role="status">
        Loading Dallas historical directory…
      </div>
    );
  }

  const filterTabs: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: counts.all },
    { id: "vanished", label: "Vanished", count: counts.vanished },
    { id: "surviving", label: "Surviving", count: counts.surviving },
    { id: "altered", label: "Altered", count: counts.altered },
  ];

  const handleOpenEntry = (entry: DirectoryEntry): void => {
    if (entry.structure) {
      selectStructure(entry.structure.id);
    } else {
      selectPlace(entry.place.id);
    }
  };

  const handleFlyOnly = (entry: DirectoryEntry): void => {
    const pt = entry.structure ? entry.structure.centroid : entry.place.centroid;
    if (entry.structure) {
      selectStructure(entry.structure.id, { openDossier: false, fly: true });
    } else {
      selectPlace(entry.place.id, { openDossier: false, fly: true });
    }
    flyTo({ lon: pt[0], lat: pt[1], zoom: 17.3 });
  };

  const handleOpenLineage = (entry: DirectoryEntry): void => {
    if (entry.structure) {
      selectStructure(entry.structure.id, { openDossier: false, fly: true });
    } else {
      selectPlace(entry.place.id, { openDossier: false, fly: true });
    }
    openRightPanel("lineage");
  };

  return (
    <div className="ge-panel-stack" data-testid="place-browser-panel">
      {/* Search & Historical Address Resolver */}
      <div className="ge-archival-card ge-archival-card--brass">
        <span className="ge-label-kicker">Accessible Directory &amp; Address Resolver</span>
        <h3 className="ge-panel-subtitle">Browse Dallas Places &amp; Structures</h3>

        <div className="ge-search-input-wrap">
          <Search size={14} className="ge-search-input-wrap__icon" aria-hidden="true" />
          <input
            type="search"
            className="ge-text-input ge-text-input--with-icon"
            placeholder="Search building, address, Commerce & Akard, Block 76…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search historical places, structures, and Dallas addresses"
          />
          {query && (
            <button
              type="button"
              className="ge-clear-btn"
              onClick={() => setQuery("")}
              aria-label="Clear search query"
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Status filter bar */}
        <div className="ge-filter-tabs" role="group" aria-label="Filter structures by status">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={statusFilter === tab.id}
              className={`ge-filter-tab ${statusFilter === tab.id ? "is-active" : ""}`}
              onClick={() => setStatusFilter(tab.id)}
            >
              <span>{tab.label}</span>
              <span className="ge-mono ge-filter-tab__count">{tab.count}</span>
            </button>
          ))}
        </div>

        {/* Scope & Sort Row */}
        <div className="ge-browser-controls-row">
          <label className="ge-checkbox-inline">
            <input
              type="checkbox"
              checked={researchedOnly}
              onChange={(e) => setResearchedOnly(e.target.checked)}
            />
            <span>
              Researched landmarks only ({counts.researchedCount}/{counts.totalIncludingBaseline})
            </span>
          </label>

          <label className="ge-sort-inline">
            <SlidersHorizontal size={11} aria-hidden="true" />
            <span className="sr-only">Sort places</span>
            <select
              className="ge-select ge-select--compact"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort directory entries"
            >
              <option value="chronological">Chronological</option>
              <option value="name">Alphabetical</option>
              <option value="status">By Status</option>
            </select>
          </label>
        </div>
      </div>

      {/* Live Historical Address Resolution matches */}
      {addressResolution && addressResolution.matches.length > 0 && (
        <section className="ge-section-block" aria-label="Historical address resolution matches">
          <HairlineDivider label="Historical Address Resolver" />
          <p className="ge-help-copy">{addressResolution.disclosureNote}</p>
          {addressResolution.appliedRenames.length > 0 && (
            <div className="ge-disclosure-inline">
              <span>
                Applied street rename:{" "}
                {addressResolution.appliedRenames
                  .map((r) => `${r.historicalName} → ${r.modernName}`)
                  .join("; ")}
              </span>
            </div>
          )}
          <ul className="ge-compact-list">
            {addressResolution.matches.slice(0, 4).map((match) => (
              <li key={match.place.id} className="ge-compact-list__item ge-address-match">
                <button
                  type="button"
                  className="ge-inline-row-btn"
                  onClick={() =>
                    match.structure
                      ? selectStructure(match.structure.id)
                      : selectPlace(match.place.id)
                  }
                >
                  <span className="ge-inline-icon-text">
                    <MapPin size={12} className="ge-accent-icon" aria-hidden="true" />
                    <strong>{match.place.name}</strong>
                  </span>
                  <span className="ge-mono ge-badge ge-badge--evidence ge-badge--compact">
                    {formatConfidenceDimensionLabel(match.certainty)}
                  </span>
                </button>
                <div className="ge-mono ge-address-match__addr">{match.matchedAddress}</div>
                <p className="ge-compact-list__sub">{match.disclosure}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Directory List */}
      <section className="ge-section-block" aria-label="Filtered historical places list">
        <div className="ge-directory-count-bar">
          <span className="ge-mono">
            Showing {filteredEntries.length} documented record
            {filteredEntries.length === 1 ? "" : "s"}
          </span>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="ge-empty-note" role="status">
            No catalogued Dallas places or structures match &ldquo;{query}&rdquo; under the current
            status filter.
          </div>
        ) : (
          <ul className="ge-directory-list">
            {filteredEntries.map((entry) => {
              const isSelected =
                (entry.structure && entry.structure.id === selectedStructureId) ||
                (!entry.structure && entry.place.id === selectedPlaceId);

              return (
                <li
                  key={entry.id}
                  className={`ge-directory-card ${isSelected ? "is-selected" : ""}`}
                >
                  <button
                    type="button"
                    className="ge-directory-card__main"
                    onClick={() => handleOpenEntry(entry)}
                    aria-current={isSelected ? "true" : undefined}
                  >
                    <div className="ge-directory-card__top">
                      <span className="ge-directory-card__title">
                        <Building2 size={13} aria-hidden="true" />
                        <span>{entry.name}</span>
                      </span>
                      <StatusBadge status={entry.status} compact />
                    </div>
                    <div className="ge-directory-card__meta ge-mono">
                      <span>{entry.dateLabel}</span>
                      <span>·</span>
                      <span>{entry.addressLabel}</span>
                    </div>
                    <div className="ge-directory-card__sub">
                      <span>{entry.useLabel}</span>
                      <span className="ge-mono ge-muted-tag">
                        {entry.sourceCount} source{entry.sourceCount === 1 ? "" : "s"}
                      </span>
                    </div>
                  </button>

                  <div className="ge-directory-card__actions">
                    <button
                      type="button"
                      className="ge-mini-action"
                      onClick={() => handleOpenEntry(entry)}
                    >
                      Dossier
                    </button>
                    <button
                      type="button"
                      className="ge-mini-action"
                      onClick={() => handleFlyOnly(entry)}
                      title={`Center map on ${entry.name}`}
                    >
                      <Compass size={11} aria-hidden="true" />
                      <span>Locate</span>
                    </button>
                    <button
                      type="button"
                      className="ge-mini-action"
                      onClick={() => handleOpenLineage(entry)}
                      title={`Open spatial lineage graph for ${entry.name}`}
                    >
                      <GitFork size={11} aria-hidden="true" />
                      <span>Lineage</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
