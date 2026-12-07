import { useState } from "react";
import { Check, Layers, LogIn, Pencil, Save, Trash2, X } from "lucide-react";
import type { TestProject } from "../types";
import { renderProjectIcon } from "./HostBar";

interface ProjectsModalProps {
  open: boolean;
  onClose: () => void;
  projects: TestProject[];
  currentProjectId: string;
  onSelectProject: (id: string) => void;
  onSaveProject: (editingId: string | null, payload: Partial<TestProject>) => Promise<void>;
  onDeleteProject: (project: TestProject) => Promise<void>;
}

export function ProjectsModal({
  open,
  onClose,
  projects,
  currentProjectId,
  onSelectProject,
  onSaveProject,
  onDeleteProject,
}: ProjectsModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("fa-globe");
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setSlug("");
    setDescription("");
    setIcon("fa-globe");
    setIsDefault(false);
  };

  const startEdit = (p: TestProject) => {
    setEditingId(p.id);
    setName(p.name);
    setSlug(p.id);
    setDescription(p.description || "");
    setIcon(p.icon || "fa-globe");
    setIsDefault(p.is_default === 1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSaveProject(editingId, {
        id: editingId || slug.trim() || undefined,
        name: name.trim(),
        description: description.trim(),
        icon,
        is_default: isDefault ? 1 : 0,
      });
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div className="w-full max-w-3xl bg-white dark:bg-night-card rounded-xl shadow-2xl border border-slate-200 dark:border-night-line flex flex-col max-h-[90vh] overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-600/30 text-indigo-400 flex items-center justify-center border border-indigo-500/40">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold uppercase tracking-wide">
                Gerenciador de Projetos & Aplicações Alvo
              </h3>
              <p className="text-xs text-slate-400">
                Separe módulos, hosts e relatórios por aplicação (Site, Wiki, ERP, etc.).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
          <form
            onSubmit={handleSubmit}
            className="p-4 rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                {editingId ? `Editar Projeto: ${name}` : "Novo Projeto / Aplicação"}
              </h4>
              <span
                className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
                  editingId
                    ? "bg-amber-500/10 text-amber-500 border-amber-500/20"
                    : "bg-indigo-500/10 text-indigo-500 border-indigo-500/20"
                }`}
              >
                {editingId ? "Modo Edição" : "Cadastrar"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nome do Projeto / Aplicação *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="ex: Wiki, Portal do Parceiro, ERP"
                  className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-800 dark:text-slate-100 px-3 py-1.5 font-bold"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Identificador (Slug)
                </label>
                <input
                  type="text"
                  value={slug}
                  disabled={Boolean(editingId)}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="ex: wiki, site, erp"
                  className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-800 dark:text-slate-100 px-3 py-1.5 font-mono disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Descrição
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Breve resumo da finalidade deste projeto..."
                  className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-800 dark:text-slate-100 px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Ícone
                </label>
                <select
                  value={icon}
                  onChange={(e) => setIcon(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-800 dark:text-slate-100 px-3 py-1.5 font-bold"
                >
                  <option value="fa-globe">Site / Web</option>
                  <option value="fa-book-open">Wiki / Docs</option>
                  <option value="fa-server">Backend / API</option>
                  <option value="fa-cart-shopping">Loja / E-com</option>
                  <option value="fa-mobile-screen">App Mobile</option>
                  <option value="fa-cubes">Módulos Gerais</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                />
                <span>Definir como projeto padrão</span>
              </label>

              <div className="flex items-center gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-night-line text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {editingId ? "Atualizar Projeto" : "Salvar Projeto"}
                </button>
              </div>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-night-line overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-night-line bg-slate-50 dark:bg-night-bg uppercase text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3">Projeto</th>
                  <th className="py-2.5 px-3">ID / Slug</th>
                  <th className="py-2.5 px-3">Descrição</th>
                  <th className="py-2.5 px-3 text-center">Padrão</th>
                  <th className="py-2.5 px-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-night-line">
                {projects.map((p) => {
                  const isCurrent = p.id === currentProjectId;
                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-slate-50 dark:hover:bg-night-card2 ${
                        isCurrent ? "bg-indigo-50/40 dark:bg-indigo-950/20 font-semibold" : ""
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span className="text-indigo-500">
                            {renderProjectIcon(p.icon, "w-4 h-4")}
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-100">
                            {p.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">{p.id}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                        {p.description || "--"}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {p.is_default ? (
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                            Padrão
                          </span>
                        ) : (
                          <span className="text-slate-400">--</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          {isCurrent ? (
                            <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold inline-flex items-center gap-1">
                              <Check className="w-3 h-3" /> Em Uso
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectProject(p.id);
                                onClose();
                              }}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <LogIn className="w-3 h-3" /> Usar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startEdit(p)}
                            className="text-slate-500 hover:text-indigo-600 p-1 cursor-pointer"
                            title="Editar"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={projects.length <= 1}
                            onClick={() => onDeleteProject(p)}
                            className="text-rose-500 hover:text-rose-700 p-1 disabled:opacity-30 cursor-pointer"
                            title="Excluir"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="px-6 py-3 bg-slate-100 dark:bg-night-bg border-t border-slate-200 dark:border-night-line flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
