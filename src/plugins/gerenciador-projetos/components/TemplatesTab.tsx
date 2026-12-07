import { useMemo, useState } from "react";
import {
  ArrowRightToLine,
  CheckSquare,
  ChevronRight,
  ClipboardCheck,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { ChecklistTemplate } from "../types";

interface TemplatesTabProps {
  templates: ChecklistTemplate[];
  onCreate: () => void;
  onEdit: (template: ChecklistTemplate) => void;
  onDelete: (template: ChecklistTemplate) => Promise<void>;
  onAttach: (templateId: string) => void;
}

export function TemplatesTab({
  templates,
  onCreate,
  onEdit,
  onDelete,
  onAttach,
}: TemplatesTabProps) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q)
    );
  }, [templates, search]);

  return (
    <div className="space-y-4">
      <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-4 flex flex-col sm:flex-row justify-between items-center gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Layers className="w-4 h-4 text-brand" /> Modelos / Templates de Checklist
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Padronize rotinas de teste e homologação para atrelar a projetos e tarefas passo a passo.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar templates..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
          </div>
          <button
            type="button"
            onClick={onCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg prometheus-btn-primary text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Novo Template
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-10 text-center">
          <Layers className="w-10 h-10 text-slate-400 mx-auto mb-3 opacity-70" />
          <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Nenhum template de checklist encontrado
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
            Crie modelos para padronizar testes, revisões e validações de entregas.
          </p>
          <button
            type="button"
            onClick={onCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg prometheus-btn-primary text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Criar Primeiro Template
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((tpl) => {
            const rootItems = tpl.items || [];
            let totalStepsCount = 0;
            for (const i of rootItems) {
              totalStepsCount++;
              if (i.subitems) totalStepsCount += i.subitems.length;
            }
            const previewItems = rootItems.slice(0, 4);
            const remaining = rootItems.length - previewItems.length;

            return (
              <article
                key={tpl.id}
                className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-5 flex flex-col justify-between hover:border-brand transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                        <ClipboardCheck className="w-4 h-4 text-brand shrink-0" />
                        <span className="truncate">{tpl.title}</span>
                      </h4>
                      {tpl.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {tpl.description}
                        </p>
                      )}
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full prometheus-accent-badge whitespace-nowrap shrink-0">
                      {totalStepsCount} passo(s)
                    </span>
                  </div>

                  <div className="my-3.5 bg-slate-50 dark:bg-night-bg p-3 rounded-lg border border-slate-200 dark:border-night-line">
                    <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block mb-2">
                      Passos e Subchecklists:
                    </span>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {previewItems.map((item) => (
                        <li key={item.id}>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <CheckSquare className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate font-medium">{item.title}</span>
                            {item.subitems?.length > 0 && (
                              <span className="text-[9px] font-bold bg-slate-200 dark:bg-night-card px-1 rounded text-slate-600 dark:text-slate-300 shrink-0">
                                {item.subitems.length} sub
                              </span>
                            )}
                          </div>
                          {item.subitems?.length > 0 && (
                            <ul className="ml-4 mt-1 space-y-0.5 border-l border-slate-200 dark:border-night-line pl-2">
                              {item.subitems.slice(0, 2).map((sub) => (
                                <li
                                  key={sub.id}
                                  className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate"
                                >
                                  <ChevronRight className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                                  <span className="truncate">{sub.title}</span>
                                </li>
                              ))}
                              {item.subitems.length > 2 && (
                                <li className="text-[10px] text-slate-400 italic">
                                  + mais {item.subitems.length - 2} subpasso(s)
                                </li>
                              )}
                            </ul>
                          )}
                        </li>
                      ))}
                      {remaining > 0 && (
                        <li className="text-[11px] text-slate-400 font-semibold italic">
                          + mais {remaining} passo(s)...
                        </li>
                      )}
                    </ul>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-night-line mt-1">
                  <button
                    type="button"
                    onClick={() => onAttach(tpl.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg prometheus-btn-primary text-xs font-bold cursor-pointer"
                  >
                    <ArrowRightToLine className="w-3.5 h-3.5" /> Atrelar a Tarefa
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEdit(tpl)}
                      className="p-1.5 rounded-md text-slate-500 hover:text-brand dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-night-card2 transition cursor-pointer"
                      title="Editar Template"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(tpl)}
                      className="p-1.5 rounded-md text-slate-500 hover:text-rose-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-night-card2 transition cursor-pointer"
                      title="Excluir Template"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
