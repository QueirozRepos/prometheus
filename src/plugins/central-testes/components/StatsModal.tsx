import type { TestStatisticsData } from "../types";

interface StatsModalProps {
  open: boolean;
  onClose: () => void;
  stats: TestStatisticsData | null;
  serverFilter: string;
  onChangeServerFilter: (value: string) => void;
}

export function StatsModal({
  open,
  onClose,
  stats,
  serverFilter,
  onChangeServerFilter,
}: StatsModalProps) {
  const summary = stats?.summary;
  const services = stats?.services || [];
  const timeline = stats?.timeline || [];

  // Cálculo do gráfico de linha SVG (offline, sem CDN)
  const maxDur = Math.max(10, ...timeline.map((t) => t.duration_ms || 0));
  const chartW = 500;
  const chartH = 190;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const points = timeline.map((item, idx) => {
    const x =
      timeline.length <= 1
        ? padL + plotW / 2
        : padL + (idx / (timeline.length - 1)) * plotW;
    const y = padT + plotH - ((item.duration_ms || 0) / maxDur) * plotH;
    return { x, y, item };
  });
  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  // Cálculo do gráfico Donut SVG
  const passed = summary?.passed_runs || 0;
  const warning = summary?.warning_runs || 0;
  const failed = summary?.failed_runs || 0;
  const totalPie = passed + warning + failed;
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const segPassed = totalPie > 0 ? (passed / totalPie) * circumference : 0;
  const segWarn = totalPie > 0 ? (warning / totalPie) * circumference : 0;
  const segFail = totalPie > 0 ? (failed / totalPie) * circumference : 0;

  return (
    <wa-dialog
      open={open}
      label="Estatísticas de Execução"
      light-dismiss
      style={{ "--width": "72rem" }}
      onwa-hide={onClose}
    >
      <div slot="header-actions">
        <wa-select
          size="s"
          value={serverFilter}
          onChange={(e: Event) => onChangeServerFilter((e.target as HTMLSelectElement).value)}
        >
          <wa-option value="ALL">Todos os Servidores</wa-option>
          <wa-option value="LOCAL">LOCAL</wa-option>
          <wa-option value="DEV">DEV</wa-option>
          <wa-option value="PROD">PROD</wa-option>
        </wa-select>
      </div>

      <div className="space-y-6">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Análise agregada de taxas de sucesso, duração e falhas por módulo.
        </p>
          {/* 6 KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-3.5">
              <span className="text-xs text-slate-500 dark:text-slate-400">Taxa de Sucesso</span>
              <div className="mt-1.5 text-2xl font-bold text-emerald-500">
                {summary?.success_rate ?? 0}%
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-3.5">
              <span className="text-xs text-slate-500 dark:text-slate-400">Execuções Totais</span>
              <div className="mt-1.5 text-2xl font-bold text-slate-700 dark:text-slate-100">
                {summary?.total_runs ?? 0}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-3.5">
              <span className="text-xs text-slate-500 dark:text-slate-400">Tempo Médio</span>
              <div className="mt-1.5 text-2xl font-bold text-amber-500">
                {summary?.avg_duration ?? 0} ms
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-3.5">
              <span className="text-xs text-slate-500 dark:text-slate-400">Mais Rápido</span>
              <div className="mt-1.5 text-2xl font-bold text-emerald-500">
                {summary?.min_duration ?? 0} ms
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-3.5">
              <span className="text-xs text-slate-500 dark:text-slate-400">Mais Lento</span>
              <div className="mt-1.5 text-2xl font-bold text-rose-500">
                {summary?.max_duration ?? 0} ms
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-3.5">
              <span className="text-xs text-slate-500 dark:text-slate-400">Falhas / Avisos</span>
              <div className="mt-1.5 text-2xl font-bold text-rose-500">
                {failed} / {warning}
              </div>
            </div>
          </div>

          {/* Gráficos SVG Offline */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-3">
                Histórico de Duração (ms) — Últimas {timeline.length} execuções
              </h4>
              {timeline.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-xs text-slate-400 italic">
                  Sem dados suficientes para exibir o gráfico.
                </div>
              ) : (
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-52 overflow-visible">
                  {[0, 0.5, 1].map((frac) => {
                    const y = padT + plotH - frac * plotH;
                    const labelVal = Math.round(frac * maxDur);
                    return (
                      <g key={frac}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={chartW - padR}
                          y2={y}
                          stroke="currentColor"
                          className="text-slate-200 dark:text-slate-700"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={padL - 6}
                          y={y + 3}
                          textAnchor="end"
                          className="fill-slate-400 text-[9px] font-mono"
                        >
                          {labelVal}
                        </text>
                      </g>
                    );
                  })}
                  {points.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#6366f1"
                      strokeWidth="2"
                      points={polylinePoints}
                    />
                  )}
                  {points.map((p, i) => {
                    const fill =
                      p.item.status === "passed"
                        ? "#10b981"
                        : p.item.status === "warning"
                        ? "#f59e0b"
                        : "#f43f5e";
                    return (
                      <circle key={i} cx={p.x} cy={p.y} r="4" fill={fill}>
                        <title>{`${p.item.module_name} — ${p.item.duration_ms}ms (${p.item.status})`}</title>
                      </circle>
                    );
                  })}
                </svg>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-4 flex flex-col justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-3">
                Distribuição de Resultados
              </h4>
              {totalPie === 0 ? (
                <div className="h-48 flex items-center justify-center text-xs text-slate-400 italic">
                  Sem execuções registradas.
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-center justify-around gap-4 py-2">
                  <svg viewBox="0 0 180 180" className="w-44 h-44 -rotate-90">
                    <circle
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="transparent"
                      stroke="#10b981"
                      strokeWidth="24"
                      strokeDasharray={`${segPassed} ${circumference}`}
                    />
                    <circle
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="transparent"
                      stroke="#f59e0b"
                      strokeWidth="24"
                      strokeDasharray={`${segWarn} ${circumference}`}
                      strokeDashoffset={-segPassed}
                    />
                    <circle
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="transparent"
                      stroke="#f43f5e"
                      strokeWidth="24"
                      strokeDasharray={`${segFail} ${circumference}`}
                      strokeDashoffset={-(segPassed + segWarn)}
                    />
                  </svg>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-emerald-500" />
                      <span className="font-semibold">Aprovados:</span>
                      <span className="font-mono">
                        {passed} ({((passed / totalPie) * 100).toFixed(1)}%)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-amber-500" />
                      <span className="font-semibold">Com Avisos:</span>
                      <span className="font-mono">
                        {warning} ({((warning / totalPie) * 100).toFixed(1)}%)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-rose-500" />
                      <span className="font-semibold">Falhas:</span>
                      <span className="font-mono">
                        {failed} ({((failed / totalPie) * 100).toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Tabela Comparativa */}
          <div className="rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Comparativo por Módulo
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-night-line uppercase text-slate-500 dark:text-slate-400 bg-white dark:bg-night-card">
                    <th className="py-2.5 px-3">Módulo</th>
                    <th className="py-2.5 px-3">Categoria</th>
                    <th className="py-2.5 px-3 text-center">Execuções</th>
                    <th className="py-2.5 px-3 text-center">Taxa de Sucesso</th>
                    <th className="py-2.5 px-3 text-center">Mín.</th>
                    <th className="py-2.5 px-3 text-center">Média</th>
                    <th className="py-2.5 px-3 text-center">Máx.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-night-line">
                  {services.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400 italic">
                        Nenhuma execução registrada para comparação.
                      </td>
                    </tr>
                  ) : (
                    services.map((s) => (
                      <tr
                        key={`${s.module_id}-${s.module_type}`}
                        className="hover:bg-white dark:hover:bg-night-card"
                      >
                        <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-100">
                          {s.module_name}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                          {s.module_type || "--"}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono">{s.runs_count}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              s.success_rate >= 90
                                ? "bg-emerald-500/20 text-emerald-500"
                                : s.success_rate >= 70
                                ? "bg-amber-500/20 text-amber-500"
                                : "bg-rose-500/20 text-rose-500"
                            }`}
                          >
                            {s.success_rate}%
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center text-emerald-500 font-mono">
                          {s.min_duration} ms
                        </td>
                        <td className="py-2.5 px-3 text-center text-amber-500 font-mono font-bold">
                          {s.avg_duration} ms
                        </td>
                        <td className="py-2.5 px-3 text-center text-rose-500 font-mono">
                          {s.max_duration} ms
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
      </div>

      <div slot="footer">
        <wa-button variant="neutral" appearance="outlined" onClick={onClose}>
          Fechar
        </wa-button>
      </div>
    </wa-dialog>
  );
}
