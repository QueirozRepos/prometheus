import type { Edge, Node } from "@xyflow/react";

export type DiagramKind = "blank" | "mindmap" | "erd" | "architecture";

export type NodeAccentColor =
  | "blue"
  | "emerald"
  | "purple"
  | "amber"
  | "rose"
  | "cyan"
  | "slate";

export interface TableColumn {
  id: string;
  name: string;
  type: string;
  isPrimary?: boolean;
  isForeign?: boolean;
  isNullable?: boolean;
  isUnique?: boolean;
}

export interface TableNodeData extends Record<string, unknown> {
  label: string;
  color: NodeAccentColor;
  columns: TableColumn[];
  comment?: string;
}

export interface MindmapNodeData extends Record<string, unknown> {
  label: string;
  subtitle?: string;
  color: NodeAccentColor;
  level: "root" | "branch" | "leaf";
}

export type ArchComponentKind =
  | "actor"
  | "layer"
  | "database"
  | "client"
  | "gateway"
  | "service"
  | "queue"
  | "cloud"
  | "external";

export interface ArchNodeData extends Record<string, unknown> {
  label: string;
  tech?: string;
  description?: string;
  kind: ArchComponentKind;
  color: NodeAccentColor;
}

export interface NoteNodeData extends Record<string, unknown> {
  label: string;
  content: string;
  color: NodeAccentColor;
}

export type StudioNodeData =
  | TableNodeData
  | MindmapNodeData
  | ArchNodeData
  | NoteNodeData;

export type StudioNode = Node<StudioNodeData>;

export type EdgeCurveStyle = "smoothstep" | "default" | "straight";

export interface StudioEdgeData extends Record<string, unknown> {
  label?: string;
  cardinality?: "" | "1:1" | "1:N" | "N:1" | "N:M";
  curve?: EdgeCurveStyle;
  animated?: boolean;
  directed?: boolean;
  bidirectional?: boolean;
}

export type StudioEdge = Edge<StudioEdgeData>;

export interface DiagramMeta {
  id: string;
  name: string;
  kind: DiagramKind;
  updatedAt: string;
  nodeCount: number;
  edgeCount: number;
}

export interface DiagramDocument {
  id: string;
  name: string;
  kind: DiagramKind;
  nodes: StudioNode[];
  edges: StudioEdge[];
  updatedAt: string;
}

export const NODE_COLOR_STYLES: Record<
  NodeAccentColor,
  {
    label: string;
    headerBg: string;
    headerText: string;
    border: string;
    ring: string;
    dot: string;
    softBg: string;
  }
> = {
  blue: {
    label: "Azul",
    headerBg: "bg-blue-600 dark:bg-blue-700",
    headerText: "text-white",
    border: "border-blue-500/50 dark:border-blue-400/40",
    ring: "ring-blue-500/40",
    dot: "bg-blue-500",
    softBg: "bg-blue-50/90 dark:bg-blue-950/60",
  },
  emerald: {
    label: "Verde",
    headerBg: "bg-emerald-600 dark:bg-emerald-700",
    headerText: "text-white",
    border: "border-emerald-500/50 dark:border-emerald-400/40",
    ring: "ring-emerald-500/40",
    dot: "bg-emerald-500",
    softBg: "bg-emerald-50/90 dark:bg-emerald-950/60",
  },
  purple: {
    label: "Roxo",
    headerBg: "bg-purple-600 dark:bg-purple-700",
    headerText: "text-white",
    border: "border-purple-500/50 dark:border-purple-400/40",
    ring: "ring-purple-500/40",
    dot: "bg-purple-500",
    softBg: "bg-purple-50/90 dark:bg-purple-950/60",
  },
  amber: {
    label: "Âmbar",
    headerBg: "bg-amber-500 dark:bg-amber-600",
    headerText: "text-white",
    border: "border-amber-500/50 dark:border-amber-400/40",
    ring: "ring-amber-500/40",
    dot: "bg-amber-500",
    softBg: "bg-amber-50/90 dark:bg-amber-950/60",
  },
  rose: {
    label: "Rosa",
    headerBg: "bg-rose-600 dark:bg-rose-700",
    headerText: "text-white",
    border: "border-rose-500/50 dark:border-rose-400/40",
    ring: "ring-rose-500/40",
    dot: "bg-rose-500",
    softBg: "bg-rose-50/90 dark:bg-rose-950/60",
  },
  cyan: {
    label: "Ciano",
    headerBg: "bg-cyan-600 dark:bg-cyan-700",
    headerText: "text-white",
    border: "border-cyan-500/50 dark:border-cyan-400/40",
    ring: "ring-cyan-500/40",
    dot: "bg-cyan-500",
    softBg: "bg-cyan-50/90 dark:bg-cyan-950/60",
  },
  slate: {
    label: "Neutro",
    headerBg: "bg-slate-700 dark:bg-slate-800",
    headerText: "text-white",
    border: "border-slate-400/60 dark:border-slate-600",
    ring: "ring-slate-500/40",
    dot: "bg-slate-500",
    softBg: "bg-slate-100/90 dark:bg-slate-800/80",
  },
};
