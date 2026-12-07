import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Layers,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { ChecklistItemNode, TaskNode } from "../types";

interface ChecklistSectionProps {
  task: TaskNode;
  focusQuickAddSignal: number;
  onAddStep: (taskId: string, title: string, parentItemId?: string | null) => Promise<void>;
  onToggleItem: (taskId: string, itemId: string, isCompleted: boolean) => Promise<void>;
  onRenameItem: (taskId: string, itemId: string, newTitle: string) => Promise<void>;
  onDeleteItem: (taskId: string, itemId: string) => Promise<void>;
  onClearChecklist: (taskId: string) => Promise<void>;
  onRequestAttachTemplate: (taskId: string) => void;
  onMarkTaskFinalized: (taskId: string) => Promise<void>;
}

export function ChecklistSection({
  task,
  focusQuickAddSignal,
  onAddStep,
  onToggleItem,
  onRenameItem,
  onDeleteItem,
  onClearChecklist,
  onRequestAttachTemplate,
  onMarkTaskFinalized,
}: ChecklistSectionProps) {
  const items = task.checklist || [];
  const summary = task.checklistSummary || { total: 0, completed: 0, percent: 0 };
  const isAllDone = summary.total > 0 && summary.completed === summary.total;

  const [expanded, setExpanded] = useState(true);
  const [showEmptyDirectForm, setShowEmptyDirectForm] = useState(false);
  const [emptyStepTitle, setEmptyStepTitle] = useState("");
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickStepTitle, setQuickStepTitle] = useState("");
  const [subInputForId, setSubInputForId] = useState<string | null>(null);
  const [subStepTitle, setSubStepTitle] = useState("");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  const emptyInputRef = useRef<HTMLInputElement>(null);
  const quickInputRef = useRef<HTMLInputElement>(null);
  const subInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focusQuickAddSignal) return;
    if (items.length === 0) {
      setShowEmptyDirectForm(true);
      setTimeout(() => emptyInputRef.current?.focus(), 20);
    } else {
      setExpanded(true);
      setShowQuickAdd(true);
      setTimeout(() => quickInputRef.current?.focus(), 20);
    }
  }, [focusQuickAddSignal, items.length]);

  useEffect(() => {
    if (subInputForId) {
      setTimeout(() => subInputRef.current?.focus(), 20);
    }
  }, [subInputForId]);

  useEffect(() => {
    if (!isAllDone) {
      setBannerDismissed(false);
    }
  }, [isAllDone]);

  const handleCreateDirectStep = async () => {
    const val = emptyStepTitle.trim();
    if (!val || busy) return;
    setBusy(true);
    try {
      await onAddStep(task.id, val, null);
      setEmptyStepTitle("");
      setShowEmptyDirectForm(false);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAdd = async () => {
    const val = quickStepTitle.trim();
    if (!val || busy) return;
    setBusy(true);
    try {
      await onAddStep(task.id, val, null);
      setQuickStepTitle("");
      quickInputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const handleAddSubstep = async (parentItemId: string) => {
    const val = subStepTitle.trim();
    if (!val || busy) return;
    setBusy(true);
    try {
      await onAddStep(task.id, val, parentItemId);
      setSubStepTitle("");
      subInputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const handleCommitRename = async (itemId: string) => {
    const val = editingTitle.trim();
    setEditingItemId(null);
    if (!val) return;
    await onRenameItem(task.id, itemId, val);
  };

  const handleConfirmClear = async () => {
    if (
      window.confirm(
        `Deseja remover todo o checklist de "${task.title}"? Todos os passos serão apagados.`
      )
    ) {
      await onClearChecklist(task.id);
    }
  };

  const handleConfirmDeleteItem = async (item: ChecklistItemNode, isSub: boolean) => {
    const subCount = item.subitems?.length || 0;
    const msg = isSub
      ? `Remover o subpasso "${item.title}"?`
      : subCount > 0
        ? `Remover o passo "${item.title}" e todos os seus ${subCount} subpassos?`
        : `Remover o passo "${item.title}" deste checklist?`;
    if (window.confirm(msg)) {
      await onDeleteItem(task.id, item.id);
    }
  };

  // Estado vazio: adicionar checklist direto ou importar de modelo
  if (items.length === 0) {
    return (
      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-night-line">
        {!showEmptyDirectForm ? (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowEmptyDirectForm(true);
                setTimeout(() => emptyInputRef.current?.focus(), 20);
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded border transition cursor-pointer prometheus-accent-badge hover:opacity-90"
            >
              <Plus className="w-3 h-3" /> Adicionar Checklist
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRequestAttachTemplate(task.id);
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded border border-dashed border-slate-300 dark:border-night-line text-slate-600 dark:text-slate-300 hover:border-brand hover:text-brand dark:hover:text-white transition cursor-pointer"
            >
              <Layers className="w-3 h-3 opacity-70" /> Importar de Modelo
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line rounded-md p-2">
            <input
              ref={emptyInputRef}
              type="text"
              value={emptyStepTitle}
              onChange={(e) => setEmptyStepTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreateDirectStep();
                } else if (e.key === "Escape") {
                  setShowEmptyDirectForm(false);
                  setEmptyStepTitle("");
                }
              }}
              placeholder="Nome do primeiro passo do checklist... (Enter para salvar)"
              className="flex-1 text-xs px-2.5 py-1.5 rounded border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleCreateDirectStep}
              className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded prometheus-btn-primary cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" /> Adicionar
            </button>
            <button
              type="button"
              onClick={() => {
                setShowEmptyDirectForm(false);
                setEmptyStepTitle("");
              }}
              className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 px-2 py-1.5 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        )}
      </div>
    );
  }

  // Estado com passos
  return (
    <div className="mt-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-2.5 transition">
      {/* Cabeçalho do Checklist */}
      <div
        onClick={() => setExpanded((prev) => !prev)}
        className="flex items-center justify-between gap-2 flex-wrap cursor-pointer select-none"
      >
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
          <ClipboardCheck className="w-3.5 h-3.5 text-brand" />
          <span>
            Checklist ({summary.completed}/{summary.total})
          </span>
        </div>

        <div
          className="flex-1 min-w-[80px] max-w-[160px] h-1.5 rounded-full bg-slate-200 dark:bg-night-card2 overflow-hidden"
          title={`${summary.percent}% concluído`}
        >
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${summary.percent}%` }}
          />
        </div>

        <div
          className="flex items-center gap-1.5 flex-wrap"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
            {summary.percent}%
          </span>

          {isAllDone && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <CheckCircle2 className="w-3 h-3" /> 100% Validado
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setShowQuickAdd((prev) => !prev);
              setTimeout(() => quickInputRef.current?.focus(), 20);
            }}
            className="inline-flex items-center gap-0.5 text-[11px] font-bold text-brand hover:underline px-1 cursor-pointer"
            title="Adicionar novo passo rápido"
          >
            <Plus className="w-3 h-3" /> Passo
          </button>

          <button
            type="button"
            onClick={() => onRequestAttachTemplate(task.id)}
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-brand px-1 cursor-pointer"
            title="Atrelar outro modelo de checklist"
          >
            <Layers className="w-3 h-3" /> Modelo
          </button>

          <button
            type="button"
            onClick={handleConfirmClear}
            className="p-1 text-slate-400 hover:text-rose-500 transition cursor-pointer"
            title="Remover todo o checklist"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
            title={expanded ? "Recolher passos" : "Expandir passos"}
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${expanded ? "" : "rotate-180"}`}
            />
          </button>
        </div>
      </div>

      {/* Corpo com lista de passos e subchecklists */}
      {expanded && (
        <div className="mt-2 pt-2 border-t border-dashed border-slate-200 dark:border-night-line space-y-1.5">
          {items.map((item) => {
            const subitems = item.subitems || [];
            const subDone = subitems.filter((s) => s.isCompleted).length;
            const isAddingSub = subInputForId === item.id;
            const isEditing = editingItemId === item.id;

            return (
              <div key={item.id} className="space-y-1">
                <div className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-white dark:bg-night-card border border-slate-100 dark:border-night-line/70 hover:bg-slate-50 dark:hover:bg-night-card2 transition">
                  {isEditing ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <input
                        autoFocus
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleCommitRename(item.id);
                          if (e.key === "Escape") setEditingItemId(null);
                        }}
                        onBlur={() => handleCommitRename(item.id)}
                        className="flex-1 text-xs px-2 py-0.5 rounded border border-brand bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none"
                      />
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.isCompleted}
                        onChange={(e) => onToggleItem(task.id, item.id, e.target.checked)}
                        className="w-3.5 h-3.5 accent-emerald-500 cursor-pointer shrink-0"
                      />
                      <span
                        className={`text-xs leading-snug break-words ${
                          item.isCompleted
                            ? "line-through text-slate-400 opacity-75"
                            : "text-slate-800 dark:text-slate-200"
                        }`}
                      >
                        {item.title}
                      </span>
                      {subitems.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-night-card2 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-night-line shrink-0">
                          <ListChecks className="w-2.5 h-2.5" />
                          {subDone}/{subitems.length}
                        </span>
                      )}
                    </label>
                  )}

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSubInputForId(isAddingSub ? null : item.id);
                        setSubStepTitle("");
                      }}
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded text-brand hover:bg-slate-100 dark:hover:bg-night-card opacity-80 group-hover:opacity-100 transition cursor-pointer"
                      title="Adicionar subpasso"
                    >
                      <Plus className="w-2.5 h-2.5" /> Subpasso
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItemId(item.id);
                        setEditingTitle(item.title);
                      }}
                      className="p-1 text-slate-400 hover:text-brand opacity-0 group-hover:opacity-100 transition cursor-pointer"
                      title="Renomear passo"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmDeleteItem(item, false)}
                      className="p-1 text-slate-400 hover:text-rose-500 opacity-40 group-hover:opacity-100 transition cursor-pointer"
                      title="Remover passo"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Subpassos */}
                {(subitems.length > 0 || isAddingSub) && (
                  <div className="ml-5 pl-3 border-l-2 border-slate-300 dark:border-slate-700 space-y-1">
                    {subitems.map((sub) => (
                      <div
                        key={sub.id}
                        className="group/sub flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-50/90 dark:bg-night-card/60 border border-slate-200/70 dark:border-night-line/60 hover:bg-slate-100 dark:hover:bg-night-card2 transition"
                      >
                        {editingItemId === sub.id ? (
                          <input
                            autoFocus
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleCommitRename(sub.id);
                              if (e.key === "Escape") setEditingItemId(null);
                            }}
                            onBlur={() => handleCommitRename(sub.id)}
                            className="flex-1 text-[11px] px-1.5 py-0.5 rounded border border-brand bg-white dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none"
                          />
                        ) : (
                          <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sub.isCompleted}
                              onChange={(e) => onToggleItem(task.id, sub.id, e.target.checked)}
                              className="w-3 h-3 accent-emerald-500 cursor-pointer shrink-0"
                            />
                            <span
                              className={`text-[11px] leading-snug break-words ${
                                sub.isCompleted
                                  ? "line-through text-slate-400 opacity-75"
                                  : "text-slate-700 dark:text-slate-300"
                              }`}
                            >
                              {sub.title}
                            </span>
                          </label>
                        )}
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItemId(sub.id);
                              setEditingTitle(sub.title);
                            }}
                            className="p-0.5 text-slate-400 hover:text-brand opacity-0 group-hover/sub:opacity-100 transition cursor-pointer"
                            title="Renomear subpasso"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteItem(sub, true)}
                            className="p-0.5 text-slate-400 hover:text-rose-500 opacity-40 group-hover/sub:opacity-100 transition cursor-pointer"
                            title="Remover subpasso"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}

                    {isAddingSub && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <input
                          ref={subInputRef}
                          type="text"
                          value={subStepTitle}
                          onChange={(e) => setSubStepTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddSubstep(item.id);
                            } else if (e.key === "Escape") {
                              setSubInputForId(null);
                              setSubStepTitle("");
                            }
                          }}
                          placeholder="Novo subpasso... (Enter para salvar)"
                          className="flex-1 text-xs px-2 py-1 rounded border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAddSubstep(item.id)}
                          className="text-[11px] font-bold px-2.5 py-1 rounded prometheus-btn-primary cursor-pointer disabled:opacity-50"
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSubInputForId(null);
                            setSubStepTitle("");
                          }}
                          className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Quick Add passo */}
          {showQuickAdd && (
            <div className="flex items-center gap-1.5 pt-1">
              <input
                ref={quickInputRef}
                type="text"
                value={quickStepTitle}
                onChange={(e) => setQuickStepTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleQuickAdd();
                  } else if (e.key === "Escape") {
                    setShowQuickAdd(false);
                  }
                }}
                placeholder="Novo passo de validação... (Enter para adicionar)"
                className="flex-1 text-xs px-2.5 py-1.5 rounded border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleQuickAdd}
                className="text-xs font-bold px-3 py-1.5 rounded prometheus-btn-primary cursor-pointer disabled:opacity-50"
              >
                Adicionar
              </button>
            </div>
          )}

          {/* Rodapé do checklist */}
          <div className="flex items-center justify-between pt-2 mt-1 border-t border-slate-200/70 dark:border-night-line text-[11px]">
            <span className="text-slate-400 italic">Total de {summary.total} passo(s)</span>
            <button
              type="button"
              onClick={handleConfirmClear}
              className="inline-flex items-center gap-1 text-rose-500 hover:text-rose-600 hover:underline font-semibold cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Remover Checklist Completo
            </button>
          </div>

          {/* Banner de conclusão automática */}
          {isAllDone && !task.isProject && task.status !== "finalizada" && !bannerDismissed && (
            <div className="mt-2 p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2 flex-wrap text-xs text-emerald-800 dark:text-emerald-200">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Todos os {summary.total} passos foram validados com sucesso!
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onMarkTaskFinalized(task.id)}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition cursor-pointer"
                >
                  Finalizar Tarefa
                </button>
                <button
                  type="button"
                  onClick={() => setBannerDismissed(true)}
                  className="p-1 text-emerald-600/70 hover:text-emerald-800 dark:text-emerald-300/70 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
