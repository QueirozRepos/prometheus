import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Layers, Plus, Trash2, X } from "lucide-react";
import type { ChecklistTemplate, DraftChecklistStep, TemplatePayload } from "../types";

interface TemplateModalProps {
  open: boolean;
  editingTemplate: ChecklistTemplate | null;
  onClose: () => void;
  onSave: (payload: TemplatePayload) => Promise<void>;
}

export function TemplateModal({
  open,
  editingTemplate,
  onClose,
  onSave,
}: TemplateModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [items, setItems] = useState<DraftChecklistStep[]>([]);
  const [newItemText, setNewItemText] = useState("");
  const [subInputIdx, setSubInputIdx] = useState<number | null>(null);
  const [subText, setSubText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setNewItemText("");
    setSubInputIdx(null);
    setSubText("");

    if (editingTemplate) {
      setTitle(editingTemplate.title || "");
      setDescription(editingTemplate.description || "");
      setItems(
        (editingTemplate.items || []).map((i) => ({
          title: i.title,
          subitems: (i.subitems || []).map((s) => s.title),
        }))
      );
    } else {
      setTitle("");
      setDescription("");
      setItems([]);
    }
  }, [open, editingTemplate]);

  if (!open) return null;

  const handleAddItem = () => {
    const val = newItemText.trim();
    if (!val) return;
    setItems((prev) => [...prev, { title: val, subitems: [] }]);
    setNewItemText("");
    setErrorMsg(null);
  };

  const handleAddSub = (idx: number) => {
    const val = subText.trim();
    if (!val) return;
    setItems((prev) =>
      prev.map((item, i) =>
        i === idx ? { ...item, subitems: [...item.subitems, val] } : item
      )
    );
    setSubText("");
  };

  const handleMove = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg("Informe um título para o template.");
      return;
    }
    if (items.length === 0) {
      setErrorMsg("Adicione pelo menos um passo ao checklist do template.");
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: editingTemplate?.id ?? null,
        title: title.trim(),
        description: description.trim(),
        items,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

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
          <h3 className="text-base font-bold flex items-center gap-2">
            <Layers className="w-4 h-4" />
            {editingTemplate ? "Editar Template de Checklist" : "Novo Template de Checklist"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div className="p-2.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
              Título do Modelo / Template
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Validação de Endpoints de Venda"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
              Descrição do Modelo (Opcional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Roteiro com 8 cenários para homologação de vendas"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
          </div>

          <div className="border-t border-slate-200 dark:border-night-line pt-3">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                Passos do Checklist ({items.length})
              </label>
              <span className="text-[11px] text-slate-400">
                Pressione Enter ou clique em Adicionar
              </span>
            </div>

            <div className="flex gap-2 mb-3">
              <input
                type="text"
                value={newItemText}
                onChange={(e) => setNewItemText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddItem();
                  }
                }}
                placeholder="Ex: Teste #1 - Inserção de venda (1p - PF)"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
              />
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold rounded-lg bg-slate-100 dark:bg-night-card2 border border-slate-300 dark:border-night-line text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-night-bg transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-brand" /> Adicionar
              </button>
            </div>

            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {items.length === 0 ? (
                <div className="text-center py-5 text-xs text-slate-400 italic border border-dashed border-slate-200 dark:border-night-line rounded-lg">
                  Nenhum passo adicionado ainda. Digite acima e clique em "Adicionar".
                </div>
              ) : (
                items.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="p-2.5 bg-slate-50 dark:bg-night-bg rounded-lg border border-slate-200 dark:border-night-line text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-night-card text-slate-700 dark:text-slate-300 font-bold flex items-center justify-center text-[10px] shrink-0">
                          {idx + 1}
                        </span>
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                          {item.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSubInputIdx(subInputIdx === idx ? null : idx);
                            setSubText("");
                          }}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold rounded prometheus-accent-badge cursor-pointer"
                          title="Adicionar subpasso"
                        >
                          <Plus className="w-2.5 h-2.5" /> Subpasso
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMove(idx, -1)}
                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                          title="Subir"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === items.length - 1}
                          onClick={() => handleMove(idx, 1)}
                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                          title="Descer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                          title="Remover passo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {item.subitems.length > 0 && (
                      <div className="ml-6 pl-2.5 border-l-2 border-slate-300 dark:border-slate-700 space-y-1">
                        {item.subitems.map((sub, subIdx) => (
                          <div
                            key={`${sub}-${subIdx}`}
                            className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            <span className="flex items-center gap-1 truncate">
                              <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate">{sub}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setItems((prev) =>
                                  prev.map((it, i) =>
                                    i === idx
                                      ? {
                                          ...it,
                                          subitems: it.subitems.filter(
                                            (_, si) => si !== subIdx
                                          ),
                                        }
                                      : it
                                  )
                                )
                              }
                              className="text-slate-400 hover:text-rose-500 p-0.5 cursor-pointer"
                              title="Remover subpasso"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {subInputIdx === idx && (
                      <div className="ml-6 flex items-center gap-1.5 pt-1">
                        <input
                          autoFocus
                          type="text"
                          value={subText}
                          onChange={(e) => setSubText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddSub(idx);
                            } else if (e.key === "Escape") {
                              setSubInputIdx(null);
                            }
                          }}
                          placeholder="Nome do subpasso..."
                          className="flex-1 px-2 py-1 text-xs rounded border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddSub(idx)}
                          className="px-2 py-1 rounded text-[10px] font-bold prometheus-btn-primary cursor-pointer"
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubInputIdx(null)}
                          className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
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
              {saving ? "Salvando..." : "Salvar Modelo"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
