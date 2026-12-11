import { MarkerType } from "@xyflow/react";
import type {
  DiagramDocument,
  DiagramKind,
  StudioEdge,
  StudioNode,
  TableColumn,
  TableNodeData,
} from "./types";

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export interface DiagramTemplateInfo {
  kind: DiagramKind;
  title: string;
  description: string;
  icon: string;
}

export const DIAGRAM_TEMPLATES: DiagramTemplateInfo[] = [
  {
    kind: "erd",
    title: "Banco de Dados (ERD)",
    description: "Tabelas com colunas, chaves PK/FK e relacionamentos 1:N / N:M.",
    icon: "database",
  },
  {
    kind: "mindmap",
    title: "Mapa Mental",
    description: "Ideia central com ramificações rápidas para brainstorming e planejamento.",
    icon: "diagram-project",
  },
  {
    kind: "architecture",
    title: "Arquitetura de Sistema",
    description: "Clientes, API Gateways, microsserviços, filas e bancos conectados.",
    icon: "sitemap",
  },
  {
    kind: "blank",
    title: "Canvas Misto (Livre)",
    description: "Comece do zero combinando tabelas, nós mentais, arquitetura e notas.",
    icon: "file",
  },
];

function createEdge(
  id: string,
  source: string,
  target: string,
  opts?: {
    sourceHandle?: string;
    targetHandle?: string;
    label?: string;
    cardinality?: "" | "1:1" | "1:N" | "N:1" | "N:M";
    curve?: "smoothstep" | "default" | "straight";
    animated?: boolean;
    directed?: boolean;
    bidirectional?: boolean;
  }
): StudioEdge {
  const directed = opts?.directed ?? true;
  const bidirectional = opts?.bidirectional ?? false;
  const formattedLabel = [opts?.cardinality, opts?.label].filter(Boolean).join(" · ") || undefined;
  return {
    id,
    source,
    target,
    sourceHandle: opts?.sourceHandle,
    targetHandle: opts?.targetHandle,
    type: opts?.curve ?? "smoothstep",
    animated: opts?.animated ?? false,
    label: formattedLabel,
    markerStart: bidirectional ? { type: MarkerType.ArrowClosed } : undefined,
    markerEnd: directed || bidirectional ? { type: MarkerType.ArrowClosed } : undefined,
    data: {
      label: opts?.label ?? "",
      cardinality: opts?.cardinality ?? "",
      curve: opts?.curve ?? "smoothstep",
      animated: opts?.animated ?? false,
      directed,
      bidirectional,
    },
  };
}

export function createDiagramFromTemplate(
  kind: DiagramKind,
  name: string
): DiagramDocument {
  const now = new Date().toISOString();
  const id = uid("diag");

  if (kind === "erd") {
    const nodes: StudioNode[] = [
      {
        id: "tbl_users",
        type: "tableNode",
        position: { x: 60, y: 100 },
        data: {
          label: "users",
          color: "blue",
          columns: [
            { id: "u_id", name: "id", type: "UUID", isPrimary: true },
            { id: "u_name", name: "username", type: "VARCHAR(80)", isUnique: true },
            { id: "u_email", name: "email", type: "VARCHAR(160)", isUnique: true },
            { id: "u_created", name: "created_at", type: "TIMESTAMP" },
          ],
        },
      },
      {
        id: "tbl_projects",
        type: "tableNode",
        position: { x: 400, y: 60 },
        data: {
          label: "projects",
          color: "emerald",
          columns: [
            { id: "p_id", name: "id", type: "UUID", isPrimary: true },
            { id: "p_owner", name: "owner_id", type: "UUID", isForeign: true },
            { id: "p_title", name: "title", type: "VARCHAR(120)" },
            { id: "p_status", name: "status", type: "VARCHAR(32)" },
          ],
        },
      },
      {
        id: "tbl_tasks",
        type: "tableNode",
        position: { x: 740, y: 120 },
        data: {
          label: "tasks",
          color: "purple",
          columns: [
            { id: "t_id", name: "id", type: "UUID", isPrimary: true },
            { id: "t_proj", name: "project_id", type: "UUID", isForeign: true },
            { id: "t_title", name: "title", type: "TEXT" },
            { id: "t_done", name: "done", type: "BOOLEAN" },
          ],
        },
      },
    ];

    const edges: StudioEdge[] = [
      createEdge("e_user_proj", "tbl_users", "tbl_projects", {
        sourceHandle: "u_id-source",
        targetHandle: "p_owner-target",
        cardinality: "1:N",
        label: "possui",
      }),
      createEdge("e_proj_task", "tbl_projects", "tbl_tasks", {
        sourceHandle: "p_id-source",
        targetHandle: "t_proj-target",
        cardinality: "1:N",
        label: "contém",
      }),
    ];

    return { id, name, kind, nodes, edges, updatedAt: now };
  }

  if (kind === "mindmap") {
    const nodes: StudioNode[] = [
      {
        id: "mm_root",
        type: "mindmapNode",
        position: { x: 80, y: 180 },
        data: {
          label: "Novo Produto",
          subtitle: "Visão geral e metas",
          color: "cyan",
          level: "root",
        },
      },
      {
        id: "mm_1",
        type: "mindmapNode",
        position: { x: 360, y: 60 },
        data: {
          label: "Arquitetura",
          subtitle: "Backend + SQLite",
          color: "blue",
          level: "branch",
        },
      },
      {
        id: "mm_2",
        type: "mindmapNode",
        position: { x: 360, y: 180 },
        data: {
          label: "Experiência (UX)",
          subtitle: "Interface Web Awesome",
          color: "emerald",
          level: "branch",
        },
      },
      {
        id: "mm_3",
        type: "mindmapNode",
        position: { x: 360, y: 300 },
        data: {
          label: "Lançamento",
          subtitle: "Docs, testes e release",
          color: "amber",
          level: "branch",
        },
      },
      {
        id: "mm_1_1",
        type: "mindmapNode",
        position: { x: 640, y: 40 },
        data: {
          label: "API REST Local",
          color: "purple",
          level: "leaf",
        },
      },
    ];

    const edges: StudioEdge[] = [
      createEdge("e_mm_1", "mm_root", "mm_1", { curve: "default", directed: false }),
      createEdge("e_mm_2", "mm_root", "mm_2", { curve: "default", directed: false }),
      createEdge("e_mm_3", "mm_root", "mm_3", { curve: "default", directed: false }),
      createEdge("e_mm_1_1", "mm_1", "mm_1_1", { curve: "default", directed: false }),
    ];

    return { id, name, kind, nodes, edges, updatedAt: now };
  }

  if (kind === "architecture") {
    const nodes: StudioNode[] = [
      {
        id: "arch_user",
        type: "archNode",
        position: { x: 40, y: 55 },
        data: {
          label: "Usuário",
          kind: "actor",
          color: "slate",
        },
      },
      {
        id: "arch_view",
        type: "archNode",
        position: { x: 310, y: 60 },
        data: {
          label: "View",
          tech: "Interface / UI",
          kind: "layer",
          color: "emerald",
        },
      },
      {
        id: "arch_controller",
        type: "archNode",
        position: { x: 295, y: 220 },
        data: {
          label: "Controller",
          tech: "Regras & Rotas",
          kind: "layer",
          color: "emerald",
        },
      },
      {
        id: "arch_model",
        type: "archNode",
        position: { x: 310, y: 380 },
        data: {
          label: "Model",
          tech: "Domínio & Dados",
          kind: "layer",
          color: "emerald",
        },
      },
      {
        id: "arch_db",
        type: "archNode",
        position: { x: 640, y: 365 },
        data: {
          label: "Banco de Dados",
          tech: "SQLite / PostgreSQL",
          kind: "database",
          color: "cyan",
        },
      },
    ];

    const edges: StudioEdge[] = [
      createEdge("e_user_view", "arch_user", "arch_view", {
        sourceHandle: "right",
        targetHandle: "left",
        label: "Interação",
        bidirectional: true,
      }),
      createEdge("e_view_ctrl", "arch_view", "arch_controller", {
        sourceHandle: "bottom",
        targetHandle: "top",
        label: "Requisição / Renderiza",
        bidirectional: true,
      }),
      createEdge("e_ctrl_model", "arch_controller", "arch_model", {
        sourceHandle: "bottom",
        targetHandle: "top",
        label: "Solicita / Retorna Dados",
        bidirectional: true,
      }),
      createEdge("e_model_db", "arch_model", "arch_db", {
        sourceHandle: "right",
        targetHandle: "left",
        label: "Query / Resposta DB",
        bidirectional: true,
      }),
    ];

    return { id, name, kind, nodes, edges, updatedAt: now };
  }

  return { id, name, kind: "blank", nodes: [], edges: [], updatedAt: now };
}

export function exportDiagramToSql(nodes: StudioNode[], edges: StudioEdge[]): string {
  const tableNodes = nodes.filter((n) => n.type === "tableNode");
  if (tableNodes.length === 0) {
    return "-- Nenhuma tabela (tableNode) encontrada neste diagrama.";
  }

  const tableById = new Map<string, TableNodeData>();
  const colByKey = new Map<string, { table: string; col: TableColumn }>();

  for (const node of tableNodes) {
    const data = node.data as TableNodeData;
    tableById.set(node.id, data);
    for (const col of data.columns ?? []) {
      colByKey.set(`${node.id}:${col.id}`, { table: data.label, col });
    }
  }

  const fkBySourceCol = new Map<string, { refTable: string; refCol: string }>();
  for (const edge of edges) {
    const srcColId = edge.sourceHandle?.replace(/-source$|-target$/, "");
    const tgtColId = edge.targetHandle?.replace(/-source$|-target$/, "");
    if (!srcColId || !tgtColId) continue;

    const src = colByKey.get(`${edge.source}:${srcColId}`);
    const tgt = colByKey.get(`${edge.target}:${tgtColId}`);
    if (src && tgt) {
      if (tgt.col.isForeign && !src.col.isForeign) {
        fkBySourceCol.set(`${edge.target}:${tgtColId}`, {
          refTable: src.table,
          refCol: src.col.name,
        });
      } else if (src.col.isForeign && !tgt.col.isForeign) {
        fkBySourceCol.set(`${edge.source}:${srcColId}`, {
          refTable: tgt.table,
          refCol: tgt.col.name,
        });
      }
    }
  }

  const statements: string[] = [];

  for (const node of tableNodes) {
    const data = node.data as TableNodeData;
    const safeName = data.label.trim().replace(/\s+/g, "_") || "untitled_table";
    const lines: string[] = [];

    for (const col of data.columns ?? []) {
      const colName = col.name.trim().replace(/\s+/g, "_") || "col";
      const parts = [`  ${colName} ${col.type || "TEXT"}`];
      if (col.isPrimary) parts.push("PRIMARY KEY");
      if (!col.isNullable && !col.isPrimary) parts.push("NOT NULL");
      if (col.isUnique && !col.isPrimary) parts.push("UNIQUE");

      const fk = fkBySourceCol.get(`${node.id}:${col.id}`);
      if (fk) {
        parts.push(`REFERENCES ${fk.refTable}(${fk.refCol})`);
      }

      lines.push(parts.join(" "));
    }

    statements.push(`CREATE TABLE ${safeName} (\n${lines.join(",\n")}\n);`);
  }

  return statements.join("\n\n");
}
