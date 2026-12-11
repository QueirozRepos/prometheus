import dagre from "@dagrejs/dagre";
import type { StudioEdge, StudioNode } from "./types";

export type LayoutDirection = "LR" | "TB";

function estimateNodeSize(node: StudioNode): { width: number; height: number } {
  if (node.measured?.width && node.measured?.height) {
    return { width: node.measured.width, height: node.measured.height };
  }
  if (node.type === "tableNode") {
    const cols = Array.isArray((node.data as { columns?: unknown[] }).columns)
      ? (node.data as { columns: unknown[] }).columns.length
      : 3;
    return { width: 256, height: 52 + cols * 28 };
  }
  if (node.type === "archNode") {
    return { width: 220, height: 96 };
  }
  if (node.type === "noteNode") {
    return { width: 220, height: 120 };
  }
  return { width: 190, height: 64 };
}

export function applyDagreLayout(
  nodes: StudioNode[],
  edges: StudioEdge[],
  direction: LayoutDirection = "LR"
): StudioNode[] {
  const g = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: direction === "LR" ? 48 : 64,
    ranksep: direction === "LR" ? 96 : 80,
    marginx: 24,
    marginy: 24,
  });

  for (const node of nodes) {
    const { width, height } = estimateNodeSize(node);
    g.setNode(node.id, { width, height });
  }

  for (const edge of edges) {
    g.setEdge(edge.source, edge.target);
  }

  dagre.layout(g);

  return nodes.map((node) => {
    const pos = g.node(node.id);
    if (!pos) return node;
    const { width, height } = estimateNodeSize(node);
    return {
      ...node,
      position: {
        x: Math.round(pos.x - width / 2),
        y: Math.round(pos.y - height / 2),
      },
    };
  });
}
