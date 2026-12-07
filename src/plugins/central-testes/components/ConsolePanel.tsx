import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileCode2,
  Filter,
  Link2,
  Play,
  Terminal,
  Trash2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  ExecutionReportEntry,
  ExecutiveSummaryData,
  RunLogItem,
  ScenarioResult,
  TestModule,
} from "../types";

interface ConsolePanelProps {
  modules: TestModule[];
  selectedModuleId: string;
  onSelectModuleId: (id: string) => void;
  running: boolean;
  onRunSelected: () => void;
  onRunAll: () => void;
  onClear: () => void;
  statusText: string;
  statusType: "ready" | "running" | "success" | "warning" | "error";
  summary: ExecutiveSummaryData | null;
  scenarios: ScenarioResult[];
  historicalLogs: RunLogItem[] | null;
  report: ExecutionReportEntry[];
}

export function ConsolePanel({
  modules,
  selectedModuleId,
  onSelectModuleId,
  running,
  onRunSelected,
  onRunAll,
  onClear,
  statusText,
  statusType,
  summary,
  scenarios,
  historicalLogs,
  report,
}: ConsolePanelProps) {
  const [filter, setFilter] = useState<"all" | "success" | "warning" | "error">("all");
  const [openDrawers, setOpenDrawers] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const countAll = scenarios.length;
  const countSuccess = scenarios.filter((s) => s.outcome === "success").length;
  const countWarning = scenarios.filter((s) => s.outcome === "warning").length;
  const countError = scenarios.filter((s) => s.outcome === "error").length;

  const visibleScenarios =
    filter === "all" ? scenarios : scenarios.filter((s) => s.outcome === filter);

  const copyText = async (key: string, value: unknown) => {
    try {
      const str = typeof value === "string" ? value : JSON.stringify(value, null, 2);
      await navigator.clipboard.writeText(str);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {}
  };

  const downloadReport = () => {
    const text = JSON.stringify(report, null, 2);
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio-testes-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const compliance =
    summary && summary.totalCases > 0
      ? Math.round((summary.passedCount / summary.totalCases) * 100)
      : 0;

  return (
    <>
      <div
        id="prometheus-test-console"
        className="prometheus-surface rounded-xl bg-white dark:bg-night-card shadow-xs flex flex-col border border-slate-200 dark:border-night-line overflow-hidden"
      >
        {/* Top Control Bar */}
        <div className="bg-slate-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider">Console de Execução</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedModuleId}
              onChange={(e) => onSelectModuleId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-xs px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 max-w-xs sm:max-w-md truncate"
            >
              <option value="">-- Selecione um módulo de teste --</option>
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  [{m.category || "Geral"}] {m.name} — {m.route}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={running || !selectedModuleId}
              onClick={onRunSelected}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Executar
            </button>

            <button
              type="button"
              disabled={running || modules.length === 0}
              onClick={onRunAll}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" /> Executar Todos
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 font-mono flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  statusType === "running"
                    ? "bg-amber-400 animate-ping"
                    : statusType === "error"
                    ? "bg-rose-500"
                    : statusType === "warning"
                    ? "bg-amber-400"
                    : "bg-emerald-400"
                }`}
              />
              <span className="text-slate-200">{statusText}</span>
            </span>

            {report.length > 0 && (
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="rounded-lg bg-indigo-900/40 hover:bg-indigo-800/60 border border-indigo-500/40 text-indigo-300 text-xs font-medium px-3 py-1.5 transition flex items-center gap-1.5 cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-indigo-400" />
                Relatório JSON
              </button>
            )}

            <button
              type="button"
              onClick={onClear}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-medium px-3 py-1.5 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Limpar
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-2 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-slate-500 mr-2 text-[11px] font-mono inline-flex items-center gap-1">
              <Filter className="w-3 h-3" /> Filtro:
            </span>
            {(
              [
                ["all", `Todos (${countAll})`, null],
                ["success", `Aprovados (${countSuccess})`, "bg-emerald-400"],
                ["warning", `Avisos (${countWarning})`, "bg-amber-400"],
                ["error", `Falhas (${countError})`, "bg-rose-400"],
              ] as const
            ).map(([key, label, dot]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 text-xs rounded transition flex items-center gap-1.5 cursor-pointer ${
                  filter === key
                    ? "bg-white/20 text-white font-bold"
                    : "text-blue-100/80 hover:bg-white/10"
                }`}
              >
                {dot && <span className={`w-2 h-2 rounded-full ${dot}`} />}
                {label}
              </button>
            ))}
          </div>
          <span className="text-slate-500 font-mono text-[11px]">
            Validação Unificada (Status HTTP + JSON Schema)
          </span>
        </div>

        {/* Executive Summary */}
        {summary && (
          <div className="p-4 bg-slate-950 border-b border-slate-800">
            <div className="p-3.5 bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/60 border border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-wrap">
                <span
                  className={`px-2.5 py-1 text-xs font-bold uppercase rounded border flex items-center gap-1.5 ${
                    summary.status === "failed"
                      ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                      : summary.status === "warning"
                      ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                      : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                  }`}
                >
                  {summary.status === "failed" ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : summary.status === "warning" ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  {summary.status === "failed"
                    ? "FALHAS DETECTADAS"
                    : summary.status === "warning"
                    ? "CONCLUÍDO COM AVISOS"
                    : "100% APROVADO"}
                </span>

                <div>
                  <div className="text-slate-100 font-bold text-sm flex items-center gap-2 flex-wrap">
                    <span>{summary.moduleName}</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                      {summary.targetRoute}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                    Servidor: <span className="text-blue-300 font-bold">[{summary.serverType}]</span>{" "}
                    | Tempo Total:{" "}
                    <span className="text-amber-300 font-bold">{summary.durationMs} ms</span> |
                    Conformidade:{" "}
                    <span
                      className={`font-bold ${
                        compliance === 100
                          ? "text-emerald-400"
                          : compliance >= 80
                          ? "text-amber-400"
                          : "text-rose-400"
                      }`}
                    >
                      {compliance}%
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-1 rounded bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs font-mono font-bold">
                  Aprov.: {summary.passedCount}
                </span>
                <span className="px-2.5 py-1 rounded bg-amber-950/40 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold">
                  Avisos: {summary.warningCount}
                </span>
                <span className="px-2.5 py-1 rounded bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs font-mono font-bold">
                  Falhas: {summary.failedCount}
                </span>
                {report.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(true)}
                    className="px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5" /> Relatório JSON
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Logs Area */}
        <div className="p-4 bg-slate-950">
          <div className="bg-[#0b1120] border border-slate-800 p-4 font-mono text-xs text-slate-300 overflow-y-auto max-h-[520px] min-h-[260px] space-y-2.5 rounded-lg">
            {historicalLogs ? (
              historicalLogs.length === 0 ? (
                <div className="text-slate-400 italic p-3">Nenhum log salvo nesta execução.</div>
              ) : (
                historicalLogs.map((logItem, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded bg-slate-900 border border-slate-800 text-xs font-mono space-y-1"
                  >
                    <div className="flex items-center justify-between text-slate-500 text-[10px]">
                      <span>Registro #{idx + 1}</span>
                      <span>[{logItem.time || "--"}]</span>
                    </div>
                    <div
                      className={`break-all ${
                        logItem.type === "error"
                          ? "text-rose-400"
                          : logItem.type === "warning"
                          ? "text-amber-400"
                          : "text-emerald-400"
                      }`}
                    >
                      {logItem.message}
                    </div>
                  </div>
                ))
              )
            ) : visibleScenarios.length === 0 ? (
              <div className="text-slate-400 italic flex items-center gap-2 p-3 rounded bg-slate-900/60 border border-slate-800">
                <Terminal className="w-4 h-4 text-blue-400 shrink-0" />
                <span>
                  <strong>[Console]</strong>{" "}
                  {scenarios.length === 0
                    ? "Pronto para execução. Selecione um módulo acima ou clique em Executar nos cards abaixo."
                    : "Nenhum cenário corresponde ao filtro selecionado."}
                </span>
              </div>
            ) : (
              visibleScenarios.map((sc) => {
                const drawerOpen = Boolean(openDrawers[sc.id]);
                const borderAccent =
                  sc.outcome === "success"
                    ? "border-l-emerald-500"
                    : sc.outcome === "warning"
                    ? "border-l-amber-500"
                    : "border-l-rose-500";
                const statusBadge =
                  sc.outcome === "success"
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                    : sc.outcome === "warning"
                    ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                    : "bg-rose-500/20 text-rose-300 border-rose-500/40";

                return (
                  <div
                    key={sc.id}
                    className={`p-3 rounded bg-slate-900/80 border border-slate-800 border-l-4 ${borderAccent} space-y-2`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-slate-800 text-slate-300">
                          [{sc.caseIndex}/{sc.totalCases}]
                        </span>
                        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          {sc.method}
                        </span>
                        <span className="font-bold text-slate-200">{sc.caseLabel || sc.url}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusBadge}`}
                        >
                          Status {sc.status}
                        </span>
                        <span className="px-1.5 py-0.5 text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded">
                          {sc.durationMs} ms
                        </span>
                        <span className="text-slate-500 text-[10px]">[{sc.time}]</span>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-400 break-all flex items-center gap-1.5">
                      <Link2 className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>{sc.url}</span>
                    </div>

                    {sc.issues.length > 0 ? (
                      <div className="pt-2 border-t border-slate-800 space-y-1">
                        {sc.issues.map((iss, idx) => (
                          <div
                            key={idx}
                            className={`flex items-start gap-1.5 p-1.5 rounded border text-[11px] ${
                              iss.level === "error"
                                ? "text-rose-300 bg-rose-950/40 border-rose-500/30"
                                : "text-amber-300 bg-amber-950/40 border-amber-500/30"
                            }`}
                          >
                            {iss.level === "error" ? (
                              <XCircle className="w-3.5 h-3.5 text-rose-400 mt-0.5 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 mt-0.5 shrink-0" />
                            )}
                            <span>
                              <strong className="text-slate-200">{iss.path}:</strong> {iss.msg}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-emerald-400 text-[11px]">
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          Status HTTP esperado ({sc.expectedStatus}) & estrutura de atributos 100%
                          em conformidade.
                        </span>
                      </div>
                    )}

                    {sc.responseBody !== null && sc.responseBody !== undefined && (
                      <div className="pt-1.5">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenDrawers((prev) => ({ ...prev, [sc.id]: !prev[sc.id] }))
                            }
                            className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Code2 className="w-3.5 h-3.5" />
                            {drawerOpen ? "Ocultar" : "Ver"} Payload Recebido ({sc.payloadSize})
                          </button>

                          <button
                            type="button"
                            onClick={() => copyText(sc.id, sc.responseBody)}
                            className="px-2.5 py-0.5 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedId === sc.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" /> Copiado!
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3 text-indigo-400" /> Copiar Payload
                              </>
                            )}
                          </button>
                        </div>

                        {drawerOpen && (
                          <div className="mt-2 p-2.5 rounded bg-black/60 border border-slate-800 text-[11px] text-slate-300 overflow-x-auto max-h-56">
                            <pre className="leading-relaxed whitespace-pre">
                              {typeof sc.responseBody === "string"
                                ? sc.responseBody
                                : JSON.stringify(sc.responseBody, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Modal Relatório JSON */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-night-card border border-slate-300 dark:border-night-line w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden rounded-xl">
            <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-3">
                <FileCode2 className="w-5 h-5 text-indigo-400" />
                <div>
                  <h3 className="text-base font-bold uppercase tracking-wide">
                    Relatório Consolidado dos Testes (JSON)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Exportação estruturada com status, tempos, tamanhos e schemas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="text-slate-400 hover:text-white p-1.5 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="px-2.5 py-1 rounded bg-indigo-500/10 text-indigo-500 dark:text-indigo-400 border border-indigo-500/20 font-bold font-mono">
                  {report.length} teste{report.length !== 1 ? "s" : ""} no relatório
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText("report", report)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-lg border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedId === "report" ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" /> Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-indigo-400" /> Copiar JSON
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={downloadReport}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Baixar .json
                  </button>
                </div>
              </div>

              <pre className="p-4 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-mono text-xs overflow-x-auto max-h-[500px] leading-relaxed whitespace-pre select-text">
                {JSON.stringify(report, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
