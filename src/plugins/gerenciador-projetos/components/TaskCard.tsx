import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Copy,
  Folder,
  GitBranch,
  GripVertical,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import {
  STATUS_META,
  isItemCompleted,
  matchesTaskFilter,
  type TaskNode,
  type TaskStatus,
} from "../types";
import { ChecklistSection } from "./ChecklistSection";

export interface DragState {
  id: string;
  parentId: string | null;
}

interface TaskCardProps {
  task: TaskNode;
  siblings: TaskNode[];
  isSubtask?: boolean;
  isFiltered: boolean;
  searchQuery: string;
  showCompleted: boolean;
  collapsedSet: Set<string>;
  dragState: DragState | null;
  onSetDragState: (state: DragState | null) => void;
  onToggleCollapse: (taskId: string) => void;
  onMove: (taskId: string, direction: "up" | "down") => Promise<void>;
  onDropReorder: (
    draggedId: string,
    targetId: string,
    position: "above" | "below",
    siblings: TaskNode[]
  ) => Promise<void>;
  onEdit: (task: TaskNode) => void;
  onDuplicate: (task: TaskNode) => Promise<void>;
  onDelete: (task: TaskNode) => Promise<void>;
  onAddSubtask: (parentTask: TaskNode) => void;
  onQuickStatusChange: (taskId: string, nextStatus: TaskStatus) => Promise<void>;
  onAddChecklistStep: (
    taskId: string,
    title: string,
    parentItemId?: string | null
  ) => Promise<void>;
  onToggleChecklistItem: (
    taskId: string,
    itemId: string,
    isCompleted: boolean
  ) => Promise<void>;
  onRenameChecklistItem: (
    taskId: string,
    itemId: string,
    newTitle: string
  ) => Promise<void>;
  onDeleteChecklistItem: (taskId: string, itemId: string) => Promise<void>;
  onClearChecklist: (taskId: string) => Promise<void>;
  onRequestAttachTemplate: (taskId: string) => void;
}

export function TaskCard({
  task,
  siblings,
  isSubtask = false,
  isFiltered,
  searchQuery,
  showCompleted,
  collapsedSet,
  dragState,
  onSetDragState,
  onToggleCollapse,
  onMove,
  onDropReorder,
  onEdit,
  onDuplicate,
  onDelete,
  onAddSubtask,
  onQuickStatusChange,
  onAddChecklistStep,
  onToggleChecklistItem,
  onRenameChecklistItem,
  onDeleteChecklistItem,
  onClearChecklist,
  onRequestAttachTemplate,
}: TaskCardProps) {
  const [canDrag, setCanDrag] = useState(false);
  const [dropPosition, setDropPosition] = useState<"above" | "below" | null>(null);
  const [focusQuickAddSignal, setFocusQuickAddSignal] = useState(0);

  const isCollapsed = isFiltered ? false : collapsedSet.has(task.id);
  const isDone = isItemCompleted(task);
  const borderColor = task.color || "#6366f1";

  const statusKey: TaskStatus = (task.status as TaskStatus) || "nao-comeocou";
  const statusInfo = STATUS_META[statusKey] || STATUS_META["nao-comeocou"];

  const hasChecklist = (task.checklist?.length || 0) > 0;
  const summary = task.checklistSummary || { total: 0, completed: 0, percent: 0 };

  const allSubtasks = task.subtasks || [];
  const visibleSubtasks = allSubtasks.filter((sub) => {
    if (!showCompleted && isItemCompleted(sub)) return false;
    if (isFiltered && !matchesTaskFilter(sub, searchQuery, showCompleted)) return false;
    return true;
  });

  const totalSubs = allSubtasks.length;
  const visibleSubsCount = showCompleted
    ? totalSubs
    : allSubtasks.filter((s) => !isItemCompleted(s)).length;
  const hiddenSubsCount = totalSubs - visibleSubsCount;

  const isDraggingThis = dragState?.id === task.id;
  const isSameSiblingGroup =
    dragState !== null &&
    dragState.id !== task.id &&
    (dragState.parentId || "") === (task.parentId || "");

  const handleShortcutChecklist = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCollapsed) {
      onToggleCollapse(task.id);
    }
    setFocusQuickAddSignal((n) => n + 1);
  };

  return (
    <div
      draggable={!isFiltered && canDrag}
      onDragStart={(e) => {
        if (isFiltered || !canDrag) {
          e.preventDefault();
          return;
        }
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", task.id);
        onSetDragState({ id: task.id, parentId: task.parentId });
      }}
      onDragEnd={(e) => {
        e.stopPropagation();
        setCanDrag(false);
        setDropPosition(null);
        onSetDragState(null);
      }}
      onDragOver={(e) => {
        if (!isSameSiblingGroup) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        const rect = e.currentTarget.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        setDropPosition(e.clientY < mid ? "above" : "below");
      }}
      onDragLeave={(e) => {
        e.stopPropagation();
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDropPosition(null);
        }
      }}
      onDrop={async (e) => {
        if (!isSameSiblingGroup || !dragState) return;
        e.preventDefault();
        e.stopPropagation();
        const pos = dropPosition || "below";
        setDropPosition(null);
        onSetDragState(null);
        await onDropReorder(dragState.id, task.id, pos, siblings);
      }}
      className={`prometheus-surface transition-all ${
        isSubtask
          ? "rounded-lg bg-slate-50/80 dark:bg-night-card2/75 border border-slate-200 dark:border-night-line"
          : "rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line shadow-xs"
      } ${isCollapsed ? (isSubtask ? "px-2.5 sm:px-3 py-2" : "px-3 sm:px-4 py-2") : isSubtask ? "p-2.5 sm:p-3" : "p-3 sm:p-4"} ${
        isDraggingThis ? "opacity-45 border-dashed border-brand" : ""
      } ${dropPosition === "above" ? "border-t-[3px] border-t-brand -translate-y-0.5" : ""} ${
        dropPosition === "below" ? "border-b-[3px] border-b-brand translate-y-0.5" : ""
      }`}
      style={{
        borderLeftWidth: "4px",
        borderLeftColor: borderColor,
      }}
    >
      {/* Linha principal (no celular: título em cima com largura total e ações abaixo) */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 min-h-8">
        <div className="flex items-start md:items-center gap-2 flex-1 min-w-0">
          {!isFiltered && (
            <div
              onMouseDown={() => setCanDrag(true)}
              onMouseUp={() => setCanDrag(false)}
              onMouseLeave={() => {
                if (!isDraggingThis) setCanDrag(false);
              }}
              className="flex items-center justify-center text-slate-400 hover:text-brand hover:bg-slate-100 dark:hover:bg-night-card2 rounded p-1 cursor-grab active:cursor-grabbing select-none shrink-0"
              title="Segure e arraste para reordenar"
            >
              <GripVertical className="w-4 h-4" />
            </div>
          )}

          <div
            onClick={() => onToggleCollapse(task.id)}
            className="flex items-start md:items-center gap-2 flex-1 min-w-0 cursor-pointer select-none flex-wrap md:flex-nowrap"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: borderColor }}
              />
              {task.isProject ? (
                <Folder className="w-4 h-4 shrink-0 text-slate-600 dark:text-slate-300" />
              ) : (
                <ListChecks className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
              )}

              <span
                className={`font-semibold text-sm break-words md:truncate ${
                  isDone
                    ? "line-through text-slate-400 dark:text-slate-500"
                    : "text-slate-800 dark:text-slate-100"
                }`}
                title={task.title}
              >
                {task.title}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {task.isProject && (
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded prometheus-btn-primary shrink-0">
                  Projeto
                </span>
              )}

              {totalSubs > 0 && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-night-card2 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-night-line shrink-0"
                  title={
                    showCompleted
                      ? `${totalSubs} item(ns) aninhado(s)`
                      : `${visibleSubsCount} ativo(s)${hiddenSubsCount > 0 ? ` (${hiddenSubsCount} finalizado(s) oculto(s))` : ""}`
                  }
                >
                  <GitBranch className="w-2.5 h-2.5" />
                  {showCompleted
                    ? totalSubs
                    : hiddenSubsCount > 0
                      ? `${visibleSubsCount}/${totalSubs}`
                      : visibleSubsCount}
                </span>
              )}

              {hasChecklist && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-night-card2 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-night-line shrink-0"
                  title={`Checklist: ${summary.completed}/${summary.total} passos (${summary.percent}%)`}
                >
                  <ClipboardCheck className="w-2.5 h-2.5 text-brand" />
                  {summary.completed}/{summary.total}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Barra de ações */}
        <div className="flex items-center gap-1.5 md:gap-1 shrink-0 flex-wrap justify-start md:justify-end pt-1.5 md:pt-0 border-t border-slate-100/80 dark:border-night-line/60 md:border-0">
          {!isFiltered && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMove(task.id, "up");
                }}
                className="w-7 h-7 rounded-md bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-500 dark:text-slate-400 hover:bg-sky-600 hover:border-sky-600 hover:text-white flex items-center justify-center transition cursor-pointer"
                title="Mover para cima"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMove(task.id, "down");
                }}
                className="w-7 h-7 rounded-md bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-500 dark:text-slate-400 hover:bg-sky-600 hover:border-sky-600 hover:text-white flex items-center justify-center transition cursor-pointer"
                title="Mover para baixo"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleShortcutChecklist}
            className="w-7 h-7 rounded-md bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-500 dark:text-slate-400 hover:bg-brand hover:border-brand hover:text-white flex items-center justify-center transition cursor-pointer"
            title="Checklist (Adicionar ou Gerenciar)"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit(task);
            }}
            className="w-7 h-7 rounded-md bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-500 dark:text-slate-400 hover:bg-brand hover:border-brand hover:text-white flex items-center justify-center transition cursor-pointer"
            title="Editar"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate(task);
            }}
            className="w-7 h-7 rounded-md bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-500 dark:text-slate-400 hover:bg-violet-600 hover:border-violet-600 hover:text-white flex items-center justify-center transition cursor-pointer"
            title={
              task.isProject
                ? "Duplicar Projeto"
                : isSubtask
                  ? "Duplicar Subtarefa"
                  : "Duplicar Tarefa"
            }
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddSubtask(task);
            }}
            className="w-7 h-7 rounded-md bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-500 dark:text-slate-400 hover:bg-emerald-600 hover:border-emerald-600 hover:text-white flex items-center justify-center transition cursor-pointer"
            title={task.isProject ? "Adicionar Tarefa" : "Adicionar Subtarefa"}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(task);
            }}
            className="w-7 h-7 rounded-md bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-500 dark:text-slate-400 hover:bg-rose-600 hover:border-rose-600 hover:text-white flex items-center justify-center transition cursor-pointer"
            title="Excluir"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse(task.id);
            }}
            className="w-7 h-7 rounded-md bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-500 dark:text-slate-400 hover:bg-brand hover:border-brand hover:text-white flex items-center justify-center transition cursor-pointer"
            title={isCollapsed ? "Expandir" : "Retrair"}
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${isCollapsed ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Corpo expansível */}
      {!isCollapsed && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-night-line">
          {task.description && (
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-2 leading-relaxed whitespace-pre-wrap">
              {task.description}
            </p>
          )}

          {/* Metadados e seletor rápido de status */}
          <div className="flex items-center gap-3 flex-wrap text-xs text-slate-500 dark:text-slate-400">
            {!task.isProject && (
              <>
                <select
                  value={statusKey}
                  onChange={(e) => onQuickStatusChange(task.id, e.target.value as TaskStatus)}
                  onClick={(e) => e.stopPropagation()}
                  className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border cursor-pointer focus:outline-none ${statusInfo.badgeClass}`}
                  title="Alterar status rapidamente"
                >
                  <option value="nao-comeocou">⚪ Não Começou</option>
                  <option value="andamento">🔵 Em Andamento</option>
                  <option value="pause">🟠 Pausada</option>
                  <option value="finalizada">🟢 Finalizada</option>
                </select>

                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 opacity-70" />
                  {task.time || "Indefinido"}
                </span>
              </>
            )}

            {hasChecklist && (
              <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                <ListChecks className="w-3.5 h-3.5 text-brand" />
                {summary.completed}/{summary.total} passos ({summary.percent}%)
              </span>
            )}

            {totalSubs > 0 && (
              <span className="inline-flex items-center gap-1">
                <GitBranch className="w-3.5 h-3.5 opacity-70" />
                {showCompleted
                  ? `${totalSubs} item(ns)`
                  : `${visibleSubsCount} item(ns)${hiddenSubsCount > 0 ? ` (${hiddenSubsCount} oculto(s))` : ""}`}
              </span>
            )}
          </div>

          {/* Checklist passo a passo */}
          <ChecklistSection
            task={task}
            focusQuickAddSignal={focusQuickAddSignal}
            onAddStep={onAddChecklistStep}
            onToggleItem={onToggleChecklistItem}
            onRenameItem={onRenameChecklistItem}
            onDeleteItem={onDeleteChecklistItem}
            onClearChecklist={onClearChecklist}
            onRequestAttachTemplate={onRequestAttachTemplate}
            onMarkTaskFinalized={(id) => onQuickStatusChange(id, "finalizada")}
          />

          {/* Subtarefas recursivas */}
          {visibleSubtasks.length > 0 && (
            <div className="mt-3 ml-1.5 sm:ml-5 pl-2 sm:pl-3 border-l-2 border-slate-200 dark:border-night-line space-y-2">
              {visibleSubtasks.map((sub) => (
                <TaskCard
                  key={sub.id}
                  task={sub}
                  siblings={allSubtasks}
                  isSubtask
                  isFiltered={isFiltered}
                  searchQuery={searchQuery}
                  showCompleted={showCompleted}
                  collapsedSet={collapsedSet}
                  dragState={dragState}
                  onSetDragState={onSetDragState}
                  onToggleCollapse={onToggleCollapse}
                  onMove={onMove}
                  onDropReorder={onDropReorder}
                  onEdit={onEdit}
                  onDuplicate={onDuplicate}
                  onDelete={onDelete}
                  onAddSubtask={onAddSubtask}
                  onQuickStatusChange={onQuickStatusChange}
                  onAddChecklistStep={onAddChecklistStep}
                  onToggleChecklistItem={onToggleChecklistItem}
                  onRenameChecklistItem={onRenameChecklistItem}
                  onDeleteChecklistItem={onDeleteChecklistItem}
                  onClearChecklist={onClearChecklist}
                  onRequestAttachTemplate={onRequestAttachTemplate}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
