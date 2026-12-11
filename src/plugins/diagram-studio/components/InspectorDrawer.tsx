import { Plus, Trash2, X } from "lucide-react";
import { uid } from "../templates";
import {
  NODE_COLOR_STYLES,
  type ArchComponentKind,
  type ArchNodeData,
  type EdgeCurveStyle,
  type MindmapNodeData,
  type NodeAccentColor,
  type NoteNodeData,
  type StudioEdge,
  type StudioEdgeData,
  type StudioNode,
  type TableColumn,
  type TableNodeData,
} from "../types";

interface InspectorPanelProps {
  selectedNode: StudioNode | null;
  selectedEdge: StudioEdge | null;
  onUpdateNodeData: (nodeId: string, patch: Record<string, unknown>) => void;
  onDeleteNode: (nodeId: string) => void;
  onUpdateEdge: (edgeId: string, patch: Partial<StudioEdgeData>) => void;
  onDeleteEdge: (edgeId: string) => void;
  onClose: () => void;
}

const COLOR_OPTIONS = Object.entries(NODE_COLOR_STYLES) as [
  NodeAccentColor,
  (typeof NODE_COLOR_STYLES)[NodeAccentColor],
][];

const SQL_TYPES = [
  "UUID",
  "INTEGER",
  "BIGINT",
  "TEXT",
  "VARCHAR(120)",
  "BOOLEAN",
  "TIMESTAMP",
  "DECIMAL(10,2)",
  "JSONB",
];

export function InspectorPanel({
  selectedNode,
  selectedEdge,
  onUpdateNodeData,
  onDeleteNode,
  onUpdateEdge,
  onDeleteEdge,
  onClose,
}: InspectorPanelProps) {
  if (!selectedNode && !selectedEdge) return null;

  return (
    <aside className="w-80 shrink-0 border-l border-slate-200 dark:border-night-line bg-white dark:bg-night-card flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-night-line flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          {selectedNode ? "Propriedades do Nó" : "Propriedades da Conexão"}
        </span>
        <wa-button
          size="s"
          appearance="plain"
          variant="neutral"
          onClick={onClose}
          aria-label="Fechar inspetor"
        >
          <X className="w-4 h-4" />
        </wa-button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {selectedNode && (
          <div key={selectedNode.id} className="space-y-4">
            <wa-input
              label={selectedNode.type === "tableNode" ? "Nome da Tabela" : "Título"}
              size="s"
              value={String(selectedNode.data.label ?? "")}
              onInput={(e: Event) => {
                const target = e.target as HTMLInputElement;
                onUpdateNodeData(selectedNode.id, { label: target.value });
              }}
            />

            <div>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Cor de Destaque
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COLOR_OPTIONS.map(([key, style]) => {
                  const active = (selectedNode.data.color ?? "blue") === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onUpdateNodeData(selectedNode.id, { color: key })}
                      title={style.label}
                      className={`w-6 h-6 rounded-full ${style.dot} transition-transform cursor-pointer ${
                        active
                          ? "ring-2 ring-offset-2 ring-slate-800 dark:ring-white dark:ring-offset-slate-900 scale-110"
                          : "opacity-80 hover:opacity-100"
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {selectedNode.type === "tableNode" && (
              <TableColumnsEditor
                nodeId={selectedNode.id}
                data={selectedNode.data as TableNodeData}
                onUpdateNodeData={onUpdateNodeData}
              />
            )}

            {selectedNode.type === "mindmapNode" && (
              <>
                <wa-input
                  label="Subtítulo / Detalhe"
                  size="s"
                  value={(selectedNode.data as MindmapNodeData).subtitle ?? ""}
                  onInput={(e: Event) => {
                    const target = e.target as HTMLInputElement;
                    onUpdateNodeData(selectedNode.id, { subtitle: target.value });
                  }}
                />
                <wa-select
                  label="Nível do Tópico"
                  size="s"
                  value={(selectedNode.data as MindmapNodeData).level ?? "branch"}
                  onChange={(e: Event) => {
                    const target = e.target as HTMLSelectElement;
                    onUpdateNodeData(selectedNode.id, { level: target.value });
                  }}
                >
                  <wa-option value="root">Raiz (Central)</wa-option>
                  <wa-option value="branch">Ramo Principal</wa-option>
                  <wa-option value="leaf">Folha / Detalhe</wa-option>
                </wa-select>
              </>
            )}

            {selectedNode.type === "archNode" && (
              <>
                <wa-select
                  label="Tipo de Componente"
                  size="s"
                  value={(selectedNode.data as ArchNodeData).kind ?? "service"}
                  onChange={(e: Event) => {
                    const target = e.target as HTMLSelectElement;
                    onUpdateNodeData(selectedNode.id, {
                      kind: target.value as ArchComponentKind,
                    });
                  }}
                >
                  <wa-option value="actor">Usuário / Ator</wa-option>
                  <wa-option value="layer">Camada / Bloco (MVC)</wa-option>
                  <wa-option value="database">Banco de Dados (Cilindro)</wa-option>
                  <wa-option value="client">Cliente / App</wa-option>
                  <wa-option value="gateway">API / Gateway</wa-option>
                  <wa-option value="service">Microsserviço</wa-option>
                  <wa-option value="queue">Fila / Worker</wa-option>
                  <wa-option value="cloud">Cloud / Storage</wa-option>
                  <wa-option value="external">Serviço Externo</wa-option>
                </wa-select>

                <wa-input
                  label="Tecnologia / Stack"
                  size="s"
                  placeholder="Ex: Axum, PostgreSQL, Redis"
                  value={(selectedNode.data as ArchNodeData).tech ?? ""}
                  onInput={(e: Event) => {
                    const target = e.target as HTMLInputElement;
                    onUpdateNodeData(selectedNode.id, { tech: target.value });
                  }}
                />

                <wa-textarea
                  label="Descrição"
                  size="s"
                  rows={3}
                  value={(selectedNode.data as ArchNodeData).description ?? ""}
                  onInput={(e: Event) => {
                    const target = e.target as HTMLTextAreaElement;
                    onUpdateNodeData(selectedNode.id, { description: target.value });
                  }}
                />
              </>
            )}

            {selectedNode.type === "noteNode" && (
              <wa-textarea
                label="Conteúdo da Nota"
                size="s"
                rows={5}
                value={(selectedNode.data as NoteNodeData).content ?? ""}
                onInput={(e: Event) => {
                  const target = e.target as HTMLTextAreaElement;
                  onUpdateNodeData(selectedNode.id, { content: target.value });
                }}
              />
            )}

            <wa-divider />

            <wa-button
              size="s"
              variant="danger"
              appearance="outlined"
              className="w-full"
              onClick={() => onDeleteNode(selectedNode.id)}
            >
              <Trash2 slot="start" className="w-3.5 h-3.5" />
              Remover Nó
            </wa-button>
          </div>
        )}

        {selectedEdge && (
          <div key={selectedEdge.id} className="space-y-4">
            <wa-input
              label="Rótulo da Conexão"
              size="s"
              placeholder="Ex: possui, HTTP/REST, publica"
              value={selectedEdge.data?.label ?? ""}
              onInput={(e: Event) => {
                const target = e.target as HTMLInputElement;
                onUpdateEdge(selectedEdge.id, { label: target.value });
              }}
            />

            <wa-select
              label="Cardinalidade (ERD)"
              size="s"
              value={selectedEdge.data?.cardinality ?? ""}
              onChange={(e: Event) => {
                const target = e.target as HTMLSelectElement;
                onUpdateEdge(selectedEdge.id, {
                  cardinality: target.value as StudioEdgeData["cardinality"],
                });
              }}
            >
              <wa-option value="">Nenhuma</wa-option>
              <wa-option value="1:1">1 : 1</wa-option>
              <wa-option value="1:N">1 : N</wa-option>
              <wa-option value="N:1">N : 1</wa-option>
              <wa-option value="N:M">N : M</wa-option>
            </wa-select>

            <wa-select
              label="Estilo da Linha"
              size="s"
              value={selectedEdge.data?.curve ?? "smoothstep"}
              onChange={(e: Event) => {
                const target = e.target as HTMLSelectElement;
                onUpdateEdge(selectedEdge.id, {
                  curve: target.value as EdgeCurveStyle,
                });
              }}
            >
              <wa-option value="smoothstep">Ortogonal Suave</wa-option>
              <wa-option value="default">Curva Bezier</wa-option>
              <wa-option value="straight">Linha Reta</wa-option>
            </wa-select>

            <div className="flex flex-col gap-2 pt-1">
              <wa-switch
                checked={Boolean(selectedEdge.data?.directed ?? true)}
                onChange={(e: Event) => {
                  const target = e.target as HTMLInputElement;
                  onUpdateEdge(selectedEdge.id, { directed: target.checked });
                }}
              >
                Seta direcional
              </wa-switch>

              <wa-switch
                checked={Boolean(selectedEdge.data?.bidirectional)}
                onChange={(e: Event) => {
                  const target = e.target as HTMLInputElement;
                  onUpdateEdge(selectedEdge.id, { bidirectional: target.checked });
                }}
              >
                Seta bidirecional (↔)
              </wa-switch>

              <wa-switch
                checked={Boolean(selectedEdge.data?.animated)}
                onChange={(e: Event) => {
                  const target = e.target as HTMLInputElement;
                  onUpdateEdge(selectedEdge.id, { animated: target.checked });
                }}
              >
                Fluxo animado
              </wa-switch>
            </div>

            <wa-divider />

            <wa-button
              size="s"
              variant="danger"
              appearance="outlined"
              className="w-full"
              onClick={() => onDeleteEdge(selectedEdge.id)}
            >
              <Trash2 slot="start" className="w-3.5 h-3.5" />
              Remover Conexão
            </wa-button>
          </div>
        )}
      </div>
    </aside>
  );
}

function TableColumnsEditor({
  nodeId,
  data,
  onUpdateNodeData,
}: {
  nodeId: string;
  data: TableNodeData;
  onUpdateNodeData: (nodeId: string, patch: Record<string, unknown>) => void;
}) {
  const columns = data.columns ?? [];

  const updateColumns = (next: TableColumn[]) => {
    onUpdateNodeData(nodeId, { columns: next });
  };

  const addColumn = () => {
    updateColumns([
      ...columns,
      {
        id: uid("col"),
        name: `coluna_${columns.length + 1}`,
        type: "VARCHAR(120)",
      },
    ]);
  };

  const updateCol = (colId: string, patch: Partial<TableColumn>) => {
    updateColumns(columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)));
  };

  const removeCol = (colId: string) => {
    updateColumns(columns.filter((c) => c.id !== colId));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Colunas ({columns.length})
        </span>
        <wa-button size="s" variant="brand" appearance="outlined" onClick={addColumn}>
          <Plus slot="start" className="w-3.5 h-3.5" />
          Coluna
        </wa-button>
      </div>

      <div className="space-y-2">
        {columns.map((col) => (
          <div
            key={col.id}
            className="p-2.5 rounded-lg border border-slate-200 dark:border-night-line bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={col.name}
                onChange={(e) => updateCol(col.id, { name: e.target.value })}
                placeholder="nome_coluna"
                className="flex-1 min-w-0 px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => removeCol(col.id)}
                title="Remover coluna"
                className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={SQL_TYPES.includes(col.type) ? col.type : "__custom"}
                onChange={(e) => {
                  if (e.target.value !== "__custom") {
                    updateCol(col.id, { type: e.target.value });
                  }
                }}
                className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
              >
                {SQL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                {!SQL_TYPES.includes(col.type) && (
                  <option value="__custom">{col.type}</option>
                )}
              </select>
            </div>

            <div className="flex items-center gap-2 text-[10px] font-mono">
              <label className="flex items-center gap-1 cursor-pointer text-amber-600 dark:text-amber-400">
                <input
                  type="checkbox"
                  checked={Boolean(col.isPrimary)}
                  onChange={(e) => updateCol(col.id, { isPrimary: e.target.checked })}
                />
                PK
              </label>
              <label className="flex items-center gap-1 cursor-pointer text-cyan-600 dark:text-cyan-400">
                <input
                  type="checkbox"
                  checked={Boolean(col.isForeign)}
                  onChange={(e) => updateCol(col.id, { isForeign: e.target.checked })}
                />
                FK
              </label>
              <label className="flex items-center gap-1 cursor-pointer text-slate-500 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={Boolean(col.isNullable)}
                  onChange={(e) => updateCol(col.id, { isNullable: e.target.checked })}
                />
                NULL
              </label>
              <label className="flex items-center gap-1 cursor-pointer text-slate-500 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={Boolean(col.isUnique)}
                  onChange={(e) => updateCol(col.id, { isUnique: e.target.checked })}
                />
                UQ
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
