import { BarChart3, Database, FileText, RefreshCw, Server, Trash2 } from "lucide-react";
import type { TestRunSummary } from "../types";

interface HistoryPanelProps {
  runs: TestRunSummary[];
  projectName: string;
  serverFilter: string;
  onChangeServerFilter: (value: string) => void;
  onInspectRun: (runId: number) => void;
  onOpenStats: () => void;
  onRefresh: () => void;
  onClearHistory: () => void;
}

export function HistoryPanel({
  runs,
  projectName,
  serverFilter,
  onChangeServerFilter,
  onInspectRun,
  onOpenStats,
  onRefresh,
  onClearHistory,
}: HistoryPanelProps) {
  return (
    <div className="prometheus-surface rounded-xl bg-white dark:bg-night-card shadow-xs flex flex-col border border-slate-200 dark:border-night-line overflow-hidden">
      <div className="bg-slate-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider">
              Histórico Persistido (SQLite)
            </h3>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
              {projectName}
            </span>
            <span className="text-xs bg-white/10 px-2 py-0.5 font-mono text-slate-300 rounded">
              {runs.length} registro(s)
            </span>
          </div>

          <div className="flex items-center gap-1.5 pl-0 sm:pl-3 border-l-0 sm:border-l border-slate-800">
            <Server className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={serverFilter}
              onChange={(e) => onChangeServerFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 text-white text-xs px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="ALL">Todos os Servidores</option>
              <option value="LOCAL">LOCAL</option>
              <option value="DEV">DEV</option>
              <option value="PROD">PROD</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onOpenStats}
            className="px-3 py-1.5 rounded-lg text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition flex items-center gap-1.5 cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5" /> Ver Estatísticas
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="px-2.5 py-1.5 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </button>
          <button
            type="button"
            onClick={onClearHistory}
            className="px-2.5 py-1.5 rounded-lg text-xs bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-300 transition flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Limpar Histórico
          </button>
        </div>
      </div>

      <div className="p-4 overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-night-line uppercase text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-night-bg">
              <th className="py-2.5 px-3">Data / Hora</th>
              <th className="py-2.5 px-3">Servidor</th>
              <th className="py-2.5 px-3">Módulo de Teste</th>
              <th className="py-2.5 px-3">Categoria</th>
              <th className="py-2.5 px-3 text-center">Status</th>
              <th className="py-2.5 px-3 text-center font-bold">Aprov. / Avisos / Falhas</th>
              <th className="py-2.5 px-3 text-center">Duração</th>
              <th className="py-2.5 px-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-night-line text-slate-700 dark:text-slate-300 font-mono">
            {runs.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-400 font-sans italic">
                  Nenhum teste encontrado para o servidor selecionado ({serverFilter}).
                </td>
              </tr>
            ) : (
              runs.map((run) => {
                const statusClass =
                  run.status === "passed"
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                    : run.status === "warning"
                    ? "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30"
                    : "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30";
                const statusLabel =
                  run.status === "passed"
                    ? "Aprovado"
                    : run.status === "warning"
                    ? "Com avisos"
                    : "Com falhas";

                return (
                  <tr
                    key={run.id}
                    className="hover:bg-slate-50 dark:hover:bg-night-card2 transition"
                  >
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(run.created_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-slate-800 text-slate-300">
                        {run.server_type || "LOCAL"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-100 font-sans">
                      {run.module_name}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 text-[11px] font-sans font-semibold">
                      {(run.module_type || "").trim() || "--"}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border ${statusClass}`}
                      >
                        {statusLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <span className="text-emerald-500 font-bold">{run.passed_count || 0}</span> /{" "}
                      <span className="text-amber-500 font-bold">{run.warning_count || 0}</span> /{" "}
                      <span className="text-rose-500 font-bold">{run.failed_count || 0}</span>
                    </td>
                    <td className="py-2.5 px-3 text-center text-slate-400">
                      {run.duration_ms || 0} ms
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectRun(run.id)}
                        className="px-2.5 py-1 rounded-lg text-xs bg-indigo-500/15 hover:bg-indigo-600 text-indigo-600 hover:text-white dark:text-indigo-300 font-sans font-semibold transition inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" /> Ver Logs
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
