import type {
  GhostEarthDataset,
  GraphEdgeType,
  StructureStatus,
} from "@ghost-earth/domain";

export type LineageNodeEntityType =
  | "place"
  | "structure"
  | "organization"
  | "occupancy"
  | "event"
  | "infrastructure"
  | "source"
  | "photograph"
  | "map_sheet"
  | "epoch"
  | "city"
  | "unknown";

export interface LineageGraphNode {
  id: string;
  label: string;
  entityType: LineageNodeEntityType;
  status?: StructureStatus;
  dateLabel?: string;
  hopDistance: number;
  isCenter: boolean;
}

export interface LineageGraphEdge {
  id: string;
  type: GraphEdgeType;
  fromId: string;
  toId: string;
  label?: string;
  sourceIds: string[];
  isExplicit: boolean;
}

export interface LineageGraph {
  centerEntityId: string;
  depth: number;
  nodes: LineageGraphNode[];
  edges: LineageGraphEdge[];
}

export interface LineageGraphOptions {
  /** Also synthesize edges from foreign-key relations (structure.placeId, occupancies, photos) when not already present in dataset.edges (default true). */
  includeImplicitLinks?: boolean;
}

interface NodeDescriptor {
  label: string;
  entityType: LineageNodeEntityType;
  status?: StructureStatus;
  dateLabel?: string;
}

function buildNodeCatalog(dataset: GhostEarthDataset): Map<string, NodeDescriptor> {
  const map = new Map<string, NodeDescriptor>();
  map.set(dataset.city.id, { label: dataset.city.name, entityType: "city" });

  for (const p of dataset.places) {
    map.set(p.id, {
      label: p.name,
      entityType: "place",
      dateLabel: p.temporalBounds.displayLabel,
    });
  }
  for (const s of dataset.structures) {
    map.set(s.id, {
      label: s.name,
      entityType: "structure",
      status: s.status,
      dateLabel: s.temporalBounds.displayLabel,
    });
  }
  for (const o of dataset.organizations) {
    map.set(o.id, {
      label: o.name,
      entityType: "organization",
      dateLabel: o.temporalBounds.displayLabel,
    });
  }
  for (const occ of dataset.occupancies) {
    map.set(occ.id, {
      label: occ.addressAsRecorded ?? `Occupancy (${occ.role})`,
      entityType: "occupancy",
      dateLabel: occ.temporalBounds.displayLabel,
    });
  }
  for (const e of dataset.events) {
    map.set(e.id, {
      label: e.title,
      entityType: "event",
      dateLabel: e.dateLabel,
    });
  }
  for (const inf of dataset.infrastructure) {
    map.set(inf.id, {
      label: inf.name,
      entityType: "infrastructure",
      status: inf.status,
      dateLabel: inf.temporalBounds.displayLabel,
    });
  }
  for (const src of dataset.sources) {
    map.set(src.id, {
      label: src.shortTitle ?? src.title,
      entityType: "source",
      dateLabel: src.dateLabel,
    });
  }
  for (const photo of dataset.photographs) {
    map.set(photo.id, {
      label: photo.title,
      entityType: "photograph",
      dateLabel: photo.dateLabel,
    });
  }
  for (const sheet of dataset.mapSheets) {
    map.set(sheet.id, {
      label: sheet.title,
      entityType: "map_sheet",
      dateLabel: String(sheet.year),
    });
  }
  for (const ep of dataset.epochs) {
    map.set(ep.id, {
      label: ep.label,
      entityType: "epoch",
      dateLabel: ep.dateLabel,
    });
  }

  return map;
}

function edgeKey(type: GraphEdgeType, fromId: string, toId: string): string {
  return `${type}|${fromId}|${toId}`;
}

/**
 * Builds a multi-hop Spatial Lineage Graph centered on centerEntityId up to the requested hop depth.
 * Combines explicit GraphEdge records with optional structural foreign-key links without duplicating edges.
 */
export function buildLineageGraph(
  dataset: GhostEarthDataset,
  centerEntityId: string,
  depth = 2,
  options: LineageGraphOptions = {},
): LineageGraph {
  const maxDepth = Math.max(1, Math.min(4, Math.floor(depth)));
  const includeImplicitLinks = options.includeImplicitLinks ?? true;
  const catalog = buildNodeCatalog(dataset);

  if (!catalog.has(centerEntityId)) {
    return {
      centerEntityId,
      depth: maxDepth,
      nodes: [],
      edges: [],
    };
  }

  // Gather candidate edges (explicit first, then implicit without duplicating)
  const allEdges: LineageGraphEdge[] = [];
  const seenKeys = new Set<string>();

  for (const e of dataset.edges) {
    const key = edgeKey(e.type, e.fromId, e.toId);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    allEdges.push({
      id: e.id,
      type: e.type,
      fromId: e.fromId,
      toId: e.toId,
      label: e.label,
      sourceIds: [...e.sourceIds],
      isExplicit: true,
    });
  }

  if (includeImplicitLinks) {
    const addImplicit = (
      id: string,
      type: GraphEdgeType,
      fromId: string,
      toId: string,
      sourceIds: readonly string[],
      label?: string,
    ): void => {
      const key = edgeKey(type, fromId, toId);
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      allEdges.push({
        id,
        type,
        fromId,
        toId,
        label,
        sourceIds: [...sourceIds],
        isExplicit: false,
      });
    };

    for (const s of dataset.structures) {
      if (s.reviewStatus === "rejected") continue;
      addImplicit(`imp-loc-${s.id}`, "LOCATED_AT", s.id, s.placeId, s.sourceIds);
    }
    for (const occ of dataset.occupancies) {
      if (occ.reviewStatus === "rejected") continue;
      const hostId = occ.structureId ?? occ.placeId;
      addImplicit(
        `imp-occ-${occ.id}`,
        "OCCUPIED_BY",
        hostId,
        occ.organizationId,
        occ.sourceIds,
        occ.role,
      );
    }
    for (const photo of dataset.photographs) {
      if (photo.reviewStatus === "rejected") continue;
      for (const relId of photo.relatedEntityIds) {
        addImplicit(
          `imp-photo-${photo.id}-${relId}`,
          "DOCUMENTED_IN",
          relId,
          photo.id,
          [photo.sourceId],
          "Archival photograph",
        );
      }
    }
  }

  // Build adjacency list (undirected traversal for lineage neighborhood discovery)
  const adj = new Map<string, LineageGraphEdge[]>();
  for (const edge of allEdges) {
    const fromList = adj.get(edge.fromId) ?? [];
    fromList.push(edge);
    adj.set(edge.fromId, fromList);

    const toList = adj.get(edge.toId) ?? [];
    toList.push(edge);
    adj.set(edge.toId, toList);
  }

  // BFS from centerEntityId
  const distByNode = new Map<string, number>([[centerEntityId, 0]]);
  const queue: string[] = [centerEntityId];
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++]!;
    const currDist = distByNode.get(curr)!;
    if (currDist >= maxDepth) continue;

    for (const edge of adj.get(curr) ?? []) {
      const neighbor = edge.fromId === curr ? edge.toId : edge.fromId;
      if (!distByNode.has(neighbor)) {
        distByNode.set(neighbor, currDist + 1);
        queue.push(neighbor);
      }
    }
  }

  const includedNodeIds = new Set(distByNode.keys());
  const nodes: LineageGraphNode[] = Array.from(distByNode.entries())
    .map(([id, hopDistance]) => {
      const desc = catalog.get(id) ?? { label: id, entityType: "unknown" as const };
      return {
        id,
        label: desc.label,
        entityType: desc.entityType,
        status: desc.status,
        dateLabel: desc.dateLabel,
        hopDistance,
        isCenter: id === centerEntityId,
      };
    })
    .sort((a, b) => (a.hopDistance !== b.hopDistance ? a.hopDistance - b.hopDistance : a.label.localeCompare(b.label)));

  const edges = allEdges.filter(
    (e) => includedNodeIds.has(e.fromId) && includedNodeIds.has(e.toId),
  );

  return {
    centerEntityId,
    depth: maxDepth,
    nodes,
    edges,
  };
}
