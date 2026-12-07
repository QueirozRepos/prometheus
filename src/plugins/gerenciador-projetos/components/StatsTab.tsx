import { useMemo } from "react";
import { CheckCircle2, ClipboardCheck, Clock, FolderKanban } from "lucide-react";
import type { ManagerStatistics, TaskNode } from "../types";

interface StatsTabProps {
  stats: ManagerStatistics | null;
  tasks: TaskNode[];
}

function parseHours(timeStr: string | null | undefined): number {
  if (!timeStr) return 0;
  const num = parseFloat(timeStr);
  if (Number.isNaN(num)) return 0;
  return String(timeStr).toLowerCase().includes("d") ? num * 8 : num;
}

function summarizeTreeHours(node: TaskNode): { hours: number; total: number; done: number } {
  let hours = node.isProject ? 0 : parseHours(node.time);
  let total = node.isProject ? 0 : 1;
  let done = !node.isProject && node.status === "finalizada" ? 1 : 0;

  for (const sub of node.subtasks || []) {
    const child = summarizeTreeHours(sub);
    hours += child.hours;
    total += child.total;
    done += child.done;
  }
  return { hours, total, done };
}

export function StatsTab({ stats, tasks }: StatsTabProps) {
  const safeStats: ManagerStatistics = stats || {
    totalCount: 0,
    projectCount: 0,
    taskCount: 0,
    completedCount: 0,
    totalTimeHours: 0,
    completionRate: 0,
    statusCounts: {
      "Não Começou": 0,
      "Em Andamento": 0,
      Pausada: 0,
      Finalizada: 0,
    },
    checklistTotal: 0,
    checklistCompleted: 0,
    checklistRate: 0,
  };

  const slices = useMemo(() => {
    const raw = [
      { label: "Finalizadas", value: safeStats.statusCounts["Finalizada"] || 0, color: "#10b981" },
      { label: "Em Andamento", value: safeStats.statusCounts["Em Andamento"] || 0, color: "#3b82f6" },
      { label: "Pausadas", value: safeStats.statusCounts["Pausada"] || 0, color: "#f59e0b" },
      { label: "Não Começou", value: safeStats.statusCounts["Não Começou"] || 0, color: "#94a3b8" },
    ];
    const total = raw.reduce((acc, s) => acc + s.value, 0);
    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    return {
      total,
      radius,
      circumference,
      segments: raw.map((s) => {
        const fraction = total > 0 ? s.value / total : 0;
        const length = fraction * circumference;
        const seg = {
          ...s,
          percent: total > 0 ? Math.round(fraction * 100) : 0,
          dashArray: `${length} ${circumference - length}`,
          dashOffset: -offset,
        };
        offset += length;
        return seg;
      }),
    };
  }, [safeStats.statusCounts]);

  const projectBars = useMemo(() => {
    return tasks
      .map((root) => {
        const info = summarizeTreeHours(root);
        return {
          id: root.id,
          title: root.title,
          color: root.color || "#6366f1",
          hours: Math.round(info.hours * 10) / 10,
          total: info.total,
          done: info.done,
          pct: info.total > 0 ? Math.round((info.done / info.total) * 100) : 0,
        };
      })
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 8);
  }, [tasks]);

  const maxHours = useMemo(
    () => Math.max(1, ...projectBars.map((p) => p.hours)),
    [projectBars]
  );

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-4">
          <div className="flex items-center justify-between text-xs uppercase font-bold text-slate-500 dark:text-slate-400">
            <span>Total de Itens</span>
            <FolderKanban className="w-4 h-4 text-brand" />
          </div>
          <div className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-2">
            {safeStats.totalCount}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            {safeStats.projectCount} projeto(s) • {safeStats.taskCount} tarefa(s)
          </p>
        </article>

        <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-4">
          <div className="flex items-center justify-between text-xs uppercase font-bold text-slate-500 dark:text-slate-400">
            <span>Tempo Estimado Total</span>
            <Clock className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold text-brand mt-2">
            {safeStats.totalTimeHours}h
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            ≈ {(safeStats.totalTimeHours / 8).toFixed(1)} dia(s) úteis (8h/dia)
          </p>
        </article>

        <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-4">
          <div className="flex items-center justify-between text-xs uppercase font-bold text-slate-500 dark:text-slate-400">
            <span>Taxa de Conclusão</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2">
            {safeStats.completionRate}%
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            {safeStats.completedCount} de {safeStats.taskCount} tarefa(s) finalizadas
          </p>
        </article>

        <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-4">
          <div className="flex items-center justify-between text-xs uppercase font-bold text-slate-500 dark:text-slate-400">
            <span>Checklists Validados</span>
            <ClipboardCheck className="w-4 h-4 text-violet-500" />
          </div>
          <div className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-2">
            {safeStats.checklistRate}%
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            {safeStats.checklistCompleted}/{safeStats.checklistTotal} passos concluídos
          </p>
        </article>
      </div>

      {/* Gráficos SVG Offline */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Donut: Distribuição por Status */}
        <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-5">
          <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-4">
            Distribuição por Status
          </h4>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
            <div className="relative w-44 h-44 shrink-0">
              <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
                <circle
                  cx="80"
                  cy="80"
                  r={slices.radius}
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-night-card2"
                  strokeWidth="20"
                />
                {slices.total > 0 &&
                  slices.segments.map((seg) =>
                    seg.value > 0 ? (
                      <circle
                        key={seg.label}
                        cx="80"
                        cy="80"
                        r={slices.radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="20"
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                      />
                    ) : null
                  )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-slate-800 dark:text-slate-100">
                  {slices.total}
                </span>
                <span className="text-[10px] uppercase font-bold text-slate-400">
                  Tarefas
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2.5">
              {slices.segments.map((seg) => (
                <div
                  key={seg.label}
                  className="flex items-center justify-between text-xs gap-3"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="text-slate-700 dark:text-slate-200 font-medium truncate">
                      {seg.label}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-600 dark:text-slate-300 shrink-0">
                    {seg.value} ({seg.percent}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </article>

        {/* Barras: Carga Horária e Progresso por Projeto */}
        <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-5">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Carga Horária Estimada por Projeto
            </h4>
            <span className="text-xs font-mono font-bold text-brand">
              Total: {safeStats.totalTimeHours}h
            </span>
          </div>

          {projectBars.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-400 italic">
              Nenhum projeto ou tarefa cadastrada ainda.
            </div>
          ) : (
            <div className="space-y-3">
              {projectBars.map((p) => {
                const widthPct = Math.max(
                  p.hours > 0 ? 6 : 2,
                  Math.round((p.hours / maxHours) * 100)
                );
                return (
                  <div key={p.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="truncate">{p.title}</span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {p.hours}h • {p.done}/{p.total} ({p.pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-night-bg overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: p.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
