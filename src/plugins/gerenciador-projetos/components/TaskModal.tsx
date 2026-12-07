import { useEffect, useState } from "react";
import { ClipboardCheck, Plus, X } from "lucide-react";
import type {
  ChecklistTemplate,
  DraftChecklistStep,
  TaskNode,
  TaskPayload,
  TaskStatus,
} from "../types";

const COLOR_SWATCHES = [
  "#ea580c",
  "#2563eb",
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#ef4444",
  "#64748b",
];

interface TaskModalProps {
  open: boolean;
  editingTask: TaskNode | null;
  parentTask: TaskNode | null;
  templates: ChecklistTemplate[];
  onClose: () => void;
  onSave: (payload: TaskPayload) => Promise<void>;
}

function parseTimeParts(timeStr: string | null | undefined): { value: string; unit: "h" | "d" | "indefinido" } {
  if (!timeStr || timeStr.toLowerCase() === "indefinido") {
    return { value: "1", unit: "indefinido" };
  }
  const parts = String(timeStr).trim().split(/\s+/);
  if (parts.length >= 2) {
    const unit = parts[1].toLowerCase().startsWith("d") ? "d" : "h";
    return { value: parts[0] || "1", unit };
  }
  const num = parseFloat(timeStr);
  if (Number.isNaN(num)) return { value: "1", unit: "indefinido" };
  return {
    value: String(num),
    unit: timeStr.toLowerCase().includes("d") ? "d" : "h",
  };
}

export function TaskModal({
  open,
  editingTask,
  parentTask,
  templates,
  onClose,
  onSave,
}: TaskModalProps) {
  const isEditing = Boolean(editingTask);
  const effectiveParentId = editingTask ? editingTask.parentId : parentTask?.id ?? null;
  const hasParent = Boolean(effectiveParentId);

  const [isProject, setIsProject] = useState(true);
  const [title, setTitle] = useState("");
  const [color, setColor] = useState("#ea580c");
  const [status, setStatus] = useState<TaskStatus>("nao-comeocou");
  const [timeValue, setTimeValue] = useState("1");
  const [timeUnit, setTimeUnit] = useState<"h" | "d" | "indefinido">("h");
  const [description, setDescription] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [draftSteps, setDraftSteps] = useState<DraftChecklistStep[]>([]);
  const [customStepInput, setCustomStepInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;

    if (editingTask) {
      setIsProject(Boolean(editingTask.isProject));
      setTitle(editingTask.title || "");
      setColor(editingTask.color || "#6366f1");
      setStatus((editingTask.status as TaskStatus) || "nao-comeocou");
      const parsed = parseTimeParts(editingTask.time);
      setTimeValue(parsed.value);
      setTimeUnit(parsed.unit);
      setDescription(editingTask.description || "");
      setSelectedTemplateId("");
      setDraftSteps([]);
      setCustomStepInput("");
    } else if (parentTask) {
      setIsProject(false);
      setTitle("");
      setColor(parentTask.color || "#6366f1");
      setStatus("nao-comeocou");
      setTimeValue("1");
      setTimeUnit("h");
      setDescription("");
      setSelectedTemplateId("");
      setDraftSteps([]);
      setCustomStepInput("");
    } else {
      setIsProject(true);
      setTitle("");
      setColor("#ea580c");
      setStatus("nao-comeocou");
      setTimeValue("1");
      setTimeUnit("h");
      setDescription("");
      setSelectedTemplateId("");
      setDraftSteps([]);
      setCustomStepInput("");
    }
  }, [open, editingTask, parentTask]);

  if (!open) return null;

  const handleSelectTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    if (!tplId) return;
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const imported: DraftChecklistStep[] = (tpl.items || []).map((it) => ({
      title: it.title,
      subitems: (it.subitems || []).map((s) => s.title),
    }));
    setDraftSteps((prev) => [...prev, ...imported]);
  };

  const handleAddCustomStep = () => {
    const val = customStepInput.trim();
    if (!val) return;
    setDraftSteps((prev) => [...prev, { title: val, subitems: [] }]);
    setCustomStepInput("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;

    const finalTime = isProject
      ? null
      : timeUnit === "indefinido"
        ? "Indefinido"
        : `${timeValue || "1"} ${timeUnit}`;

    setSaving(true);
    try {
      await onSave({
        id: editingTask?.id ?? null,
        parentId: effectiveParentId,
        title: title.trim(),
        color,
        description: description.trim(),
        isProject: hasParent ? false : isProject,
        time: finalTime,
        status: isProject ? null : status,
        checklistTemplateId: !isEditing && selectedTemplateId ? selectedTemplateId : null,
        checklistItems: !isEditing ? draftSteps : undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const modalTitle = isEditing
    ? "Editar Item"
    : parentTask
      ? `Nova Tarefa em "${parentTask.title}"`
      : isProject
        ? "Novo Projeto"
        : "Nova Tarefa";

  return (
    <div
      className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="prometheus-surface w-full max-w-lg rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="prometheus-panel-header px-5 py-3.5 text-white flex items-center justify-between">
          <h3 className="text-base font-bold truncate pr-4">{modalTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-white/80 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {!hasParent && (
            <label className="flex items-center gap-3 bg-slate-50 dark:bg-night-bg p-3 rounded-lg border border-slate-200 dark:border-night-line cursor-pointer">
              <input
                type="checkbox"
                checked={isProject}
                onChange={(e) => setIsProject(e.target.checked)}
                className="w-4 h-4 accent-brand cursor-pointer"
              />
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Criar como Projeto (Apenas Nome, Cor e Descrição)
              </span>
            </label>
          )}

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
              Título / Nome
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Redesign do Aplicativo"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Cor de Identificação {hasParent && !isEditing ? "(herdada)" : ""}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={color}
                  disabled={hasParent && !isEditing}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-11 h-9 p-0.5 rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg cursor-pointer disabled:opacity-50"
                />
                <div className="flex flex-wrap gap-1">
                  {COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      disabled={hasParent && !isEditing}
                      onClick={() => setColor(swatch)}
                      className={`w-5 h-5 rounded-full border-2 transition cursor-pointer disabled:opacity-40 ${
                        color.toLowerCase() === swatch
                          ? "border-slate-900 dark:border-white scale-110"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: swatch }}
                      title={swatch}
                    />
                  ))}
                </div>
              </div>
            </div>

            {!isProject && (
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                >
                  <option value="nao-comeocou">⚪ Não Começou</option>
                  <option value="andamento">🔵 Em Andamento</option>
                  <option value="pause">🟠 Pausada</option>
                  <option value="finalizada">🟢 Finalizada</option>
                </select>
              </div>
            )}
          </div>

          {!isProject && (
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Tempo Estimado
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  disabled={timeUnit === "indefinido"}
                  value={timeValue}
                  onChange={(e) => setTimeValue(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand disabled:opacity-40"
                />
                <select
                  value={timeUnit}
                  onChange={(e) =>
                    setTimeUnit(e.target.value as "h" | "d" | "indefinido")
                  }
                  className="w-36 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                >
                  <option value="h">Horas</option>
                  <option value="d">Dias (8h/dia)</option>
                  <option value="indefinido">Indefinido</option>
                </select>
              </div>
            </div>
          )}

          {/* Checklist Inicial (apenas na criação; na edição é gerenciado inline no cartão) */}
          {!isEditing && (
            <div className="space-y-2.5 border-t border-slate-200 dark:border-night-line pt-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                  <ClipboardCheck className="w-4 h-4 text-brand" />
                  Checklist Inicial (Opcional)
                </span>
                <span className="text-[10px] text-slate-400">
                  Manual ou a partir de modelo
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Importar de Modelo de Checklist:
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => handleSelectTemplate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                >
                  <option value="">
                    -- Nenhum modelo (Checklist direto / sem modelo) --
                  </option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.items?.length || 0} passos)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Passos do Checklist:
                </label>
                <div className="flex gap-2 mb-2">
                  <input
                    type="text"
                    value={customStepInput}
                    onChange={(e) => setCustomStepInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomStep();
                      }
                    }}
                    placeholder="Novo passo... (Enter para adicionar)"
                    className="flex-1 text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomStep}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-slate-100 dark:bg-night-card2 border border-slate-300 dark:border-night-line text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-night-bg transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-brand" /> Adicionar
                  </button>
                </div>

                {draftSteps.length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic py-1">
                    Nenhum passo adicionado ainda. Digite acima ou selecione um modelo.
                  </p>
                ) : (
                  <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                    {draftSteps.map((step, idx) => (
                      <div
                        key={`${step.title}-${idx}`}
                        className="flex items-center justify-between text-xs bg-slate-100 dark:bg-night-card2 px-2.5 py-1.5 rounded border border-slate-200 dark:border-night-line"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-4 h-4 rounded-full bg-slate-200 dark:bg-night-card text-[9px] font-bold flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                            {idx + 1}
                          </span>
                          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                            {step.title}
                          </span>
                          {step.subitems.length > 0 && (
                            <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-slate-200 dark:bg-night-bg text-slate-500 shrink-0">
                              +{step.subitems.length} sub
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftSteps((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-400 hover:text-rose-500 p-0.5 ml-2 cursor-pointer"
                          title="Remover passo"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
              Descrição (Opcional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalhes ou anotações..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-night-line">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-white dark:bg-night-card2 border border-slate-300 dark:border-night-line text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-night-bg transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg prometheus-btn-primary text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {saving ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
