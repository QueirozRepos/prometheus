import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PluginContext, PluginModule } from "../../core/types";
import { createTestsApi } from "./api";
import { ConsolePanel } from "./components/ConsolePanel";
import { CredentialsModal } from "./components/CredentialsModal";
import { HistoryPanel } from "./components/HistoryPanel";
import { HostBar } from "./components/HostBar";
import { ModuleModal } from "./components/ModuleModal";
import { ModulesGrid } from "./components/ModulesGrid";
import { ProjectsModal } from "./components/ProjectsModal";
import { StatsModal } from "./components/StatsModal";
import { executeModuleTests } from "./runner";
import type {
  ApiCredential,
  ExecutionReportEntry,
  ExecutiveSummaryData,
  RunLogItem,
  ScenarioResult,
  TestEnvironment,
  TestModule,
  TestProject,
  TestRunSummary,
  TestStatisticsData,
} from "./types";

function CentralTestesPlugin({ ctx }: { ctx: PluginContext }) {
  const api = useMemo(() => createTestsApi(ctx.apiBaseUrl), [ctx.apiBaseUrl]);
  const notifyRef = useRef(ctx.notify);
  notifyRef.current = ctx.notify;

  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [projects, setProjects] = useState<TestProject[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string>(() => {
    try {
      return localStorage.getItem("prometheus:tests:project") || "site";
    } catch {
      return "site";
    }
  });
  const [modules, setModules] = useState<TestModule[]>([]);
  const [credentials, setCredentials] = useState<ApiCredential[]>([]);
  const [environments, setEnvironments] = useState<TestEnvironment[]>([]);
  const [activeEnvId, setActiveEnvId] = useState<number | null>(null);
  const [runs, setRuns] = useState<TestRunSummary[]>([]);
  const [historyServerFilter, setHistoryServerFilter] = useState("ALL");

  // Console state
  const [selectedRunnerId, setSelectedRunnerId] = useState("");
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState("Pronto");
  const [statusType, setStatusType] = useState<
    "ready" | "running" | "success" | "warning" | "error"
  >("ready");
  const [summary, setSummary] = useState<ExecutiveSummaryData | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioResult[]>([]);
  const [historicalLogs, setHistoricalLogs] = useState<RunLogItem[] | null>(null);
  const [report, setReport] = useState<ExecutionReportEntry[]>([]);

  // Modals
  const [moduleModalOpen, setModuleModalOpen] = useState(false);
  const [editingModule, setEditingModule] = useState<TestModule | null>(null);
  const [credsModalOpen, setCredsModalOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [statsServerFilter, setStatsServerFilter] = useState("ALL");
  const [statsData, setStatsData] = useState<TestStatisticsData | null>(null);

  const activeEnv = useMemo(() => {
    if (environments.length === 0) return null;
    if (activeEnvId) {
      const found = environments.find((e) => e.id === activeEnvId);
      if (found) return found;
    }
    return environments[0];
  }, [environments, activeEnvId]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === currentProjectId) || projects[0],
    [projects, currentProjectId]
  );

  const loadProjects = useCallback(async () => {
    try {
      const list = await api.listProjects();
      setProjects(list);
      setConnectionError(null);
      setCurrentProjectId((curr) => {
        if (list.length > 0 && !list.some((p) => p.id === curr)) {
          const def = list.find((p) => p.is_default) || list[0];
          return def.id;
        }
        return curr;
      });
    } catch (err) {
      setConnectionError(
        err instanceof Error ? err.message : "Erro ao conectar ao servidor local."
      );
    }
  }, [api]);

  const loadProjectScopedData = useCallback(
    async (projId: string, serverFilter = "ALL") => {
      try {
        const [mods, creds, envs, runList] = await Promise.all([
          api.listModules(projId),
          api.listCredentials(projId),
          api.listEnvironments(projId),
          api.listRuns(projId, serverFilter),
        ]);
        setConnectionError(null);
        setModules(mods);
        setCredentials(creds);
        setEnvironments(envs);
        setRuns(runList);
        setSelectedRunnerId((prev) =>
          mods.length > 0 && !mods.some((m) => m.id === prev) ? mods[0].id : prev
        );
      } catch (err) {
        setConnectionError(
          err instanceof Error
            ? err.message
            : "Erro ao carregar dados da Central de Testes."
        );
      }
    },
    [api]
  );

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (currentProjectId) {
      loadProjectScopedData(currentProjectId, historyServerFilter);
    }
  }, [currentProjectId, historyServerFilter, loadProjectScopedData]);

  const loadStats = useCallback(
    async (serverFilter = statsServerFilter) => {
      try {
        const data = await api.getStatistics(currentProjectId, serverFilter);
        setStatsData(data);
      } catch (err) {
        notifyRef.current(
          err instanceof Error ? err.message : "Erro ao carregar estatísticas",
          "error"
        );
      }
    },
    [api, currentProjectId, statsServerFilter]
  );

  useEffect(() => {
    if (statsModalOpen) loadStats(statsServerFilter);
  }, [statsModalOpen, statsServerFilter, loadStats]);

  const clearConsole = () => {
    setScenarios([]);
    setHistoricalLogs(null);
    setSummary(null);
    setReport([]);
    setStatusText("Pronto");
    setStatusType("ready");
  };

  const handleChangeProject = (nextId: string) => {
    setCurrentProjectId(nextId);
    setActiveEnvId(null);
    clearConsole();
    try {
      localStorage.setItem("prometheus:tests:project", nextId);
    } catch {}
  };

  const handleRunModule = async (mod: TestModule) => {
    setSelectedRunnerId(mod.id);
    setRunning(true);
    setHistoricalLogs(null);
    setScenarios([]);
    setSummary(null);
    setReport([]);

    document
      .getElementById("prometheus-test-console")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });

    try {
      await executeModuleTests({
        api,
        moduleData: mod,
        activeEnv,
        projectId: currentProjectId,
        callbacks: {
          onStatus: (text, type) => {
            setStatusText(text);
            setStatusType(type);
          },
          onScenario: (sc) => setScenarios((prev) => [...prev, sc]),
          onSummary: (sum, rep) => {
            setSummary(sum);
            setReport(rep);
          },
          onRunSaved: () => {
            api.listRuns(currentProjectId, historyServerFilter).then(setRuns).catch(() => {});
          },
        },
      });
    } finally {
      setRunning(false);
    }
  };

  const handleRunAll = async () => {
    const activeMods = modules.filter((m) => m.is_active !== 0);
    if (activeMods.length === 0) {
      ctx.notify("Nenhum módulo ativo para executar.", "info");
      return;
    }
    if (!confirm(`Deseja executar todos os ${activeMods.length} módulos ativos?`)) return;

    setRunning(true);
    setHistoricalLogs(null);
    setScenarios([]);
    setSummary(null);
    setReport([]);
    const startAll = performance.now();
    let gPassed = 0;
    let gWarn = 0;
    let gFail = 0;
    const gReport: ExecutionReportEntry[] = [];

    try {
      for (let i = 0; i < activeMods.length; i++) {
        const mod = activeMods[i];
        setStatusText(`Executando [${i + 1}/${activeMods.length}]: ${mod.name}...`);
        setStatusType("running");
        const res = await executeModuleTests({
          api,
          moduleData: mod,
          activeEnv,
          projectId: currentProjectId,
          callbacks: {
            onStatus: () => {},
            onScenario: (sc) => setScenarios((prev) => [...prev, sc]),
            onSummary: () => {},
          },
        });
        gPassed += res.passedCount;
        gWarn += res.warningCount;
        gFail += res.failedCount;
        gReport.push(...res.report);
      }

      const dur = Math.round(performance.now() - startAll);
      const finalStatus = gFail > 0 ? "failed" : gWarn > 0 ? "warning" : "passed";
      setReport(gReport);
      setSummary({
        moduleName: `Suíte Completa (${activeMods.length} módulos)`,
        targetRoute: "Múltiplas rotas",
        serverType: activeEnv?.type || "LOCAL",
        status: finalStatus,
        durationMs: dur,
        passedCount: gPassed,
        warningCount: gWarn,
        failedCount: gFail,
        totalCases: gPassed + gWarn + gFail,
      });
      setStatusText(
        `Suíte finalizada: ${gPassed} aprov., ${gWarn} avisos, ${gFail} falhas.`
      );
      setStatusType(finalStatus === "failed" ? "error" : finalStatus === "warning" ? "warning" : "success");
      api.listRuns(currentProjectId, historyServerFilter).then(setRuns).catch(() => {});
    } finally {
      setRunning(false);
    }
  };

  const handleInspectRun = async (runId: number) => {
    try {
      const fullRun = await api.getRunById(runId);
      setScenarios([]);
      setReport([]);
      setHistoricalLogs(fullRun.logs || []);
      const total =
        (fullRun.passed_count || 0) + (fullRun.warning_count || 0) + (fullRun.failed_count || 0);
      setSummary({
        moduleName: fullRun.module_name,
        targetRoute: fullRun.module_id,
        serverType: fullRun.server_type,
        status:
          fullRun.status === "failed"
            ? "failed"
            : fullRun.status === "warning"
            ? "warning"
            : "passed",
        durationMs: fullRun.duration_ms || 0,
        passedCount: fullRun.passed_count || 0,
        warningCount: fullRun.warning_count || 0,
        failedCount: fullRun.failed_count || 0,
        totalCases: total,
      });
      setStatusText(`Histórico [${fullRun.server_type}] (${fullRun.status.toUpperCase()})`);
      setStatusType(
        fullRun.status === "failed"
          ? "error"
          : fullRun.status === "warning"
          ? "warning"
          : "success"
      );
      document
        .getElementById("prometheus-test-console")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {
      ctx.notify("Falha ao carregar logs históricos.", "error");
    }
  };

  return (
    <div className="space-y-6">
      {connectionError && (
        <wa-callout variant="danger" size="s">
          <wa-icon slot="icon" name="triangle-exclamation" />
          <div className="flex flex-wrap items-center justify-between gap-3 w-full text-xs">
            <span>{connectionError}</span>
            <wa-button
              size="s"
              variant="danger"
              onClick={() => {
                loadProjects();
                loadProjectScopedData(currentProjectId, historyServerFilter);
              }}
            >
              <wa-icon slot="start" name="arrows-rotate" />
              Tentar novamente
            </wa-button>
          </div>
        </wa-callout>
      )}

      {/* Toolbar Superior da Central de Testes */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Suite dinâmica de testes HTTP + validação JSON Schema + cofre de credenciais no SQLite.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <wa-button
            size="s"
            variant="brand"
            onClick={() => {
              setEditingModule(null);
              setModuleModalOpen(true);
            }}
          >
            <wa-icon slot="start" name="plus" />
            Novo Módulo de Teste
          </wa-button>

          <wa-button
            size="s"
            variant="neutral"
            appearance="outlined"
            onClick={() => setCredsModalOpen(true)}
          >
            <wa-icon slot="start" name="key" />
            Chaves no BD ({credentials.length})
          </wa-button>

          <wa-button
            size="s"
            variant="neutral"
            appearance="outlined"
            onClick={() => setStatsModalOpen(true)}
          >
            <wa-icon slot="start" name="chart-column" />
            Estatísticas
          </wa-button>
        </div>
      </div>

      {/* Projeto Ativo + Servidor Alvo (HOST) */}
      <HostBar
        projects={projects}
        currentProjectId={currentProjectId}
        onChangeProject={handleChangeProject}
        onOpenProjectsModal={() => setProjectsModalOpen(true)}
        environments={environments}
        activeEnv={activeEnv}
        onSelectEnv={(env) => setActiveEnvId(env.id)}
        onSaveEnv={async (payload) => {
          const saved = await api.saveEnvironment(payload);
          if (saved?.id) setActiveEnvId(saved.id);
          await loadProjectScopedData(currentProjectId);
          ctx.notify("Ambiente salvo no SQLite!", "success");
        }}
        onDeleteEnv={async (env) => {
          if (!confirm(`Excluir o ambiente "${env.name}" (${env.base_url})?`)) return;
          await api.deleteEnvironment(env.id);
          setActiveEnvId(null);
          await loadProjectScopedData(currentProjectId);
          ctx.notify("Ambiente excluído.", "info");
        }}
      />

      {/* Console de Execução */}
      <ConsolePanel
        modules={modules}
        selectedModuleId={selectedRunnerId}
        onSelectModuleId={setSelectedRunnerId}
        running={running}
        onRunSelected={() => {
          const mod = modules.find((m) => m.id === selectedRunnerId);
          if (mod) handleRunModule(mod);
        }}
        onRunAll={handleRunAll}
        onClear={clearConsole}
        statusText={statusText}
        statusType={statusType}
        summary={summary}
        scenarios={scenarios}
        historicalLogs={historicalLogs}
        report={report}
      />

      {/* Grade de Módulos Dinâmicos */}
      <ModulesGrid
        modules={modules}
        projectName={activeProject?.name || currentProjectId}
        onRunModule={handleRunModule}
        onEditModule={(mod) => {
          setEditingModule(mod);
          setModuleModalOpen(true);
        }}
        onDuplicateModule={async (mod) => {
          try {
            await api.duplicateModule(mod.id);
            await loadProjectScopedData(currentProjectId);
            ctx.notify(`Módulo "${mod.name}" duplicado!`, "success");
          } catch (err) {
            ctx.notify(err instanceof Error ? err.message : "Erro ao duplicar", "error");
          }
        }}
        onDeleteModule={async (mod) => {
          if (mod.is_locked) {
            ctx.notify("Destrave o módulo antes de excluir.", "error");
            return;
          }
          if (!confirm(`Remover o módulo "${mod.name}"?`)) return;
          try {
            await api.deleteModule(mod.id);
            await loadProjectScopedData(currentProjectId);
            ctx.notify(`Módulo "${mod.name}" excluído.`, "info");
          } catch (err) {
            ctx.notify(err instanceof Error ? err.message : "Erro ao excluir", "error");
          }
        }}
        onToggleLock={async (mod) => {
          const nextLocked = !Boolean(mod.is_locked);
          if (!nextLocked && !confirm(`Destravar o módulo "${mod.name}" para permitir alterações?`))
            return;
          try {
            const updated = await api.toggleModuleLock(mod.id, nextLocked);
            setModules((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
            ctx.notify(nextLocked ? "Módulo travado." : "Módulo destravado.", "info");
          } catch (err) {
            ctx.notify(err instanceof Error ? err.message : "Erro ao alterar trava", "error");
          }
        }}
      />

      {/* Histórico de Execuções */}
      <HistoryPanel
        runs={runs}
        projectName={activeProject?.name || currentProjectId}
        serverFilter={historyServerFilter}
        onChangeServerFilter={setHistoryServerFilter}
        onInspectRun={handleInspectRun}
        onOpenStats={() => setStatsModalOpen(true)}
        onRefresh={() => loadProjectScopedData(currentProjectId, historyServerFilter)}
        onClearHistory={async () => {
          if (
            !confirm(
              `Limpar o histórico de execuções do projeto [${activeProject?.name || currentProjectId}]?`
            )
          )
            return;
          await api.clearRuns(currentProjectId, historyServerFilter);
          await loadProjectScopedData(currentProjectId, historyServerFilter);
          ctx.notify("Histórico limpo com sucesso.", "info");
        }}
      />

      {/* Modais */}
      <ModuleModal
        open={moduleModalOpen}
        onClose={() => setModuleModalOpen(false)}
        editingModule={editingModule}
        projects={projects}
        currentProjectId={currentProjectId}
        credentials={credentials}
        activeEnv={activeEnv}
        api={api}
        onSaved={() => loadProjectScopedData(currentProjectId)}
        onUnlockModule={async (modId) => {
          if (!confirm("Destravar este módulo para edição?")) return false;
          const updated = await api.toggleModuleLock(modId, false);
          setModules((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          setEditingModule(updated);
          ctx.notify("Módulo destravado!", "success");
          return true;
        }}
        onOpenCredentials={() => setCredsModalOpen(true)}
        notify={ctx.notify}
      />

      <CredentialsModal
        open={credsModalOpen}
        onClose={() => setCredsModalOpen(false)}
        credentials={credentials}
        onSaveCredential={async (payload) => {
          try {
            const saved = await api.saveCredential(payload);
            await loadProjectScopedData(currentProjectId);
            ctx.notify(`Chave "${saved.var_name}" salva no SQLite!`, "success");
            return saved.var_name;
          } catch (err) {
            ctx.notify(err instanceof Error ? err.message : "Erro ao salvar chave", "error");
            return null;
          }
        }}
        onDeleteCredential={async (id) => {
          if (!confirm("Excluir esta chave do banco de dados?")) return;
          await api.deleteCredential(id);
          await loadProjectScopedData(currentProjectId);
          ctx.notify("Chave removida.", "info");
        }}
      />

      <ProjectsModal
        open={projectsModalOpen}
        onClose={() => setProjectsModalOpen(false)}
        projects={projects}
        currentProjectId={currentProjectId}
        onSelectProject={handleChangeProject}
        onSaveProject={async (editId, payload) => {
          const saved = editId
            ? await api.updateProject(editId, payload)
            : await api.createProject(payload);
          await loadProjects();
          if (saved?.id) handleChangeProject(saved.id);
          ctx.notify(`Projeto "${saved.name}" salvo!`, "success");
        }}
        onDeleteProject={async (proj) => {
          if (!confirm(`Excluir o projeto "${proj.name}"?`)) return;
          await api.deleteProject(proj.id);
          await loadProjects();
          ctx.notify("Projeto removido.", "info");
        }}
      />

      <StatsModal
        open={statsModalOpen}
        onClose={() => setStatsModalOpen(false)}
        stats={statsData}
        serverFilter={statsServerFilter}
        onChangeServerFilter={setStatsServerFilter}
      />
    </div>
  );
}

const plugin: PluginModule = {
  manifest: {
    id: "central-testes",
    name: "Central de Testes",
    description:
      "Suite completa de testes de API: projetos, módulos multi-endpoint, parâmetros globais/locais, inferência live de JSON Schema, proxy autenticado, histórico e estatísticas.",
    version: "1.0.0",
    testedForVersion: "1.0.0",
    category: "QA & Testes",
    icon: "flask",
    accent: "blue",
    sortOrder: 10,
    pinned: true,
  },
  Component: CentralTestesPlugin,
};

export default plugin;
