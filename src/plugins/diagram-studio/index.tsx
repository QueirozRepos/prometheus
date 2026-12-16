import "@xyflow/react/dist/style.css";

import {
  addEdge,
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type EdgeTypes,
  type NodeTypes,
} from "@xyflow/react";
import { toPng } from "html-to-image";
import {
  BrainCircuit,
  Cloud,
  Cpu,
  Database,
  Download,
  FileCode2,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Redo2,
  Save,
  Server,
  StickyNote,
  Table2,
  Trash2,
  Undo2,
  Upload,
  UserRound,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { localApi } from "../../core/api";
import type { PluginContext, PluginModule } from "../../core/types";
import { InspectorPanel } from "./components/InspectorDrawer";
import { NewDiagramDialog } from "./components/NewDiagramDialog";
import { SqlExportDialog } from "./components/SqlExportDialog";
import { applyDagreLayout, type LayoutDirection } from "./layout";
import { ArchNode } from "./nodes/ArchNode";
import { MindmapNode } from "./nodes/MindmapNode";
import { NoteNode } from "./nodes/NoteNode";
import { TableNode } from "./nodes/TableNode";
import {
  createDiagramFromTemplate,
  exportDiagramToSql,
  uid,
} from "./templates";
import type {
  ArchComponentKind,
  ArchNodeData,
  DiagramDocument,
  DiagramKind,
  DiagramMeta,
  MindmapNodeData,
  NodeAccentColor,
  NoteNodeData,
  StudioEdge,
  StudioEdgeData,
  StudioNode,
  TableNodeData,
} from "./types";

const INDEX_KEY = "diagrams_index";
const diagramKey = (id: string) => `diagram:${id}`;

const DIAGRAM_KIND_LABELS: Record<DiagramKind, string> = {
  erd: "Banco / ERD",
  mindmap: "Mapa Mental",
  architecture: "Arquitetura",
  blank: "Misto",
};

const NODE_TYPES: NodeTypes = {
  tableNode: TableNode,
  mindmapNode: MindmapNode,
  archNode: ArchNode,
  noteNode: NoteNode,
};

const EDGE_TYPES: EdgeTypes = {};

function formatEdgeLabel(data?: StudioEdgeData): string | undefined {
  if (!data) return undefined;
  const parts = [data.cardinality, data.label].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function DiagramStudioInner({ ctx }: { ctx: PluginContext }) {
  const { fitView } = useReactFlow();
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [diagrams, setDiagrams] = useState<DiagramMeta[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [diagramName, setDiagramName] = useState("Diagrama");
  const [diagramKind, setDiagramKind] = useState<DiagramKind>("erd");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [nodes, setNodes, onNodesChange] = useNodesState<StudioNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<StudioEdge>([]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [sqlDialogOpen, setSqlDialogOpen] = useState(false);
  const [importingSqlite, setImportingSqlite] = useState(false);

  // Histórico simples para Undo / Redo
  const historyRef = useRef<{
    past: Array<{ nodes: StudioNode[]; edges: StudioEdge[] }>;
    future: Array<{ nodes: StudioNode[]; edges: StudioEdge[] }>;
  }>({ past: [], future: [] });
  const [historyTick, setHistoryTick] = useState(0);

  const pushHistory = useCallback(() => {
    historyRef.current.past = [
      ...historyRef.current.past.slice(-24),
      {
        nodes: structuredClone(nodes),
        edges: structuredClone(edges),
      },
    ];
    historyRef.current.future = [];
    setHistoryTick((t) => t + 1);
  }, [nodes, edges]);

  const undo = useCallback(() => {
    const prev = historyRef.current.past.pop();
    if (!prev) return;
    historyRef.current.future.push({
      nodes: structuredClone(nodes),
      edges: structuredClone(edges),
    });
    setNodes(prev.nodes);
    setEdges(prev.edges);
    setDirty(true);
    setHistoryTick((t) => t + 1);
  }, [nodes, edges, setNodes, setEdges]);

  const redo = useCallback(() => {
    const next = historyRef.current.future.pop();
    if (!next) return;
    historyRef.current.past.push({
      nodes: structuredClone(nodes),
      edges: structuredClone(edges),
    });
    setNodes(next.nodes);
    setEdges(next.edges);
    setDirty(true);
    setHistoryTick((t) => t + 1);
  }, [nodes, edges, setNodes, setEdges]);

  const persistDiagram = useCallback(
    async (doc: DiagramDocument, indexList?: DiagramMeta[]) => {
      setSaving(true);
      try {
        await ctx.storage.set(diagramKey(doc.id), doc);
        const baseList = indexList ?? diagrams;
        const meta: DiagramMeta = {
          id: doc.id,
          name: doc.name,
          kind: doc.kind,
          updatedAt: doc.updatedAt,
          nodeCount: doc.nodes.length,
          edgeCount: doc.edges.length,
        };
        const nextList = [meta, ...baseList.filter((d) => d.id !== doc.id)];
        await ctx.storage.set(INDEX_KEY, nextList);
        setDiagrams(nextList);
        setDirty(false);
      } catch (err) {
        ctx.notify(
          err instanceof Error ? err.message : "Erro ao salvar diagrama no SQLite",
          "error"
        );
      } finally {
        setSaving(false);
      }
    },
    [ctx, diagrams]
  );

  const openDiagramById = useCallback(
    async (id: string) => {
      const doc = await ctx.storage.get<DiagramDocument>(diagramKey(id));
      if (!doc) return;
      historyRef.current = { past: [], future: [] };
      setHistoryTick((t) => t + 1);
      setActiveId(doc.id);
      setDiagramName(doc.name);
      setDiagramKind(doc.kind);
      setNodes(doc.nodes ?? []);
      setEdges(doc.edges ?? []);
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setDirty(false);
      setTimeout(() => fitView({ padding: 0.18, duration: 250 }), 60);
    },
    [ctx.storage, setNodes, setEdges, fitView]
  );

  // Carga inicial
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const list = (await ctx.storage.get<DiagramMeta[]>(INDEX_KEY, [])) ?? [];
        if (cancelled) return;

        if (list.length === 0) {
          const initial = createDiagramFromTemplate("erd", "Modelo Inicial (ERD)");
          const meta: DiagramMeta = {
            id: initial.id,
            name: initial.name,
            kind: initial.kind,
            updatedAt: initial.updatedAt,
            nodeCount: initial.nodes.length,
            edgeCount: initial.edges.length,
          };
          await ctx.storage.set(diagramKey(initial.id), initial);
          await ctx.storage.set(INDEX_KEY, [meta]);
          if (cancelled) return;
          setDiagrams([meta]);
          setActiveId(initial.id);
          setDiagramName(initial.name);
          setDiagramKind(initial.kind);
          setNodes(initial.nodes);
          setEdges(initial.edges);
          setTimeout(() => fitView({ padding: 0.18 }), 80);
        } else {
          setDiagrams(list);
          await openDiagramById(list[0].id);
        }
      } catch (err) {
        if (!cancelled) {
          ctx.notify(
            err instanceof Error ? err.message : "Erro ao carregar diagramas",
            "error"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveNow = useCallback(async () => {
    if (!activeId) return;
    await persistDiagram({
      id: activeId,
      name: diagramName.trim() || "Sem título",
      kind: diagramKind,
      nodes,
      edges,
      updatedAt: new Date().toISOString(),
    });
  }, [activeId, diagramName, diagramKind, nodes, edges, persistDiagram]);

  // Auto-save com debounce quando houver alterações
  useEffect(() => {
    if (!dirty || !activeId || loading) return;
    const timer = setTimeout(() => {
      handleSaveNow();
    }, 900);
    return () => clearTimeout(timer);
  }, [dirty, activeId, loading, handleSaveNow]);

  // Atalhos de teclado (Ctrl+S, Ctrl+Z, Ctrl+Y)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "WA-INPUT" ||
        target?.tagName === "WA-TEXTAREA";

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveNow();
        ctx.notify("Diagrama salvo no SQLite", "success");
      } else if (!inInput && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (!inInput && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSaveNow, undo, redo, ctx]);

  const onConnect = useCallback(
    (connection: Connection) => {
      pushHistory();
      const isMindmap = diagramKind === "mindmap";
      const edgeData: StudioEdgeData = {
        curve: isMindmap ? "default" : "smoothstep",
        directed: !isMindmap,
        cardinality: diagramKind === "erd" ? "1:N" : "",
        label: "",
        animated: false,
      };
      const newEdge: StudioEdge = {
        ...connection,
        id: uid("edge"),
        type: edgeData.curve,
        label: formatEdgeLabel(edgeData),
        markerEnd: edgeData.directed ? { type: MarkerType.ArrowClosed } : undefined,
        data: edgeData,
      };
      setEdges((eds) => addEdge(newEdge, eds));
      setDirty(true);
    },
    [pushHistory, diagramKind, setEdges]
  );

  const handleCreateDiagram = async (kind: DiagramKind, name: string) => {
    const doc = createDiagramFromTemplate(kind, name);
    historyRef.current = { past: [], future: [] };
    setHistoryTick((t) => t + 1);
    setActiveId(doc.id);
    setDiagramName(doc.name);
    setDiagramKind(doc.kind);
    setNodes(doc.nodes);
    setEdges(doc.edges);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    await persistDiagram(doc);
    setTimeout(() => fitView({ padding: 0.18, duration: 250 }), 80);
    ctx.notify(`Diagrama "${doc.name}" criado`, "success");
  };

  const handleDeleteDiagram = async (id: string) => {
    try {
      await ctx.storage.remove(diagramKey(id));
      const remaining = diagrams.filter((d) => d.id !== id);
      await ctx.storage.set(INDEX_KEY, remaining);
      setDiagrams(remaining);
      if (activeId === id) {
        if (remaining.length > 0) {
          await openDiagramById(remaining[0].id);
        } else {
          const fresh = createDiagramFromTemplate("blank", "Novo Diagrama");
          await persistDiagram(fresh, []);
          setActiveId(fresh.id);
          setDiagramName(fresh.name);
          setDiagramKind(fresh.kind);
          setNodes([]);
          setEdges([]);
        }
      }
      ctx.notify("Diagrama removido", "info");
    } catch (err) {
      ctx.notify(err instanceof Error ? err.message : "Erro ao remover diagrama", "error");
    }
  };

  const addNode = (type: "tableNode" | "mindmapNode" | "archNode" | "noteNode") => {
    pushHistory();
    const offset = (nodes.length % 6) * 28;
    const basePos = { x: 140 + offset, y: 120 + offset };
    let node: StudioNode;

    if (type === "tableNode") {
      node = {
        id: uid("tbl"),
        type: "tableNode",
        position: basePos,
        data: {
          label: `tabela_${nodes.filter((n) => n.type === "tableNode").length + 1}`,
          color: "blue",
          columns: [
            { id: uid("col"), name: "id", type: "UUID", isPrimary: true },
            { id: uid("col"), name: "nome", type: "VARCHAR(120)" },
            { id: uid("col"), name: "created_at", type: "TIMESTAMP" },
          ],
        } satisfies TableNodeData,
      };
    } else if (type === "mindmapNode") {
      const hasRoot = nodes.some(
        (n) => n.type === "mindmapNode" && (n.data as MindmapNodeData).level === "root"
      );
      node = {
        id: uid("mm"),
        type: "mindmapNode",
        position: basePos,
        data: {
          label: hasRoot ? "Novo Tópico" : "Ideia Central",
          color: "cyan",
          level: hasRoot ? "branch" : "root",
        } satisfies MindmapNodeData,
      };
    } else if (type === "archNode") {
      node = {
        id: uid("arch"),
        type: "archNode",
        position: basePos,
        data: {
          label: "Novo Serviço",
          tech: "REST / Worker",
          kind: "service",
          color: "purple",
        } satisfies ArchNodeData,
      };
    } else {
      node = {
        id: uid("note"),
        type: "noteNode",
        position: basePos,
        data: {
          label: "Observação",
          content: "Anote decisões de arquitetura ou regras de negócio aqui.",
          color: "amber",
        } satisfies NoteNodeData,
      };
    }

    setNodes((nds) => [...nds, node]);
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setDirty(true);
  };

  const addArchNode = (
    kind: ArchComponentKind,
    label: string,
    color: NodeAccentColor = "emerald",
    tech?: string
  ) => {
    pushHistory();
    const offset = (nodes.length % 6) * 28;
    const node: StudioNode = {
      id: uid("arch"),
      type: "archNode",
      position: { x: 140 + offset, y: 120 + offset },
      data: {
        label,
        tech,
        kind,
        color,
      } satisfies ArchNodeData,
    };
    setNodes((nds) => [...nds, node]);
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setDirty(true);
  };

  const addMindmapNode = (level: "root" | "branch" | "leaf", label: string) => {
    pushHistory();
    const offset = (nodes.length % 6) * 28;
    const color: NodeAccentColor =
      level === "root" ? "cyan" : level === "branch" ? "blue" : "purple";
    const node: StudioNode = {
      id: uid("mm"),
      type: "mindmapNode",
      position: { x: 140 + offset, y: 120 + offset },
      data: {
        label,
        color,
        level,
      } satisfies MindmapNodeData,
    };
    setNodes((nds) => [...nds, node]);
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setDirty(true);
  };

  const handleUpdateNodeData = (nodeId: string, patch: Record<string, unknown>) => {
    setNodes((nds) =>
      nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n))
    );
    setDirty(true);
  };

  const handleDeleteNode = (nodeId: string) => {
    pushHistory();
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    setSelectedNodeId(null);
    setDirty(true);
  };

  const handleUpdateEdge = (edgeId: string, patch: Partial<StudioEdgeData>) => {
    setEdges((eds) =>
      eds.map((e) => {
        if (e.id !== edgeId) return e;
        const nextData: StudioEdgeData = { ...(e.data ?? {}), ...patch };
        const directed = nextData.directed ?? true;
        const bidirectional = Boolean(nextData.bidirectional);
        return {
          ...e,
          type: nextData.curve ?? e.type ?? "smoothstep",
          animated: Boolean(nextData.animated),
          label: formatEdgeLabel(nextData),
          markerStart: bidirectional ? { type: MarkerType.ArrowClosed } : undefined,
          markerEnd:
            directed || bidirectional ? { type: MarkerType.ArrowClosed } : undefined,
          data: nextData,
        };
      })
    );
    setDirty(true);
  };

  const handleDeleteEdge = (edgeId: string) => {
    pushHistory();
    setEdges((eds) => eds.filter((e) => e.id !== edgeId));
    setSelectedEdgeId(null);
    setDirty(true);
  };

  const handleAutoLayout = (dir: LayoutDirection) => {
    if (nodes.length === 0) return;
    pushHistory();
    const laidOut = applyDagreLayout(nodes, edges, dir);
    setNodes(laidOut);
    setDirty(true);
    setTimeout(() => fitView({ padding: 0.18, duration: 300 }), 40);
  };

  const handleExportPng = async () => {
    if (!canvasWrapRef.current) return;
    try {
      const dataUrl = await toPng(canvasWrapRef.current, {
        backgroundColor: ctx.theme === "dark" ? "#0f172a" : "#f8fafc",
        filter: (el) => {
          const cls = (el as HTMLElement)?.classList;
          if (!cls) return true;
          return (
            !cls.contains("react-flow__controls") &&
            !cls.contains("react-flow__minimap") &&
            !cls.contains("react-flow__panel")
          );
        },
      });
      const a = document.createElement("a");
      a.download = `${diagramName.trim().replace(/\s+/g, "-").toLowerCase() || "diagrama"}.png`;
      a.href = dataUrl;
      a.click();
      ctx.notify("Imagem PNG exportada", "success");
    } catch (err) {
      ctx.notify(
        err instanceof Error ? err.message : "Não foi possível exportar PNG",
        "error"
      );
    }
  };

  const handleExportJson = () => {
    const payload: DiagramDocument = {
      id: activeId ?? uid("diag"),
      name: diagramName,
      kind: diagramKind,
      nodes,
      edges,
      updatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${diagramName.trim().replace(/\s+/g, "-").toLowerCase() || "diagrama"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<DiagramDocument>;
      if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
        throw new Error("Arquivo JSON inválido (esperado nodes e edges).");
      }
      const doc: DiagramDocument = {
        id: uid("diag"),
        name: parsed.name || file.name.replace(/\.json$/i, ""),
        kind: parsed.kind || "blank",
        nodes: parsed.nodes,
        edges: parsed.edges,
        updatedAt: new Date().toISOString(),
      };
      setActiveId(doc.id);
      setDiagramName(doc.name);
      setDiagramKind(doc.kind);
      setNodes(doc.nodes);
      setEdges(doc.edges);
      await persistDiagram(doc);
      setTimeout(() => fitView({ padding: 0.18, duration: 250 }), 60);
      ctx.notify(`Diagrama "${doc.name}" importado`, "success");
    } catch (err) {
      ctx.notify(err instanceof Error ? err.message : "Erro ao importar JSON", "error");
    }
  };

  const handleImportLocalSqlite = async () => {
    setImportingSqlite(true);
    try {
      const tables = await localApi.listTables();
      if (tables.length === 0) {
        ctx.notify("Nenhuma tabela encontrada no SQLite local.", "info");
        return;
      }
      pushHistory();
      const importedNodes: StudioNode[] = [];
      for (const [idx, tbl] of tables.entries()) {
        const res = await localApi.queryTable(tbl.name, 1);
        const cols = (res.columns ?? []).map((colName) => ({
          id: uid("col"),
          name: colName,
          type: colName === "id" ? "TEXT" : "TEXT",
          isPrimary: colName === "id",
          isForeign: colName !== "id" && colName.endsWith("_id"),
        }));
        importedNodes.push({
          id: uid("tbl"),
          type: "tableNode",
          position: { x: (idx % 4) * 300, y: Math.floor(idx / 4) * 240 },
          data: {
            label: tbl.name,
            color: idx % 2 === 0 ? "blue" : "purple",
            columns: cols,
          } satisfies TableNodeData,
        });
      }
      const laidOut = applyDagreLayout(importedNodes, [], "LR");
      setNodes((prev) => [...prev, ...laidOut]);
      setDirty(true);
      setTimeout(() => fitView({ padding: 0.16, duration: 300 }), 60);
      ctx.notify(`${importedNodes.length} tabelas importadas do SQLite local`, "success");
    } catch (err) {
      ctx.notify(
        err instanceof Error ? err.message : "Erro ao ler tabelas do SQLite local",
        "error"
      );
    } finally {
      setImportingSqlite(false);
    }
  };

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );
  const selectedEdge = useMemo(
    () => edges.find((e) => e.id === selectedEdgeId) ?? null,
    [edges, selectedEdgeId]
  );
  const generatedSql = useMemo(() => exportDiagramToSql(nodes, edges), [nodes, edges]);

  const canUndo = historyRef.current.past.length > 0 && historyTick >= 0;
  const canRedo = historyRef.current.future.length > 0 && historyTick >= 0;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-night-line bg-white dark:bg-night-card overflow-hidden flex flex-col h-[calc(100vh-12.5rem)] min-h-[560px]">
      {/* Barra de ferramentas superior */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-900/50">
        <div className="flex items-center gap-2 min-w-0">
          <wa-tooltip for="btn-toggle-sidebar">
            {sidebarOpen ? "Recolher lista de diagramas" : "Mostrar lista de diagramas"}
          </wa-tooltip>
          <wa-button
            id="btn-toggle-sidebar"
            size="s"
            appearance="plain"
            variant="neutral"
            onClick={() => setSidebarOpen((v) => !v)}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </wa-button>

          <input
            type="text"
            value={diagramName}
            onChange={(e) => {
              setDiagramName(e.target.value);
              setDirty(true);
            }}
            className="px-2 py-1 text-sm font-semibold rounded-lg bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border border-transparent focus:border-slate-300 dark:focus:border-slate-600 text-slate-800 dark:text-slate-100 outline-none max-w-[210px]"
            aria-label="Nome do diagrama"
          />

          <wa-tag size="s" variant="neutral">
            {DIAGRAM_KIND_LABELS[diagramKind]}
          </wa-tag>

          <wa-tag size="s" variant={dirty ? "warning" : "success"}>
            {saving ? "Salvando..." : dirty ? "Não salvo" : "Salvo"}
          </wa-tag>
        </div>

        {/* Ferramentas de criação de nós separadas por tipo de diagrama */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(diagramKind === "erd" || diagramKind === "blank") && (
            <wa-button
              size="s"
              variant="neutral"
              appearance="outlined"
              onClick={() => addNode("tableNode")}
            >
              <Table2 slot="start" className="w-3.5 h-3.5 text-blue-500" />
              Tabela
            </wa-button>
          )}

          {diagramKind === "mindmap" && (
            <>
              <wa-button
                size="s"
                variant="neutral"
                appearance="outlined"
                onClick={() => addMindmapNode("root", "Ideia Central")}
              >
                <BrainCircuit slot="start" className="w-3.5 h-3.5 text-cyan-500" />
                Raiz
              </wa-button>
              <wa-button
                size="s"
                variant="neutral"
                appearance="outlined"
                onClick={() => addMindmapNode("branch", "Novo Ramo")}
              >
                <BrainCircuit slot="start" className="w-3.5 h-3.5 text-blue-500" />
                Ramo
              </wa-button>
              <wa-button
                size="s"
                variant="neutral"
                appearance="outlined"
                onClick={() => addMindmapNode("leaf", "Detalhe")}
              >
                <BrainCircuit slot="start" className="w-3.5 h-3.5 text-purple-500" />
                Detalhe
              </wa-button>
            </>
          )}

          {diagramKind === "blank" && (
            <wa-button
              size="s"
              variant="neutral"
              appearance="outlined"
              onClick={() => addNode("mindmapNode")}
            >
              <BrainCircuit slot="start" className="w-3.5 h-3.5 text-cyan-500" />
              Mapa Mental
            </wa-button>
          )}

          {diagramKind === "architecture" && (
            <>
              <wa-button
                size="s"
                variant="neutral"
                appearance="outlined"
                onClick={() => addArchNode("actor", "Usuário", "slate")}
              >
                <UserRound slot="start" className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                Usuário
              </wa-button>
              <wa-button
                size="s"
                variant="neutral"
                appearance="outlined"
                onClick={() => addArchNode("layer", "Camada", "emerald", "Módulo / MVC")}
              >
                <Layers slot="start" className="w-3.5 h-3.5 text-emerald-500" />
                Camada
              </wa-button>
              <wa-button
                size="s"
                variant="neutral"
                appearance="outlined"
                onClick={() => addArchNode("database", "Banco de Dados", "cyan", "SQL / NoSQL")}
              >
                <Database slot="start" className="w-3.5 h-3.5 text-cyan-500" />
                Banco
              </wa-button>
              <wa-button
                size="s"
                variant="neutral"
                appearance="outlined"
                onClick={() => addArchNode("service", "Microsserviço", "purple", "REST / Worker")}
              >
                <Cpu slot="start" className="w-3.5 h-3.5 text-purple-500" />
                Serviço
              </wa-button>

              <wa-dropdown>
                <wa-button slot="trigger" size="s" appearance="outlined" variant="neutral" with-caret>
                  + Mais
                </wa-button>
                <wa-dropdown-item
                  onClick={() => addArchNode("client", "Cliente / App", "blue", "Web / Mobile")}
                >
                  <Monitor slot="icon" className="w-3.5 h-3.5 text-blue-500" />
                  Cliente / App
                </wa-dropdown-item>
                <wa-dropdown-item
                  onClick={() => addArchNode("gateway", "API / Gateway", "cyan", "HTTP / GraphQL")}
                >
                  <Server slot="icon" className="w-3.5 h-3.5 text-cyan-500" />
                  API / Gateway
                </wa-dropdown-item>
                <wa-dropdown-item
                  onClick={() => addArchNode("queue", "Fila / Mensageria", "amber", "RabbitMQ / Kafka")}
                >
                  <Layers slot="icon" className="w-3.5 h-3.5 text-amber-500" />
                  Fila / Worker
                </wa-dropdown-item>
                <wa-dropdown-item
                  onClick={() => addArchNode("cloud", "Cloud / Storage", "blue", "S3 / CDN")}
                >
                  <Cloud slot="icon" className="w-3.5 h-3.5 text-blue-500" />
                  Cloud / Storage
                </wa-dropdown-item>
                <wa-dropdown-item
                  onClick={() => addArchNode("external", "Serviço Externo", "rose", "API Terceiros")}
                >
                  <Globe slot="icon" className="w-3.5 h-3.5 text-rose-500" />
                  Serviço Externo
                </wa-dropdown-item>
              </wa-dropdown>
            </>
          )}

          {diagramKind === "blank" && (
            <wa-button
              size="s"
              variant="neutral"
              appearance="outlined"
              onClick={() => addNode("archNode")}
            >
              <Cpu slot="start" className="w-3.5 h-3.5 text-purple-500" />
              Arquitetura
            </wa-button>
          )}

          {/* Elemento Nota disponível em todos os tipos */}
          <wa-button
            size="s"
            variant="neutral"
            appearance="outlined"
            onClick={() => addNode("noteNode")}
          >
            <StickyNote slot="start" className="w-3.5 h-3.5 text-amber-500" />
            Nota
          </wa-button>

          <wa-divider orientation="vertical" className="h-5 mx-1" />

          <wa-tooltip for="btn-undo">Desfazer (Ctrl+Z)</wa-tooltip>
          <wa-button
            id="btn-undo"
            size="s"
            appearance="plain"
            variant="neutral"
            disabled={!canUndo}
            onClick={undo}
          >
            <Undo2 className="w-4 h-4" />
          </wa-button>

          <wa-tooltip for="btn-redo">Refazer (Ctrl+Y)</wa-tooltip>
          <wa-button
            id="btn-redo"
            size="s"
            appearance="plain"
            variant="neutral"
            disabled={!canRedo}
            onClick={redo}
          >
            <Redo2 className="w-4 h-4" />
          </wa-button>

          <wa-dropdown>
            <wa-button slot="trigger" size="s" appearance="outlined" variant="neutral" with-caret>
              <LayoutGrid slot="start" className="w-3.5 h-3.5" />
              Layout
            </wa-button>
            <wa-dropdown-item onClick={() => handleAutoLayout("LR")}>
              Organizar Horizontal (Esquerda → Direita)
            </wa-dropdown-item>
            <wa-dropdown-item onClick={() => handleAutoLayout("TB")}>
              Organizar Vertical (Topo → Base)
            </wa-dropdown-item>
          </wa-dropdown>

          <wa-dropdown>
            <wa-button slot="trigger" size="s" appearance="outlined" variant="neutral" with-caret>
              <Download slot="start" className="w-3.5 h-3.5" />
              Exportar
            </wa-button>
            <wa-dropdown-item onClick={handleExportPng}>
              <ImageIcon slot="icon" className="w-3.5 h-3.5" />
              Exportar Imagem (PNG)
            </wa-dropdown-item>
            {(diagramKind === "erd" || diagramKind === "blank") && (
              <wa-dropdown-item onClick={() => setSqlDialogOpen(true)}>
                <FileCode2 slot="icon" className="w-3.5 h-3.5" />
                Gerar SQL (DDL)
              </wa-dropdown-item>
            )}
            <wa-dropdown-item onClick={handleExportJson}>
              <Download slot="icon" className="w-3.5 h-3.5" />
              Exportar JSON
            </wa-dropdown-item>
            <wa-dropdown-item onClick={() => fileInputRef.current?.click()}>
              <Upload slot="icon" className="w-3.5 h-3.5" />
              Importar JSON
            </wa-dropdown-item>
            {(diagramKind === "erd" || diagramKind === "blank") && (
              <>
                <wa-divider />
                <wa-dropdown-item onClick={handleImportLocalSqlite} disabled={importingSqlite}>
                  <Database slot="icon" className="w-3.5 h-3.5" />
                  {importingSqlite ? "Lendo SQLite..." : "Importar Tabelas do SQLite Local"}
                </wa-dropdown-item>
              </>
            )}
          </wa-dropdown>

          <wa-button
            size="s"
            variant="brand"
            loading={saving}
            onClick={() => {
              handleSaveNow();
              ctx.notify("Diagrama salvo", "success");
            }}
          >
            <Save slot="start" className="w-3.5 h-3.5" />
            Salvar
          </wa-button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleImportJson}
      />

      {/* Área principal: Sidebar + Canvas + Inspetor */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {sidebarOpen && (
          <aside className="w-full md:w-60 max-h-52 md:max-h-none shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-night-line bg-slate-50/60 dark:bg-slate-900/30 flex flex-col">
            <div className="p-3 border-b border-slate-200 dark:border-night-line flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Diagramas
              </span>
              <wa-button
                size="s"
                variant="brand"
                appearance="outlined"
                onClick={() => setNewDialogOpen(true)}
              >
                <FolderPlus slot="start" className="w-3.5 h-3.5" />
                Novo
              </wa-button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {loading ? (
                <div className="space-y-2 p-1">
                  {[1, 2, 3].map((n) => (
                    <wa-skeleton key={n} effect="pulse" className="h-10 w-full rounded-lg" />
                  ))}
                </div>
              ) : (
                diagrams.map((d) => {
                  const active = d.id === activeId;
                  return (
                    <div
                      key={d.id}
                      onClick={() => openDiagramById(d.id)}
                      className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition-colors ${
                        active
                          ? "bg-[var(--brand-soft)] dark:bg-slate-800 text-[var(--brand-text)] font-semibold"
                          : "hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs truncate">{d.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {DIAGRAM_KIND_LABELS[d.kind] ?? d.kind} · {d.nodeCount} nós
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteDiagram(d.id);
                        }}
                        title="Excluir diagrama"
                        className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Canvas ReactFlow */}
        <div ref={canvasWrapRef} className="flex-1 relative min-w-0 h-full">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            connectionMode={ConnectionMode.Loose}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStop={() => setDirty(true)}
            onNodesDelete={() => setDirty(true)}
            onEdgesDelete={() => setDirty(true)}
            onConnect={onConnect}
            onNodeClick={(_, node) => {
              setSelectedNodeId(node.id);
              setSelectedEdgeId(null);
            }}
            onEdgeClick={(_, edge) => {
              setSelectedEdgeId(edge.id);
              setSelectedNodeId(null);
            }}
            onPaneClick={() => {
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
            }}
            fitView
            deleteKeyCode={["Backspace", "Delete"]}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={18}
              size={1.2}
              color={ctx.theme === "dark" ? "#334155" : "#cbd5e1"}
            />
            <Controls />
            <MiniMap
              pannable
              zoomable
              className="!bg-white/90 dark:!bg-slate-900/90 !border !border-slate-200 dark:!border-slate-700 !rounded-lg"
            />
            {nodes.length === 0 && !loading && (
              <Panel position="top-center">
                <div className="mt-8 px-4 py-3 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-sm text-center space-y-2">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Canvas vazio. Adicione uma <strong>Tabela</strong>,{" "}
                    <strong>Mapa Mental</strong>, <strong>Arquitetura</strong> ou{" "}
                    <strong>Nota</strong> pela barra superior.
                  </p>
                </div>
              </Panel>
            )}
          </ReactFlow>
        </div>

        <InspectorPanel
          selectedNode={selectedNode}
          selectedEdge={selectedEdge}
          onUpdateNodeData={handleUpdateNodeData}
          onDeleteNode={handleDeleteNode}
          onUpdateEdge={handleUpdateEdge}
          onDeleteEdge={handleDeleteEdge}
          onClose={() => {
            setSelectedNodeId(null);
            setSelectedEdgeId(null);
          }}
        />
      </div>

      <NewDiagramDialog
        open={newDialogOpen}
        onClose={() => setNewDialogOpen(false)}
        onCreate={handleCreateDiagram}
      />

      <SqlExportDialog
        open={sqlDialogOpen}
        sql={generatedSql}
        onClose={() => setSqlDialogOpen(false)}
        onCopy={async () => {
          await navigator.clipboard.writeText(generatedSql);
          ctx.notify("SQL copiado para a área de transferência", "success");
        }}
      />
    </div>
  );
}

function DiagramStudioPlugin({ ctx }: { ctx: PluginContext }) {
  return (
    <ReactFlowProvider>
      <DiagramStudioInner ctx={ctx} />
    </ReactFlowProvider>
  );
}

const plugin: PluginModule = {
  manifest: {
    id: "diagram-studio",
    name: "Estúdio de Diagramas",
    description:
      "Crie mapas mentais, diagramas de banco de dados (ERD) e arquiteturas de sistemas com ReactFlow.",
    version: "1.0.0",
    testedForVersion: "1.1.2",
    category: "Arquitetura",
    icon: "cpu",
    accent: "cyan",
    sortOrder: 35,
  },
  Component: DiagramStudioPlugin,
};

export default plugin;
