import { useMemo, useState, type KeyboardEvent, type ReactElement } from "react";
import {
  Building2,
  Camera,
  Compass,
  ExternalLink,
  FileSearch,
  GitFork,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { SourceRecord } from "@ghost-earth/domain";
import {
  buildLineageGraph,
  type LineageGraphNode,
  type LineageNodeEntityType,
} from "@ghost-earth/evidence-engine";
import { useExplorerStore } from "../../state/explorerStore";
import { StatusBadge } from "../../components/StatusBadge";
import { HairlineDivider, InstrumentButton } from "../../design-system/primitives";

interface PositionedNode {
  node: LineageGraphNode;
  x: number;
  y: number;
}

const NODE_STYLE: Record<
  LineageNodeEntityType,
  { fill: string; stroke: string; shortTag: string }
> = {
  place: { fill: "rgba(200, 164, 110, 0.22)", stroke: "#C8A46E", shortTag: "PLACE" },
  structure: { fill: "rgba(193, 108, 82, 0.24)", stroke: "#C16C52", shortTag: "BLDG" },
  organization: { fill: "rgba(125, 156, 145, 0.22)", stroke: "#7D9C91", shortTag: "ORG" },
  event: { fill: "rgba(228, 217, 191, 0.16)", stroke: "#E4D9BF", shortTag: "EVENT" },
  source: { fill: "rgba(95, 116, 127, 0.24)", stroke: "#5F747F", shortTag: "SRC" },
  photograph: { fill: "rgba(200, 164, 110, 0.16)", stroke: "#B89A68", shortTag: "PHOTO" },
  infrastructure: { fill: "rgba(95, 116, 127, 0.28)", stroke: "#88A0AC", shortTag: "INFRA" },
  occupancy: { fill: "rgba(125, 156, 145, 0.15)", stroke: "#7D9C91", shortTag: "OCC" },
  map_sheet: { fill: "rgba(95, 116, 127, 0.2)", stroke: "#9CA49A", shortTag: "SHEET" },
  epoch: { fill: "rgba(95, 116, 127, 0.2)", stroke: "#9CA49A", shortTag: "EPOCH" },
  city: { fill: "rgba(228, 217, 191, 0.14)", stroke: "#E4D9BF", shortTag: "CITY" },
  unknown: { fill: "rgba(76, 88, 90, 0.22)", stroke: "#7D867C", shortTag: "NODE" },
};

function getNodeColors(node: LineageGraphNode): { fill: string; stroke: string; shortTag: string } {
  if (node.entityType === "structure") {
    if (node.status === "surviving") {
      return { fill: "rgba(125, 156, 145, 0.24)", stroke: "#7D9C91", shortTag: "SURV" };
    }
    if (node.status === "altered") {
      return { fill: "rgba(200, 164, 110, 0.24)", stroke: "#C8A46E", shortTag: "ALT" };
    }
    if (node.status === "vanished") {
      return { fill: "rgba(193, 108, 82, 0.26)", stroke: "#C16C52", shortTag: "VAN" };
    }
  }
  return NODE_STYLE[node.entityType];
}

function truncateLabel(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

export function SpatialLineageGraph(): ReactElement {
  const dataset = useExplorerStore((s) => s.dataset);
  const selectedPlaceId = useExplorerStore((s) => s.selectedPlaceId);
  const selectedStructureId = useExplorerStore((s) => s.selectedStructureId);
  const selectPlace = useExplorerStore((s) => s.selectPlace);
  const selectStructure = useExplorerStore((s) => s.selectStructure);
  const selectPhoto = useExplorerStore((s) => s.selectPhoto);
  const flyTo = useExplorerStore((s) => s.flyTo);

  const [overrideCenterId, setOverrideCenterId] = useState<string | null>(null);
  const [depth, setDepth] = useState<1 | 2>(2);
  const [zoom, setZoom] = useState(1);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);

  const defaultCenterId = useMemo(() => {
    if (!dataset) return null;
    return (
      selectedStructureId ??
      selectedPlaceId ??
      dataset.places.find((p) => p.reviewStatus !== "rejected")?.id ??
      null
    );
  }, [dataset, selectedStructureId, selectedPlaceId]);

  const activeCenterId = overrideCenterId ?? defaultCenterId;

  const graph = useMemo(() => {
    if (!dataset || !activeCenterId) return null;
    return buildLineageGraph(dataset, activeCenterId, depth, { includeImplicitLinks: true });
  }, [dataset, activeCenterId, depth]);

  const sourceById = useMemo(() => {
    if (!dataset) return new Map<string, SourceRecord>();
    return new Map(dataset.sources.map((s) => [s.id, s]));
  }, [dataset]);

  // Deterministic concentric radial layout (center -> hop 1 -> hop 2)
  const layout = useMemo(() => {
    const W = 680;
    const H = 480;
    const cx = W / 2;
    const cy = H / 2;
    const positions = new Map<string, PositionedNode>();
    if (!graph) return { width: W, height: H, positions, visibleNodes: [] as PositionedNode[], visibleEdges: [] as typeof graph extends null ? never : NonNullable<typeof graph>["edges"] };

    // Cap outer nodes at 24 for legibility while keeping all hop 0 & hop 1 nodes
    const centerNode = graph.nodes.find((n) => n.isCenter);
    const hop1 = graph.nodes.filter((n) => n.hopDistance === 1).slice(0, 12);
    const hop2 = graph.nodes.filter((n) => n.hopDistance >= 2).slice(0, 14);

    if (centerNode) {
      positions.set(centerNode.id, { node: centerNode, x: cx, y: cy });
    }

    const r1X = 162;
    const r1Y = 128;
    hop1.forEach((node, idx) => {
      const angle = (idx / Math.max(1, hop1.length)) * Math.PI * 2 - Math.PI / 2;
      positions.set(node.id, {
        node,
        x: cx + Math.cos(angle) * r1X,
        y: cy + Math.sin(angle) * r1Y,
      });
    });

    const r2X = 278;
    const r2Y = 205;
    hop2.forEach((node, idx) => {
      const angle =
        (idx / Math.max(1, hop2.length)) * Math.PI * 2 - Math.PI / 2 + Math.PI / Math.max(2, hop2.length);
      positions.set(node.id, {
        node,
        x: cx + Math.cos(angle) * r2X,
        y: cy + Math.sin(angle) * r2Y,
      });
    });

    const visibleNodes = Array.from(positions.values());
    const visibleEdges = graph.edges.filter(
      (e) => positions.has(e.fromId) && positions.has(e.toId),
    );

    return { width: W, height: H, positions, visibleNodes, visibleEdges };
  }, [graph]);

  if (!dataset || !graph || !activeCenterId) {
    return (
      <div className="ge-empty-note" role="status">
        Loading spatial lineage graph…
      </div>
    );
  }

  const selectablePlaces = dataset.places
    .filter((p) => p.reviewStatus !== "rejected")
    .slice(0, 45);

  const inspectedNode =
    graph.nodes.find((n) => n.id === (inspectedNodeId ?? activeCenterId)) ?? graph.nodes[0] ?? null;

  const connectedToHover = new Set<string>();
  if (hoveredNodeId) {
    connectedToHover.add(hoveredNodeId);
    for (const edge of layout.visibleEdges) {
      if (edge.fromId === hoveredNodeId) connectedToHover.add(edge.toId);
      if (edge.toId === hoveredNodeId) connectedToHover.add(edge.fromId);
    }
  }

  const handleNodeActivate = (node: LineageGraphNode): void => {
    setInspectedNodeId(node.id);
    if (node.entityType === "structure") {
      setOverrideCenterId(null);
      selectStructure(node.id, { openDossier: false, fly: true });
    } else if (node.entityType === "place") {
      setOverrideCenterId(null);
      selectPlace(node.id, { openDossier: false, fly: true });
    } else if (node.entityType === "photograph") {
      selectPhoto(node.id);
    }
  };

  const handleNodeKeyDown = (e: KeyboardEvent<SVGGElement>, node: LineageGraphNode): void => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleNodeActivate(node);
    }
  };

  const handleOpenDossier = (node: LineageGraphNode): void => {
    if (node.entityType === "structure") {
      selectStructure(node.id, { openDossier: true, fly: true });
    } else if (node.entityType === "place") {
      selectPlace(node.id, { openDossier: true, fly: true });
    } else if (node.entityType === "photograph") {
      selectPhoto(node.id);
    }
  };

  const handleFlyNode = (node: LineageGraphNode): void => {
    if (node.entityType === "structure") {
      const s = dataset.structures.find((item) => item.id === node.id);
      if (s) flyTo({ lon: s.centroid[0], lat: s.centroid[1], zoom: 17.4 });
    } else if (node.entityType === "place") {
      const p = dataset.places.find((item) => item.id === node.id);
      if (p) flyTo({ lon: p.centroid[0], lat: p.centroid[1], zoom: 17.2 });
    }
  };

  const viewW = layout.width / zoom;
  const viewH = layout.height / zoom;
  const viewX = (layout.width - viewW) / 2;
  const viewY = (layout.height - viewH) / 2;

  const inspectedSource =
    inspectedNode?.entityType === "source" ? sourceById.get(inspectedNode.id) ?? null : null;

  return (
    <div className="ge-panel-stack" data-testid="spatial-lineage-panel">
      {/* Header & Graph Controls */}
      <div className="ge-archival-card ge-archival-card--brass">
        <div className="ge-morphology-header">
          <div>
            <span className="ge-label-kicker">Entity Provenance &amp; Succession Network</span>
            <h3 className="ge-panel-subtitle">Spatial Lineage Graph</h3>
          </div>
          <GitFork size={17} className="ge-accent-icon" aria-hidden="true" />
        </div>

        <div className="ge-lineage-controls">
          <label className="ge-field-label" style={{ flex: 1 }}>
            <span className="ge-label-kicker">Center Entity</span>
            <select
              className="ge-select"
              value={activeCenterId}
              onChange={(e) => {
                setOverrideCenterId(e.target.value);
                setInspectedNodeId(e.target.value);
              }}
              aria-label="Center lineage graph on place or entity"
            >
              {!selectablePlaces.some((p) => p.id === activeCenterId) && (
                <option value={activeCenterId}>
                  {graph.nodes.find((n) => n.isCenter)?.label ?? activeCenterId}
                </option>
              )}
              {selectablePlaces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <div className="ge-field-label">
            <span className="ge-label-kicker">Depth</span>
            <div className="ge-btn-group">
              <InstrumentButton
                active={depth === 1}
                onClick={() => setDepth(1)}
                aria-pressed={depth === 1}
              >
                1 hop
              </InstrumentButton>
              <InstrumentButton
                active={depth === 2}
                onClick={() => setDepth(2)}
                aria-pressed={depth === 2}
              >
                2 hops
              </InstrumentButton>
            </div>
          </div>
        </div>

        <div className="ge-lineage-toolbar-row">
          <span className="ge-mono ge-muted-tag">
            {layout.visibleNodes.length} nodes · {layout.visibleEdges.length} typed edges
          </span>
          <div className="ge-btn-group">
            <InstrumentButton
              variant="icon"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.2).toFixed(2))))}
              aria-label="Zoom out lineage graph"
            >
              <ZoomOut size={12} aria-hidden="true" />
            </InstrumentButton>
            <InstrumentButton
              variant="icon"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.2).toFixed(2))))}
              aria-label="Zoom in lineage graph"
            >
              <ZoomIn size={12} aria-hidden="true" />
            </InstrumentButton>
            <InstrumentButton
              variant="icon"
              onClick={() => {
                setZoom(1);
                setOverrideCenterId(null);
                setInspectedNodeId(null);
              }}
              aria-label="Reset lineage graph view"
              title="Reset view to selected place"
            >
              <RotateCcw size={12} aria-hidden="true" />
            </InstrumentButton>
          </div>
        </div>
      </div>

      {/* Interactive Architectural SVG Lineage Graph */}
      <div className="ge-lineage-svg-frame">
        <svg
          viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
          className="ge-lineage-svg"
          role="img"
          aria-label={`Interactive spatial lineage graph centered on ${
            graph.nodes.find((n) => n.isCenter)?.label ?? activeCenterId
          } with ${layout.visibleNodes.length} nodes and ${layout.visibleEdges.length} edges`}
        >
          <defs>
            <marker
              id="ge-arrow-explicit"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#C8A46E" />
            </marker>
            <marker
              id="ge-arrow-implicit"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="5.5"
              markerHeight="5.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#5F747F" />
            </marker>
          </defs>

          {/* Subtle drafting concentric reference rings */}
          <ellipse
            cx={layout.width / 2}
            cy={layout.height / 2}
            rx={162}
            ry={128}
            fill="none"
            stroke="rgba(232,230,219,0.06)"
            strokeDasharray="3 5"
          />
          <ellipse
            cx={layout.width / 2}
            cy={layout.height / 2}
            rx={278}
            ry={205}
            fill="none"
            stroke="rgba(232,230,219,0.04)"
            strokeDasharray="3 5"
          />

          {/* Typed Graph Edges */}
          {layout.visibleEdges.map((edge) => {
            const from = layout.positions.get(edge.fromId);
            const to = layout.positions.get(edge.toId);
            if (!from || !to) return null;

            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const dist = Math.hypot(dx, dy) || 1;
            const padStart = from.node.isCenter ? 32 : 24;
            const padEnd = to.node.isCenter ? 34 : 26;
            const x1 = from.x + (dx / dist) * padStart;
            const y1 = from.y + (dy / dist) * padStart;
            const x2 = to.x - (dx / dist) * padEnd;
            const y2 = to.y - (dy / dist) * padEnd;
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;

            const isHighlighted =
              !hoveredNodeId ||
              edge.fromId === hoveredNodeId ||
              edge.toId === hoveredNodeId;

            return (
              <g key={edge.id} opacity={isHighlighted ? 1 : 0.2}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={edge.isExplicit ? "#C8A46E" : "rgba(156, 164, 154, 0.55)"}
                  strokeWidth={edge.isExplicit ? 1.5 : 1}
                  strokeDasharray={edge.isExplicit ? undefined : "4 3"}
                  markerEnd={
                    edge.isExplicit ? "url(#ge-arrow-explicit)" : "url(#ge-arrow-implicit)"
                  }
                />
                <rect
                  x={mx - 38}
                  y={my - 7}
                  width={76}
                  height={13}
                  fill="rgba(17, 21, 18, 0.88)"
                  stroke="rgba(232,230,219,0.12)"
                  strokeWidth={0.6}
                />
                <text
                  x={mx}
                  y={my + 2.5}
                  textAnchor="middle"
                  fill={edge.isExplicit ? "#E4D9BF" : "#9CA49A"}
                  fontSize="7.2"
                  fontFamily="var(--font-mono)"
                >
                  {edge.type}
                </text>
              </g>
            );
          })}

          {/* Interactive Entity Nodes */}
          {layout.visibleNodes.map(({ node, x, y }) => {
            const style = getNodeColors(node);
            const isDimmed = hoveredNodeId !== null && !connectedToHover.has(node.id);
            const isInspected = inspectedNode?.id === node.id;
            const boxW = node.isCenter ? 132 : 112;
            const boxH = node.isCenter ? 42 : 34;

            return (
              <g
                key={node.id}
                transform={`translate(${x}, ${y})`}
                role="button"
                tabIndex={0}
                aria-label={`${node.entityType}: ${node.label}${node.dateLabel ? ` (${node.dateLabel})` : ""}`}
                className="ge-lineage-node"
                opacity={isDimmed ? 0.28 : 1}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                onClick={() => handleNodeActivate(node)}
                onKeyDown={(e) => handleNodeKeyDown(e, node)}
              >
                <rect
                  x={-boxW / 2}
                  y={-boxH / 2}
                  width={boxW}
                  height={boxH}
                  rx={node.entityType === "organization" ? 14 : node.entityType === "event" ? 0 : 2}
                  fill={style.fill}
                  stroke={isInspected || node.isCenter ? "#E4D9BF" : style.stroke}
                  strokeWidth={node.isCenter ? 2 : isInspected ? 1.8 : 1.1}
                />
                <text
                  x={0}
                  y={-boxH / 2 + 11}
                  textAnchor="middle"
                  fill={style.stroke}
                  fontSize="7.2"
                  fontFamily="var(--font-mono)"
                  letterSpacing="0.08em"
                >
                  {style.shortTag}
                  {node.dateLabel ? ` · ${truncateLabel(node.dateLabel, 11)}` : ""}
                </text>
                <text
                  x={0}
                  y={node.isCenter ? 8 : 6}
                  textAnchor="middle"
                  fill="#E8E6DB"
                  fontSize={node.isCenter ? "10" : "9"}
                  fontWeight={node.isCenter ? "600" : "500"}
                  fontFamily="var(--font-sans)"
                >
                  {truncateLabel(node.label, node.isCenter ? 19 : 16)}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Compact Node Legend */}
        <div className="ge-lineage-legend ge-mono" aria-hidden="true">
          <span>
            <i style={{ background: "#C8A46E" }} /> Place
          </span>
          <span>
            <i style={{ background: "#C16C52" }} /> Vanished
          </span>
          <span>
            <i style={{ background: "#7D9C91" }} /> Surviving / Org
          </span>
          <span>
            <i style={{ background: "#E4D9BF" }} /> Event
          </span>
          <span>
            <i style={{ background: "#5F747F" }} /> Source / Photo
          </span>
        </div>
      </div>

      {/* Selected Node Inspector */}
      {inspectedNode && (
        <section className="ge-archival-card" aria-label="Selected graph node details">
          <div className="ge-compact-list__row">
            <span className="ge-label-kicker">
              {inspectedNode.entityType.replace(/_/g, " ")} · Hop {inspectedNode.hopDistance}
            </span>
            {inspectedNode.status && <StatusBadge status={inspectedNode.status} compact />}
          </div>

          <h4 className="ge-panel-subtitle" style={{ marginTop: 4 }}>
            {inspectedNode.label}
          </h4>

          {inspectedNode.dateLabel && (
            <div className="ge-mono ge-muted-tag">{inspectedNode.dateLabel}</div>
          )}

          {inspectedSource && (
            <div style={{ marginTop: 6 }}>
              <p className="ge-compact-list__sub">
                {inspectedSource.institution} — {inspectedSource.citation}
              </p>
              {inspectedSource.url && (
                <a
                  href={inspectedSource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ge-source-bib__link"
                >
                  <span>Open Source Record</span>
                  <ExternalLink size={11} aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          <div className="ge-action-row" style={{ marginTop: 8 }}>
            {(inspectedNode.entityType === "place" ||
              inspectedNode.entityType === "structure") && (
              <>
                <InstrumentButton
                  variant="primary"
                  onClick={() => handleOpenDossier(inspectedNode)}
                >
                  <FileSearch size={12} aria-hidden="true" />
                  <span>Open Dossier</span>
                </InstrumentButton>
                <InstrumentButton onClick={() => handleFlyNode(inspectedNode)}>
                  <Compass size={12} aria-hidden="true" />
                  <span>Fly Map</span>
                </InstrumentButton>
              </>
            )}
            {inspectedNode.entityType === "photograph" && (
              <InstrumentButton
                variant="primary"
                onClick={() => selectPhoto(inspectedNode.id)}
              >
                <Camera size={12} aria-hidden="true" />
                <span>Open Photograph</span>
              </InstrumentButton>
            )}
            {!inspectedNode.isCenter && (
              <InstrumentButton onClick={() => setOverrideCenterId(inspectedNode.id)}>
                <GitFork size={12} aria-hidden="true" />
                <span>Re-center Here</span>
              </InstrumentButton>
            )}
          </div>
        </section>
      )}

      {/* Accessible Typed Edge Ledger */}
      <section className="ge-section-block" aria-label="Typed relationship ledger">
        <HairlineDivider label={`Typed Lineage Relations (${graph.edges.length})`} />
        {graph.edges.length === 0 ? (
          <p className="ge-muted-text">No explicit or structural relations recorded for this node.</p>
        ) : (
          <ul className="ge-compact-list">
            {graph.edges.slice(0, 16).map((edge) => {
              const fromNode = graph.nodes.find((n) => n.id === edge.fromId);
              const toNode = graph.nodes.find((n) => n.id === edge.toId);
              return (
                <li key={edge.id} className="ge-compact-list__item ge-edge-row">
                  <button
                    type="button"
                    className="ge-edge-node-link"
                    onClick={() => fromNode && handleNodeActivate(fromNode)}
                  >
                    <Building2 size={10} aria-hidden="true" />
                    <span>{fromNode?.label ?? edge.fromId}</span>
                  </button>
                  <span className="ge-mono ge-edge-type-chip">{edge.type}</span>
                  <button
                    type="button"
                    className="ge-edge-node-link"
                    onClick={() => toNode && handleNodeActivate(toNode)}
                  >
                    <span>{toNode?.label ?? edge.toId}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
