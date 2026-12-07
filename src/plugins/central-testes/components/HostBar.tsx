import { useEffect, useState } from "react";
import {
  BookOpen,
  Boxes,
  Globe,
  Layers,
  Plus,
  Save,
  Server,
  ShoppingCart,
  Smartphone,
  Trash2,
} from "lucide-react";
import type { TestEnvironment, TestProject } from "../types";

interface HostBarProps {
  projects: TestProject[];
  currentProjectId: string;
  onChangeProject: (projectId: string) => void;
  onOpenProjectsModal: () => void;
  environments: TestEnvironment[];
  activeEnv: TestEnvironment | null;
  onSelectEnv: (env: TestEnvironment) => void;
  onSaveEnv: (payload: Partial<TestEnvironment>) => Promise<void>;
  onDeleteEnv: (env: TestEnvironment) => Promise<void>;
}

export function renderProjectIcon(iconName: string, className = "w-5 h-5") {
  switch (iconName) {
    case "fa-book-open":
      return <BookOpen className={className} />;
    case "fa-server":
      return <Server className={className} />;
    case "fa-cart-shopping":
      return <ShoppingCart className={className} />;
    case "fa-mobile-screen":
      return <Smartphone className={className} />;
    case "fa-cubes":
      return <Boxes className={className} />;
    default:
      return <Globe className={className} />;
  }
}

export function HostBar({
  projects,
  currentProjectId,
  onChangeProject,
  onOpenProjectsModal,
  environments,
  activeEnv,
  onSelectEnv,
  onSaveEnv,
  onDeleteEnv,
}: HostBarProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [type, setType] = useState("LOCAL");
  const [isNewMode, setIsNewMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeProject = projects.find((p) => p.id === currentProjectId) || projects[0];

  useEffect(() => {
    if (activeEnv && !isNewMode) {
      setEditingId(activeEnv.id);
      setName(activeEnv.name);
      setBaseUrl(activeEnv.base_url);
      setType(activeEnv.type || "LOCAL");
    } else if (!activeEnv) {
      setIsNewMode(true);
      setEditingId(null);
      setName("");
      setBaseUrl("");
      setType("LOCAL");
    }
  }, [activeEnv?.id, currentProjectId]);

  const startNew = () => {
    setIsNewMode(true);
    setEditingId(null);
    setName("");
    setBaseUrl("");
    setType("LOCAL");
  };

  const cancelNew = () => {
    setIsNewMode(false);
    if (activeEnv) {
      setEditingId(activeEnv.id);
      setName(activeEnv.name);
      setBaseUrl(activeEnv.base_url);
      setType(activeEnv.type || "LOCAL");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !baseUrl.trim()) return;
    setSaving(true);
    try {
      await onSaveEnv({
        id: editingId ?? undefined,
        name: name.trim(),
        base_url: baseUrl.trim(),
        type,
        project_id: currentProjectId,
      });
      setIsNewMode(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Barra de Projeto / Escopo Ativo */}
      <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card border-l-4 border-l-indigo-600 border border-slate-200 dark:border-night-line p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-200 dark:border-indigo-800/40 shrink-0">
            {renderProjectIcon(activeProject?.icon || "fa-globe")}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] uppercase font-bold text-slate-400 dark:text-slate-500 tracking-wider">
                Projeto / Escopo Ativo:
              </span>
              <select
                value={currentProjectId}
                onChange={(e) => {
                  setIsNewMode(false);
                  onChangeProject(e.target.value);
                }}
                className="border border-indigo-500/40 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-200 text-xs font-bold px-3 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {activeProject?.description ||
                `Módulos e testes da aplicação ${activeProject?.name || currentProjectId}`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenProjectsModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 bg-slate-50 dark:bg-night-bg hover:bg-slate-100 dark:hover:bg-night-card2 border border-slate-300 dark:border-night-line transition shadow-2xs self-end md:self-auto cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5 text-indigo-500" /> Gerenciar Projetos
        </button>
      </div>

      {/* Configuração de HOST / Servidor */}
      <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card shadow-xs border border-slate-200 dark:border-night-line overflow-hidden">
        <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Server className="w-4 h-4 text-indigo-400" />
            <span>Servidor de Testes Alvo (HOST)</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
              {activeProject?.name || currentProjectId}
            </span>
          </div>
          <div className="text-xs flex items-center gap-2 font-mono">
            <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
              {activeEnv ? activeEnv.type : "SEM HOST"}
            </span>
            <code className="text-slate-300">
              {activeEnv ? activeEnv.base_url : "Nenhum ambiente cadastrado"}
            </code>
          </div>
        </div>

        <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-6 text-sm">
          {/* Ambientes Registrados */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Ambientes Salvos no SQLite
              </label>
              <span className="text-[11px] font-mono text-slate-400">
                {environments.length} cadastrado(s)
              </span>
            </div>

            <select
              value={activeEnv?.id ?? ""}
              onChange={(e) => {
                const env = environments.find((item) => item.id === Number(e.target.value));
                if (env) {
                  setIsNewMode(false);
                  onSelectEnv(env);
                }
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg text-slate-800 dark:text-slate-100 px-3 py-2 text-xs font-mono font-bold"
            >
              {environments.length === 0 ? (
                <option value="">-- Nenhum ambiente cadastrado --</option>
              ) : (
                environments.map((env) => (
                  <option key={env.id} value={env.id}>
                    [{env.type}] {env.name} — {env.base_url}
                  </option>
                ))
              )}
            </select>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={!activeEnv}
                onClick={() => activeEnv && onDeleteEnv(activeEnv)}
                className="px-3 py-1.5 rounded-lg text-xs bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 hover:bg-rose-500/20 transition flex items-center gap-1 font-bold disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Excluir Selecionado
              </button>
              <button
                type="button"
                onClick={startNew}
                className="px-3 py-1.5 rounded-lg text-xs bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition flex items-center gap-1 font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Cadastrar Novo Ambiente
              </button>
            </div>
          </div>

          {/* Formulário Edição / Cadastro */}
          <form onSubmit={handleSave} className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300">
                {isNewMode ? "Cadastrar Novo Ambiente" : "Editar Dados do Ambiente"}
              </label>
              <span
                className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
                  isNewMode
                    ? "bg-indigo-500/10 text-indigo-500 border-indigo-500/20"
                    : "bg-amber-500/10 text-amber-500 border-amber-500/20"
                }`}
              >
                {isNewMode ? "Novo Ambiente" : "Modo Edição"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nome (ex: Homologação)"
                className="rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg text-slate-800 dark:text-slate-100 px-3 py-1.5 text-xs font-bold"
                required
              />
              <input
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="http://localhost:3000 ou https://..."
                className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg text-slate-800 dark:text-slate-100 px-3 py-1.5 text-xs font-mono"
                required
              />
            </div>

            <div className="flex gap-2">
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg text-slate-800 dark:text-slate-100 px-3 py-1.5 text-xs font-bold"
              >
                <option value="LOCAL">LOCAL</option>
                <option value="DEV">DEV</option>
                <option value="PROD">PROD</option>
                <option value="CUSTOM">CUSTOM</option>
              </select>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {isNewMode ? "Salvar e Usar Host" : "Salvar Alterações"}
              </button>
              {isNewMode && environments.length > 0 && (
                <button
                  type="button"
                  onClick={cancelNew}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-night-line text-slate-600 dark:text-slate-300 text-xs hover:bg-slate-100 dark:hover:bg-night-card2 transition cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
