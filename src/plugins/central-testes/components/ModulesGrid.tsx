import { useMemo, useState } from "react";
import {
  Boxes,
  CheckCircle2,
  Copy,
  Eye,
  Filter,
  Globe,
  KeyRound,
  Layers,
  Lock,
  LockOpen,
  Pencil,
  Play,
  Search,
  Trash2,
} from "lucide-react";
import type { TestModule } from "../types";

interface ModulesGridProps {
  modules: TestModule[];
  projectName: string;
  onRunModule: (mod: TestModule) => void;
  onEditModule: (mod: TestModule) => void;
  onDuplicateModule: (mod: TestModule) => void;
  onDeleteModule: (mod: TestModule) => void;
  onToggleLock: (mod: TestModule) => void;
}

export function ModulesGrid({
  modules,
  projectName,
  onRunModule,
  onEditModule,
  onDuplicateModule,
  onDeleteModule,
  onToggleLock,
}: ModulesGridProps) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");

  const categories = useMemo(() => {
    const set = new Set<string>();
    modules.forEach((m) => set.add(m.category || "Geral"));
    return Array.from(set).sort();
  }, [modules]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return modules.filter((m) => {
      const matchCat = category === "ALL" || (m.category || "Geral") === category;
      const matchSearch =
        !q ||
        (m.name || "").toLowerCase().includes(q) ||
        (m.route || "").toLowerCase().includes(q) ||
        (m.description || "").toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [modules, search, category]);

  return (
    <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card shadow-xs flex flex-col border border-slate-200 dark:border-night-line overflow-hidden">
      <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800">
        <div className="flex items-center gap-2 flex-wrap">
          <Boxes className="w-4 h-4 text-indigo-400" />
          <h3 className="text-sm font-bold uppercase tracking-wider">Módulos de Testes Dinâmicos</h3>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
            {projectName}
          </span>
          <span className="text-xs bg-white/10 px-2.5 py-0.5 font-mono text-slate-300 rounded">
            Total: {filtered.length} de {modules.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 hidden md:block" />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-xs px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="ALL">Todas as Categorias</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome ou rota..."
              className="rounded-lg border border-slate-700 bg-slate-900 text-white text-xs pl-8 pr-3 py-1.5 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 w-48 sm:w-64"
            />
          </div>
        </div>
      </div>

      <div className="p-5">
        {filtered.length === 0 ? (
          <div className="text-center py-10 text-slate-400 text-sm">
            Nenhum módulo encontrado com os filtros aplicados.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((m) => {
              const isLocked = Boolean(m.is_locked);
              return (
                <div
                  key={m.id}
                  className="group rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line hover:border-indigo-500 dark:hover:border-indigo-400 p-4 transition shadow-2xs flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] px-2 py-0.5 rounded font-bold uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/40">
                        {m.category || "Geral"}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {m.auth_type && m.auth_type !== "NONE" ? (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 inline-flex items-center gap-1">
                            <KeyRound className="w-2.5 h-2.5" />
                            {m.auth_type} ({m.auth_key_var || "ENV"})
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-slate-100 dark:bg-night-card2 text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                            <Globe className="w-2.5 h-2.5" /> Público
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => onToggleLock(m)}
                          title={
                            isLocked
                              ? "Alterações travadas — clique para destravar"
                              : "Alterações liberadas — clique para travar"
                          }
                          className={`w-6 h-6 rounded flex items-center justify-center transition cursor-pointer shrink-0 border ${
                            isLocked
                              ? "bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-400 border-amber-500/30"
                              : "bg-slate-100 dark:bg-night-card2 hover:bg-amber-500/15 text-slate-400 hover:text-amber-500 border-slate-200 dark:border-night-line"
                          }`}
                        >
                          {isLocked ? (
                            <Lock className="w-3 h-3" />
                          ) : (
                            <LockOpen className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5">
                      <h4 className="text-base font-bold text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition">
                        {m.name}
                      </h4>
                      <div className="mt-1 flex items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-[10px] shrink-0">
                          GET
                        </span>
                        <span className="truncate" title={m.route}>
                          {m.route}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                        {m.description || "Sem descrição informada."}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-night-line flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                      <span className="inline-flex items-center gap-1" title="Variações/Endpoints">
                        <Layers className="w-3 h-3" /> {m.casesCount || 1} Var.
                      </span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1" title="Status esperado">
                        <CheckCircle2 className="w-3 h-3 text-emerald-500" />{" "}
                        {m.expected_status || 200}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 ml-auto">
                      <button
                        type="button"
                        onClick={() => onRunModule(m)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" /> Executar
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditModule(m)}
                        title={isLocked ? "Visualizar módulo (travado)" : "Editar módulo"}
                        className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-night-card2 rounded transition cursor-pointer"
                      >
                        {isLocked ? <Eye className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDuplicateModule(m)}
                        title="Duplicar módulo"
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-night-card2 rounded transition cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onDeleteModule(m)}
                        title={isLocked ? "Módulo travado — destrave para excluir" : "Excluir módulo"}
                        className={`p-1.5 rounded transition ${
                          isLocked
                            ? "text-slate-400 opacity-30 cursor-not-allowed"
                            : "text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-night-card2 cursor-pointer"
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
