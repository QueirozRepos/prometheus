import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { AddPluginModal } from "./components/AddPluginModal";
import { AuthScreen } from "./components/AuthScreen";
import { GithubPluginsModal } from "./components/GithubPluginsModal";
import { Header } from "./components/Header";
import { PluginTabBar } from "./components/PluginTabBar";
import { PluginWorkspace } from "./components/PluginWorkspace";
import { ServerStatusModal } from "./components/ServerStatusModal";
import { SettingsModal } from "./components/SettingsModal";
import { localApi } from "./core/api";
import {
  applyAppearance,
  isThemeDark,
  loadStoredAppearance,
  normalizeAppearance,
  type AppearanceSettings,
} from "./core/appearance";
import { clearAuthToken, getAuthToken, UNAUTHORIZED_EVENT } from "./core/auth";
import { getBuiltinManifests } from "./core/plugin-registry";
import type { AuthUser, CreatePluginPayload, PluginRecord, ServerHealth } from "./core/types";
import {
  APP_VERSION,
  checkForUpdates,
  installUpdate,
  type UpdateCheckResult,
} from "./core/version";
import {
  DOCK_PLUGIN_EVENT,
  detachPluginToWindow,
  dockPluginToMainWindow,
  getDetachedPluginIdFromUrl,
  isCurrentWindowOverMainTabBar,
  isTauriDesktop,
} from "./core/window-tabs";
import { Dashboard } from "./pages/Dashboard";

interface ToastMessage {
  id: number;
  message: string;
  variant: "info" | "success" | "error";
}

export default function App() {
  const [appearance, setAppearance] = useState<AppearanceSettings>(() => {
    const stored = loadStoredAppearance();
    applyAppearance(stored);
    return stored;
  });

  const [apiBaseUrl, setApiBaseUrl] = useState(() =>
    typeof window !== "undefined" &&
    window.location.protocol.startsWith("http") &&
    window.location.port !== "1420" &&
    window.location.port !== "5173"
      ? window.location.origin
      : "http://127.0.0.1:47821"
  );
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(() => Boolean(getAuthToken()));
  const [plugins, setPlugins] = useState<PluginRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingHealth, setRefreshingHealth] = useState(false);

  const [openPluginIds, setOpenPluginIds] = useState<string[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const detachedPluginId = getDetachedPluginIdFromUrl();
  const canDetachTabs = isTauriDesktop();
  const dockingInProgressRef = useRef(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (message: string, variant: "info" | "success" | "error" = "info") => {
      const id = Date.now() + Math.random();
      setToasts((prev) => {
        // Evita duplicar exatamente a mesma mensagem consecutiva
        if (prev.some((t) => t.message === message && t.variant === variant)) return prev;
        return [...prev.slice(-3), { id, message, variant }];
      });
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const handleAppearanceChange = useCallback((next: AppearanceSettings) => {
    setAppearance(next);
    applyAppearance(next);
    localApi.putSetting("appearance", next).catch(() => {});
  }, []);

  const bootstrap = useCallback(async () => {
    setRefreshingHealth(true);
    try {
      const url = await localApi.resolveBaseUrl();
      setApiBaseUrl(url);

      let healthData: ServerHealth | null = null;
      let lastHealthErr: unknown = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          healthData = await localApi.getHealth();
          break;
        } catch (err) {
          lastHealthErr = err;
          if (attempt < 4) {
            await new Promise((r) => setTimeout(r, 300));
          }
        }
      }
      if (!healthData) {
        throw lastHealthErr ?? new Error("Não foi possível conectar ao servidor local.");
      }
      setHealth(healthData);
      setServerError(null);

      const token = getAuthToken();
      if (!token) {
        setUser(null);
        setAuthChecking(false);
        setLoading(false);
        return;
      }

      const currentUser = await localApi.getMe();
      setUser(currentUser);
      setAuthChecking(false);

      // Carrega aparência salva no SQLite da conta caso exista
      localApi
        .getSettings()
        .then((settings) => {
          if (settings?.appearance && typeof settings.appearance === "object") {
            const normalized = normalizeAppearance(
              settings.appearance as Partial<AppearanceSettings>
            );
            setAppearance(normalized);
            applyAppearance(normalized);
          }
        })
        .catch(() => {});

      const manifests = getBuiltinManifests();
      const synced = await localApi.syncBuiltinPlugins(manifests);
      setPlugins(synced);

      const updatedHealth = await localApi.getHealth();
      setHealth(updatedHealth);

      localApi
        .listBackups()
        .then((backups) => {
          if (backups.length > 0) {
            notify(
              `${backups.length} backup(s) de banco .db anterior(es) disponível(is) em Status do Servidor.`,
              "info"
            );
          }
        })
        .catch(() => {});
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Não foi possível conectar ao servidor local.";
      if (msg.includes("401") || msg.includes("Autenticação") || msg.includes("Sessão")) {
        clearAuthToken();
        setUser(null);
      } else {
        setServerError(msg);
      }
      setAuthChecking(false);
    } finally {
      setLoading(false);
      setRefreshingHealth(false);
    }
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setPlugins([]);
      setOpenPluginIds([]);
      setActiveTabId(null);
      setAuthChecking(false);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const handleLogout = useCallback(async () => {
    await localApi.logout();
    clearAuthToken();
    setUser(null);
    setPlugins([]);
    setOpenPluginIds([]);
    setActiveTabId(null);
    notify("Sessão encerrada com sucesso.", "info");
  }, [notify]);

  const handleCheckUpdate = useCallback(
    async (silent = false) => {
      setCheckingUpdate(true);
      try {
        const res = await checkForUpdates();
        setUpdateInfo(res);
        if (!silent) {
          if (res.status === "update-available") {
            notify(`Nova versão v${res.latestVersion} disponível no GitHub!`, "success");
          } else if (res.status === "up-to-date") {
            notify(`Você já está na versão mais recente (v${APP_VERSION}).`, "info");
          } else if (res.errorMessage) {
            notify(res.errorMessage, "error");
          }
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [notify]
  );

  const handleInstallUpdate = useCallback(async () => {
    if (!updateInfo || updateInfo.status !== "update-available") return;
    setUpdatingApp(true);
    try {
      const res = await installUpdate(updateInfo);
      if (res.mode === "installer-started") {
        notify("Instalador iniciado! O Prometheus será atualizado.", "success");
      } else {
        notify(
          updateInfo.downloadUrl
            ? "Download da atualização iniciado no navegador."
            : "Nenhum instalador direto anexado a esta release. Página da release aberta no navegador.",
          "info"
        );
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Não foi possível iniciar a atualização.",
        "error"
      );
    } finally {
      setUpdatingApp(false);
    }
  }, [updateInfo, notify]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  // Verificação silenciosa de atualizações no GitHub ao iniciar
  useEffect(() => {
    const timer = setTimeout(() => {
      handleCheckUpdate(true);
    }, 2500);
    return () => clearTimeout(timer);
  }, [handleCheckUpdate]);

  const handleOpenPlugin = useCallback(
    async (plugin: PluginRecord) => {
      const alreadyOpen = openPluginIds.includes(plugin.id);
      if (!alreadyOpen) {
        setOpenPluginIds((prev) => (prev.includes(plugin.id) ? prev : [...prev, plugin.id]));
      }
      setActiveTabId(plugin.id);

      if (!alreadyOpen) {
        try {
          const updated = await localApi.recordPluginOpen(plugin.id);
          setPlugins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        } catch {}
      }
    },
    [openPluginIds]
  );

  const handleCloseTab = useCallback((pluginId: string) => {
    setOpenPluginIds((prev) => {
      const idx = prev.indexOf(pluginId);
      if (idx === -1) return prev;
      const next = prev.filter((id) => id !== pluginId);
      setActiveTabId((currentActive) => {
        if (currentActive !== pluginId) return currentActive;
        if (next.length === 0) return null;
        return next[Math.max(0, idx - 1)] ?? null;
      });
      return next;
    });
  }, []);

  const handleCloseAllTabs = useCallback(() => {
    setOpenPluginIds([]);
    setActiveTabId(null);
  }, []);

  const handleReorderTabs = useCallback((fromPluginId: string, toPluginId: string) => {
    if (fromPluginId === toPluginId) return;
    setOpenPluginIds((prev) => {
      const fromIdx = prev.indexOf(fromPluginId);
      const toIdx = prev.indexOf(toPluginId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const handleDetachTab = useCallback(
    async (pluginId: string) => {
      const target = plugins.find((p) => p.id === pluginId);
      if (!target) return;
      try {
        await detachPluginToWindow(target);
        handleCloseTab(pluginId);
        notify(`"${target.name}" aberto em nova janela.`, "info");
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Não foi possível abrir janela destacada.",
          "error"
        );
      }
    },
    [plugins, handleCloseTab, notify]
  );

  // Janela principal: escuta quando uma janela destacada pede para fixar de volta
  useEffect(() => {
    if (detachedPluginId || !canDetachTabs) return;
    let unlisten: (() => void) | null = null;
    listen<{ pluginId: string }>(DOCK_PLUGIN_EVENT, (event) => {
      const pluginId = event.payload?.pluginId;
      if (!pluginId) return;
      setOpenPluginIds((prev) => (prev.includes(pluginId) ? prev : [...prev, pluginId]));
      setActiveTabId(pluginId);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, [detachedPluginId, canDetachTabs]);

  // Janela destacada: detecta quando é arrastada sobre a barra superior da janela principal para fixar de volta
  useEffect(() => {
    if (!detachedPluginId || !canDetachTabs) return;
    let unlistenMoved: (() => void) | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let armed = false;
    const armTimer = setTimeout(() => {
      armed = true;
    }, 800);

    try {
      const win = getCurrentWebviewWindow();
      win
        .onMoved(() => {
          if (!armed || dockingInProgressRef.current) return;
          if (settleTimer) clearTimeout(settleTimer);
          settleTimer = setTimeout(async () => {
            if (dockingInProgressRef.current) return;
            const overMain = await isCurrentWindowOverMainTabBar();
            if (overMain) {
              dockingInProgressRef.current = true;
              await dockPluginToMainWindow(detachedPluginId);
            }
          }, 350);
        })
        .then((fn) => {
          unlistenMoved = fn;
        })
        .catch(() => {});
    } catch {
      // ignore outside Tauri
    }

    return () => {
      clearTimeout(armTimer);
      if (settleTimer) clearTimeout(settleTimer);
      if (unlistenMoved) unlistenMoved();
    };
  }, [detachedPluginId, canDetachTabs]);

  const handleTogglePin = async (plugin: PluginRecord) => {
    try {
      const updated = await localApi.updatePlugin(plugin.id, { pinned: !plugin.pinned });
      setPlugins((prev) =>
        prev
          .map((p) => (p.id === updated.id ? updated : p))
          .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder)
      );
      notify(updated.pinned ? `"${updated.name}" fixado no topo.` : `"${updated.name}" desafixado.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar plugin.", "error");
    }
  };

  const handleToggleEnabled = async (plugin: PluginRecord) => {
    try {
      const updated = await localApi.updatePlugin(plugin.id, { enabled: !plugin.enabled });
      setPlugins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      notify(updated.enabled ? `"${updated.name}" ativado.` : `"${updated.name}" desativado.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao alternar status.", "error");
    }
  };

  const handleCreatePlugin = async (payload: CreatePluginPayload) => {
    const created = await localApi.createPlugin(payload);
    setPlugins((prev) =>
      [...prev, created].sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder
      )
    );
    const updatedHealth = await localApi.getHealth().catch(() => null);
    if (updatedHealth) setHealth(updatedHealth);
    notify(`Plugin "${created.name}" acoplado e salvo no SQLite!`, "success");
  };

  const handleDeletePlugin = async (plugin: PluginRecord) => {
    try {
      await localApi.deletePlugin(plugin.id);
      setPlugins((prev) => prev.filter((p) => p.id !== plugin.id));
      handleCloseTab(plugin.id);
      notify(`Plugin "${plugin.name}" removido.`, "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover plugin.", "error");
    }
  };

  const handleGoDashboard = useCallback(() => setActiveTabId(null), []);
  const openPlugins = openPluginIds
    .map((id) => plugins.find((p) => p.id === id))
    .filter((p): p is PluginRecord => Boolean(p));
  const activePlugin = openPlugins.find((p) => p.id === activeTabId) ?? null;
  const resolvedThemeMode: "light" | "dark" = isThemeDark(appearance.theme) ? "dark" : "light";

  if (authChecking) {
    return (
      <div className="prometheus-themed min-h-screen flex flex-col items-center justify-center gap-3 bg-app-bg dark:bg-night-bg text-slate-500 dark:text-slate-400 text-sm">
        <wa-spinner style={{ fontSize: "1.75rem" }} />
        <span>Validando sessão Prometheus...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        health={health}
        serverError={serverError}
        onRetryHealth={bootstrap}
        onAuthenticated={(authenticatedUser) => {
          setUser(authenticatedUser);
          notify(`Bem-vindo, ${authenticatedUser?.username ?? "usuário"}!`, "success");
          bootstrap();
        }}
      />
    );
  }

  if (detachedPluginId) {
    const detachedPlugin = plugins.find((p) => p.id === detachedPluginId) ?? null;

    return (
      <div className="prometheus-themed min-h-screen flex flex-col bg-app-bg dark:bg-night-bg text-slate-800 dark:text-slate-100 transition-colors duration-200">
        <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-night-card/95 backdrop-blur-sm border-b border-slate-200 dark:border-night-line px-4 flex items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/icon.png" alt="Prometheus" className="w-6 h-6 object-contain shrink-0" />
            <span className="font-semibold text-sm truncate">
              {detachedPlugin ? detachedPlugin.name : "Janela destacada"}
            </span>
            <span className="hidden md:inline text-[11px] text-slate-500 dark:text-slate-400 truncate">
              • Arraste sobre a barra superior do Prometheus ou clique para fixar de volta
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <wa-button
              size="s"
              variant="brand"
              onClick={() => {
                dockingInProgressRef.current = true;
                void dockPluginToMainWindow(detachedPluginId);
              }}
            >
              <wa-icon slot="start" name="thumbtack" />
              Fixar de volta
            </wa-button>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {loading ? (
            <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
              <wa-spinner />
              <span>Carregando ferramenta...</span>
            </div>
          ) : detachedPlugin ? (
            <PluginWorkspace
              plugin={detachedPlugin}
              apiBaseUrl={apiBaseUrl}
              theme={resolvedThemeMode}
              appearance={appearance}
              onBack={() => {
                dockingInProgressRef.current = true;
                void dockPluginToMainWindow(detachedPluginId);
              }}
              onCloseTab={() => {
                void getCurrentWebviewWindow().close();
              }}
              onNotify={notify}
            />
          ) : (
            <wa-callout variant="warning">
              <wa-icon slot="icon" name="triangle-exclamation" />
              <span className="text-xs">Plugin &ldquo;{detachedPluginId}&rdquo; não encontrado.</span>
            </wa-callout>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="prometheus-themed min-h-screen flex flex-col bg-app-bg dark:bg-night-bg text-slate-800 dark:text-slate-100 transition-colors duration-200">
      <Header
        health={health}
        serverError={serverError}
        updateInfo={updateInfo}
        user={user}
        onOpenServerStatus={() => setServerModalOpen(true)}
        onOpenAddPlugin={() => setAddModalOpen(true)}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onLogout={handleLogout}
        onGoHome={handleGoDashboard}
        activePluginName={activePlugin?.name}
      />

      <PluginTabBar
        openPlugins={openPlugins}
        activeTabId={activeTabId}
        canDetach={canDetachTabs}
        onSelectTab={setActiveTabId}
        onCloseTab={handleCloseTab}
        onCloseAllTabs={handleCloseAllTabs}
        onReorderTabs={handleReorderTabs}
        onDetachTab={handleDetachTab}
      />

      {serverError && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <wa-callout variant="warning" size="s">
            <wa-icon slot="icon" name="triangle-exclamation" />
            <div className="flex flex-wrap items-center justify-between gap-3 w-full">
              <span className="text-xs">
                Servidor local indisponível ({apiBaseUrl}). Abra via{" "}
                <code className="font-mono font-semibold">Prometheus.exe</code> /{" "}
                <code className="font-mono font-semibold">Prometheus.sh</code> ou{" "}
                <code className="font-mono font-semibold">npm run dev:web</code> e mantenha o
                servidor ativo.
              </span>
              <wa-button size="s" variant="warning" onClick={bootstrap}>
                Reconectar
              </wa-button>
            </div>
          </wa-callout>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 min-w-0">
        <div className={activeTabId === null ? "block" : "hidden"}>
          <Dashboard
            plugins={plugins}
            openPluginIds={openPluginIds}
            health={health}
            loading={loading}
            onOpenPlugin={handleOpenPlugin}
            onTogglePin={handleTogglePin}
            onToggleEnabled={handleToggleEnabled}
            onDeletePlugin={handleDeletePlugin}
            onOpenAddPlugin={() => setAddModalOpen(true)}
            onOpenGithubPlugins={() => setGithubModalOpen(true)}
          />
        </div>

        {openPlugins.map((plugin) => (
          <div key={plugin.id} className={activeTabId === plugin.id ? "block" : "hidden"}>
            <PluginWorkspace
              plugin={plugin}
              apiBaseUrl={apiBaseUrl}
              theme={resolvedThemeMode}
              appearance={appearance}
              onBack={handleGoDashboard}
              onCloseTab={() => handleCloseTab(plugin.id)}
              onNotify={notify}
            />
          </div>
        ))}
      </main>

      <footer className="bg-white dark:bg-night-card border-t border-slate-200 dark:border-night-line py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] px-3 text-center text-xs text-slate-500 dark:text-slate-400">
        PROMETHEUS v{APP_VERSION} &copy; 2026 — Plataforma Desktop Modular (Tauri + Servidor Local +
        SQLite)
      </footer>

      <AddPluginModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSubmit={handleCreatePlugin}
      />

      <GithubPluginsModal
        open={githubModalOpen}
        installedPlugins={plugins}
        onClose={() => setGithubModalOpen(false)}
        onNotify={notify}
      />

      <ServerStatusModal
        open={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        health={health}
        error={serverError}
        onRefresh={bootstrap}
        refreshing={refreshingHealth}
      />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        appearance={appearance}
        onChangeAppearance={handleAppearanceChange}
        updateInfo={updateInfo}
        checkingUpdate={checkingUpdate}
        updatingApp={updatingApp}
        onCheckUpdate={() => handleCheckUpdate(false)}
        onInstallUpdate={handleInstallUpdate}
      />

      {/* Toasts com Web Awesome Callout */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <wa-callout
            key={t.id}
            size="s"
            variant={t.variant === "success" ? "success" : t.variant === "error" ? "danger" : "brand"}
            className="shadow-lg"
          >
            <wa-icon
              slot="icon"
              name={
                t.variant === "success"
                  ? "circle-check"
                  : t.variant === "error"
                  ? "triangle-exclamation"
                  : "circle-info"
              }
            />
            <span className="text-xs font-medium">{t.message}</span>
          </wa-callout>
        ))}
      </div>
    </div>
  );
}
