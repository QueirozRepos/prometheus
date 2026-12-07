import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCheck,
  FolderOpen,
  Layers,
  Maximize2,
  Minimize2,
  Plus,
  Search,
} from "lucide-react";
import type { PluginContext, PluginModule } from "../../core/types";
import { createManagerApi } from "./api";
import { AttachTemplateModal } from "./components/AttachTemplateModal";
import { StatsTab } from "./components/StatsTab";
import { TaskCard, type DragState } from "./components/TaskCard";
import { TaskModal } from "./components/TaskModal";
import { TemplateModal } from "./components/TemplateModal";
import { TemplatesTab } from "./components/TemplatesTab";
import {
  countCompletedItems,
  isItemCompleted,
  matchesTaskFilter,
  type ChecklistItemNode,
  type ChecklistSummary,
  type ChecklistTemplate,
  type ManagerStatistics,
  type TaskNode,
  type TaskPayload,
  type TaskStatus,
  type TemplatePayload,
} from "./types";

type ActiveTab = "tasks" | "templates" | "stats";

const COLLAPSED_STORAGE_KEY = "prometheus:manager:collapsed_tasks";
const SHOW_COMPLETED_STORAGE_KEY = "prometheus:manager:show_completed";

function loadCollapsedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.map(String));
    }
  } catch {}
  return new Set();
}

function saveCollapsedSet(set: Set<string>) {
  try {
    localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

function updateTaskChecklistInTree(
  list: TaskNode[],
  taskId: string,
  checklist: ChecklistItemNode[],
  summary: ChecklistSummary
): TaskNode[] {
  return list.map((node) => {
    if (node.id === taskId) {
      return { ...node, checklist, checklistSummary: summary };
    }
    if (node.subtasks?.length) {
      return {
        ...node,
        subtasks: updateTaskChecklistInTree(node.subtasks, taskId, checklist, summary),
      };
    }
    return node;
  });
}

function GerenciadorProjetosPlugin({ ctx }: { ctx: PluginContext }) {
  const api = useMemo(() => createManagerApi(ctx.apiBaseUrl), [ctx.apiBaseUrl]);
  const notifyRef = useRef(ctx.notify);
  notifyRef.current = ctx.notify;

  const [activeTab, setActiveTab] = useState<ActiveTab>("tasks");
  const [tasks, setTasks] = useState<TaskNode[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [stats, setStats] = useState<ManagerStatistics | null>(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Filtros e estado da árvore
  const [searchQuery, setSearchQuery] = useState("");
  const [showCompleted, setShowCompleted] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SHOW_COMPLETED_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [collapsedSet, setCollapsedSet] = useState<Set<string>>(() => loadCollapsedSet());
  const [dragState, setDragState] = useState<DragState | null>(null);

  // Modais
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskNode | null>(null);
  const [parentForCreate, setParentForCreate] = useState<TaskNode | null>(null);

  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ChecklistTemplate | null>(null);

  const [attachModalOpen, setAttachModalOpen] = useState(false);
  const [attachTaskId, setAttachTaskId] = useState<string | null>(null);
  const [attachTemplateId, setAttachTemplateId] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [taskList, tplList, statsData] = await Promise.all([
        api.getTasks(),
        api.getTemplates(),
        api.getStatistics(),
      ]);
      setTasks(taskList);
      setTemplates(tplList);
      setStats(statsData);
      setConnectionError(null);
    } catch (err) {
      setConnectionError(
        err instanceof Error ? err.message : "Erro ao conectar ao servidor local."
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  const refreshStatsOnly = useCallback(async () => {
    try {
      const s = await api.getStatistics();
      setStats(s);
    } catch {}
  }, [api]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleToggleShowCompleted = (checked: boolean) => {
    setShowCompleted(checked);
    try {
      sessionStorage.setItem(SHOW_COMPLETED_STORAGE_KEY, String(checked));
    } catch {}
  };

  const handleToggleCollapse = (taskId: string) => {
    setCollapsedSet((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      saveCollapsedSet(next);
      return next;
    });
  };

  const handleCollapseAll = () => {
    const next = new Set<string>();
    const collect = (list: TaskNode[]) => {
      for (const item of list) {
        next.add(item.id);
        if (item.subtasks?.length) collect(item.subtasks);
      }
    };
    collect(tasks);
    setCollapsedSet(next);
    saveCollapsedSet(next);
  };

  const handleExpandAll = () => {
    const next = new Set<string>();
    setCollapsedSet(next);
    saveCollapsedSet(next);
  };

  // ============================================================
  // AÇÕES DE PROJETOS E TAREFAS
  // ============================================================

  const handleSaveTask = async (payload: TaskPayload) => {
    try {
      await api.saveTask(payload);
      if (payload.parentId) {
        setCollapsedSet((prev) => {
          const next = new Set(prev);
          next.delete(payload.parentId!);
          saveCollapsedSet(next);
          return next;
        });
      }
      await refreshAll();
      notifyRef.current(
        payload.id ? "Item atualizado com sucesso!" : "Item criado com sucesso!",
        "success"
      );
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao salvar item.",
        "error"
      );
      throw err;
    }
  };

  const handleDeleteTask = async (task: TaskNode) => {
    if (
      !window.confirm(
        `Deseja excluir "${task.title}" e todos os seus itens e checklists relacionados?`
      )
    ) {
      return;
    }
    try {
      await api.deleteTask(task.id);
      setCollapsedSet((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        saveCollapsedSet(next);
        return next;
      });
      await refreshAll();
      notifyRef.current(`"${task.title}" excluído.`, "info");
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao excluir item.",
        "error"
      );
    }
  };

  const handleDuplicateTask = async (task: TaskNode) => {
    const label = task.isProject ? "o projeto" : task.parentId ? "a subtarefa" : "a tarefa";
    if (
      !window.confirm(
        `Deseja duplicar ${label} "${task.title}" e todos os seus passos e subtarefas?`
      )
    ) {
      return;
    }
    try {
      await api.duplicateTask(task.id);
      await refreshAll();
      notifyRef.current(`"${task.title}" duplicado com sucesso!`, "success");
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao duplicar item.",
        "error"
      );
    }
  };

  const handleMoveTask = async (taskId: string, direction: "up" | "down") => {
    try {
      const res = await api.moveTask(taskId, direction);
      if (res?.moved) {
        await refreshAll();
      }
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao mover item.",
        "error"
      );
    }
  };

  const handleDropReorder = async (
    draggedId: string,
    targetId: string,
    position: "above" | "below",
    siblings: TaskNode[]
  ) => {
    const ids = siblings.map((s) => s.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

    const reordered = [...ids];
    reordered.splice(fromIdx, 1);
    const newTargetIdx = reordered.indexOf(targetId);
    const insertAt = position === "above" ? newTargetIdx : newTargetIdx + 1;
    reordered.splice(insertAt, 0, draggedId);

    try {
      await api.reorderTasks(reordered.map((id, orderIndex) => ({ id, orderIndex })));
      await refreshAll();
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao reordenar itens.",
        "error"
      );
    }
  };

  const handleQuickStatusChange = async (taskId: string, nextStatus: TaskStatus) => {
    try {
      await api.saveTask({ id: taskId, title: "", status: nextStatus });
      await refreshAll();
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao atualizar status.",
        "error"
      );
    }
  };

  // ============================================================
  // AÇÕES DE CHECKLIST DA TAREFA
  // ============================================================

  const handleAddChecklistStep = async (
    taskId: string,
    title: string,
    parentItemId: string | null = null
  ) => {
    try {
      const res = await api.addChecklistItem(taskId, title, parentItemId);
      setTasks((prev) =>
        updateTaskChecklistInTree(prev, taskId, res.checklist, res.summary)
      );
      refreshStatsOnly();
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao adicionar passo.",
        "error"
      );
    }
  };

  const handleToggleChecklistItem = async (
    taskId: string,
    itemId: string,
    isCompleted: boolean
  ) => {
    try {
      const res = await api.toggleChecklistItem(itemId, isCompleted);
      setTasks((prev) =>
        updateTaskChecklistInTree(prev, taskId, res.checklist, res.summary)
      );
      refreshStatsOnly();
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao atualizar passo.",
        "error"
      );
    }
  };

  const handleRenameChecklistItem = async (
    taskId: string,
    itemId: string,
    newTitle: string
  ) => {
    try {
      const res = await api.updateChecklistItem(itemId, { title: newTitle });
      setTasks((prev) =>
        updateTaskChecklistInTree(prev, taskId, res.checklist, res.summary)
      );
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao renomear passo.",
        "error"
      );
    }
  };

  const handleDeleteChecklistItem = async (taskId: string, itemId: string) => {
    try {
      const res = await api.deleteChecklistItem(itemId);
      setTasks((prev) =>
        updateTaskChecklistInTree(prev, taskId, res.checklist, res.summary)
      );
      refreshStatsOnly();
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao remover passo.",
        "error"
      );
    }
  };

  const handleClearChecklist = async (taskId: string) => {
    try {
      const res = await api.clearTaskChecklist(taskId);
      setTasks((prev) =>
        updateTaskChecklistInTree(prev, taskId, res.checklist, res.summary)
      );
      refreshStatsOnly();
      notifyRef.current("Checklist removido.", "info");
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao limpar checklist.",
        "error"
      );
    }
  };

  // ============================================================
  // AÇÕES DE TEMPLATES DE CHECKLIST
  // ============================================================

  const handleSaveTemplate = async (payload: TemplatePayload) => {
    try {
      await api.saveTemplate(payload);
      await refreshAll();
      notifyRef.current(
        payload.id ? "Template atualizado com sucesso!" : "Template criado com sucesso!",
        "success"
      );
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao salvar template.",
        "error"
      );
      throw err;
    }
  };

  const handleDeleteTemplate = async (tpl: ChecklistTemplate) => {
    if (!window.confirm(`Deseja realmente excluir o template "${tpl.title}"?`)) return;
    try {
      await api.deleteTemplate(tpl.id);
      await refreshAll();
      notifyRef.current(`Template "${tpl.title}" excluído.`, "info");
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao excluir template.",
        "error"
      );
    }
  };

  const handleAttachTemplate = async (
    taskId: string,
    templateId: string,
    replaceExisting: boolean
  ) => {
    try {
      await api.attachTemplateToTask(taskId, templateId, replaceExisting);
      await refreshAll();
      notifyRef.current("Modelo de checklist atrelado com sucesso!", "success");
    } catch (err) {
      notifyRef.current(
        err instanceof Error ? err.message : "Erro ao atrelar modelo.",
        "error"
      );
      throw err;
    }
  };

  // ============================================================
  // FILTRAGEM DA ÁRVORE
  // ============================================================

  const isFiltered = Boolean(searchQuery.trim());
  const completedCount = useMemo(() => countCompletedItems(tasks), [tasks]);

  const visibleRootTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (!showCompleted && isItemCompleted(task)) return false;
      if (isFiltered && !matchesTaskFilter(task, searchQuery, showCompleted)) return false;
      return true;
    });
  }, [tasks, showCompleted, isFiltered, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Barra superior: Abas + Atualizar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <wa-button
            size="s"
            variant={activeTab === "tasks" ? "brand" : "neutral"}
            appearance={activeTab === "tasks" ? "filled" : "outlined"}
            onClick={() => setActiveTab("tasks")}
          >
            <wa-icon slot="start" name="list-check" />
            Tarefas
          </wa-button>
          <wa-button
            size="s"
            variant={activeTab === "templates" ? "brand" : "neutral"}
            appearance={activeTab === "templates" ? "filled" : "outlined"}
            onClick={() => setActiveTab("templates")}
          >
            <wa-icon slot="start" name="layer-group" />
            Templates de Checklist
            {templates.length > 0 && (
              <wa-tag slot="end" size="s" variant={activeTab === "templates" ? "neutral" : "brand"}>
                {templates.length}
              </wa-tag>
            )}
          </wa-button>
          <wa-button
            size="s"
            variant={activeTab === "stats" ? "brand" : "neutral"}
            appearance={activeTab === "stats" ? "filled" : "outlined"}
            onClick={() => setActiveTab("stats")}
          >
            <wa-icon slot="start" name="chart-pie" />
            Estatísticas
          </wa-button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <wa-button
            size="s"
            variant="neutral"
            appearance="outlined"
            loading={loading}
            onClick={refreshAll}
            title="Recarregar dados do SQLite local"
          >
            <wa-icon slot="start" name="arrows-rotate" />
            Atualizar
          </wa-button>
        </div>
      </div>

      {/* Banner de erro de conexão */}
      {connectionError && (
        <wa-callout variant="danger" size="s">
          <wa-icon slot="icon" name="triangle-exclamation" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full text-xs font-medium">
            <span>{connectionError}</span>
            <wa-button size="s" variant="danger" onClick={refreshAll}>
              Tentar novamente
            </wa-button>
          </div>
        </wa-callout>
      )}

      {/* ABA: TAREFAS */}
      {activeTab === "tasks" && (
        <div className="space-y-4">
          <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-4 flex flex-col lg:flex-row justify-between items-center gap-3">
            <div className="flex items-center gap-3 w-full lg:w-auto flex-wrap">
              <div className="relative flex-1 sm:flex-none sm:w-72">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar projetos, tarefas ou checklists..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                />
              </div>

              <label
                className="inline-flex items-center gap-2 px-3 py-2 bg-slate-50 dark:bg-night-card2 border border-slate-300 dark:border-night-line rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-night-bg transition select-none"
                title="Marque para exibir projetos, tarefas e subtarefas já finalizadas"
              >
                <input
                  type="checkbox"
                  checked={showCompleted}
                  onChange={(e) => handleToggleShowCompleted(e.target.checked)}
                  className="w-3.5 h-3.5 accent-brand cursor-pointer"
                />
                <span>Mostrar finalizados</span>
                {completedCount > 0 && (
                  <span className="text-[10px] bg-slate-200 dark:bg-night-line text-slate-600 dark:text-slate-200 px-1.5 py-0.5 rounded-full font-bold">
                    {completedCount}
                  </span>
                )}
              </label>
            </div>

            <div className="flex items-center gap-2 w-full lg:w-auto flex-wrap sm:flex-nowrap justify-end">
              <div className="inline-flex bg-slate-100 dark:bg-night-card2 border border-slate-300 dark:border-night-line rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-brand dark:hover:text-white rounded transition flex items-center gap-1 cursor-pointer"
                  title="Recolher todos os projetos e tarefas"
                >
                  <Minimize2 className="w-3 h-3" /> Recolher
                </button>
                <span className="text-slate-300 dark:text-slate-600 self-center">|</span>
                <button
                  type="button"
                  onClick={handleExpandAll}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-brand dark:hover:text-white rounded transition flex items-center gap-1 cursor-pointer"
                  title="Expandir todos os projetos e tarefas"
                >
                  <Maximize2 className="w-3 h-3" /> Expandir
                </button>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab("templates")}
                className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-night-card2 border border-slate-300 dark:border-night-line text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-night-bg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-brand" /> Modelos
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingTask(null);
                  setParentForCreate(null);
                  setTaskModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-lg prometheus-btn-primary text-xs font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plus className="w-4 h-4" /> Novo Projeto / Tarefa
              </button>
            </div>
          </div>

          {/* Lista hierárquica */}
          {loading ? (
            <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-10 text-center text-xs text-slate-400">
              Carregando projetos e tarefas do SQLite local...
            </div>
          ) : tasks.length === 0 ? (
            <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-10 text-center space-y-2">
              <FolderOpen className="w-10 h-10 text-slate-400 mx-auto opacity-70" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Nenhum projeto ou tarefa cadastrada.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Clique em <strong>Novo Projeto / Tarefa</strong> acima para começar a organizar suas entregas.
              </p>
            </div>
          ) : visibleRootTasks.length === 0 ? (
            <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-10 text-center space-y-2">
              {!showCompleted && !isFiltered ? (
                <>
                  <CheckCheck className="w-10 h-10 text-emerald-500 mx-auto" />
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    Nenhum item pendente!
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Todos os projetos e tarefas foram finalizados. Marque{" "}
                    <strong>"Mostrar finalizados"</strong> para visualizá-los.
                  </p>
                </>
              ) : (
                <>
                  <FolderOpen className="w-10 h-10 text-slate-400 mx-auto opacity-70" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    Nenhum item encontrado para "{searchQuery}".
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {visibleRootTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  siblings={tasks}
                  isFiltered={isFiltered}
                  searchQuery={searchQuery}
                  showCompleted={showCompleted}
                  collapsedSet={collapsedSet}
                  dragState={dragState}
                  onSetDragState={setDragState}
                  onToggleCollapse={handleToggleCollapse}
                  onMove={handleMoveTask}
                  onDropReorder={handleDropReorder}
                  onEdit={(t) => {
                    setEditingTask(t);
                    setParentForCreate(null);
                    setTaskModalOpen(true);
                  }}
                  onDuplicate={handleDuplicateTask}
                  onDelete={handleDeleteTask}
                  onAddSubtask={(parent) => {
                    setEditingTask(null);
                    setParentForCreate(parent);
                    setTaskModalOpen(true);
                  }}
                  onQuickStatusChange={handleQuickStatusChange}
                  onAddChecklistStep={handleAddChecklistStep}
                  onToggleChecklistItem={handleToggleChecklistItem}
                  onRenameChecklistItem={handleRenameChecklistItem}
                  onDeleteChecklistItem={handleDeleteChecklistItem}
                  onClearChecklist={handleClearChecklist}
                  onRequestAttachTemplate={(tid) => {
                    setAttachTaskId(tid);
                    setAttachTemplateId(null);
                    setAttachModalOpen(true);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ABA: TEMPLATES */}
      {activeTab === "templates" && (
        <TemplatesTab
          templates={templates}
          onCreate={() => {
            setEditingTemplate(null);
            setTemplateModalOpen(true);
          }}
          onEdit={(tpl) => {
            setEditingTemplate(tpl);
            setTemplateModalOpen(true);
          }}
          onDelete={handleDeleteTemplate}
          onAttach={(tplId) => {
            setAttachTemplateId(tplId);
            setAttachTaskId(null);
            setAttachModalOpen(true);
          }}
        />
      )}

      {/* ABA: ESTATÍSTICAS */}
      {activeTab === "stats" && <StatsTab stats={stats} tasks={tasks} />}

      {/* MODAIS */}
      <TaskModal
        open={taskModalOpen}
        editingTask={editingTask}
        parentTask={parentForCreate}
        templates={templates}
        onClose={() => setTaskModalOpen(false)}
        onSave={handleSaveTask}
      />

      <TemplateModal
        open={templateModalOpen}
        editingTemplate={editingTemplate}
        onClose={() => setTemplateModalOpen(false)}
        onSave={handleSaveTemplate}
      />

      <AttachTemplateModal
        open={attachModalOpen}
        tasks={tasks}
        templates={templates}
        preselectedTaskId={attachTaskId}
        preselectedTemplateId={attachTemplateId}
        onClose={() => setAttachModalOpen(false)}
        onAttach={handleAttachTemplate}
      />
    </div>
  );
}

const plugin: PluginModule = {
  manifest: {
    id: "gerenciador-projetos",
    name: "Gerenciador de Projetos",
    description:
      "Projetos e tarefas hierárquicas com checklists passo a passo, subchecklists, templates reutilizáveis, drag & drop e estatísticas.",
    version: "1.0.0",
    testedForVersion: "1.0.0",
    category: "Gestão",
    icon: "folder-kanban",
    accent: "emerald",
    sortOrder: 20,
    pinned: true,
  },
  Component: GerenciadorProjetosPlugin,
};

export default plugin;
