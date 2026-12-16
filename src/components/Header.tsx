import type { AuthUser, ServerHealth } from "../core/types";
import { APP_VERSION, type UpdateCheckResult } from "../core/version";

interface HeaderProps {
  health: ServerHealth | null;
  serverError: string | null;
  updateInfo: UpdateCheckResult | null;
  user: AuthUser | null;
  onOpenServerStatus: () => void;
  onOpenAddPlugin: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  onGoHome: () => void;
  activePluginName?: string;
}

export function Header({
  health,
  serverError,
  updateInfo,
  user,
  onOpenServerStatus,
  onOpenAddPlugin,
  onOpenSettings,
  onLogout,
  onGoHome,
  activePluginName,
}: HeaderProps) {
  const isOnline = Boolean(health?.ok && !serverError);
  const hasUpdate = updateInfo?.status === "update-available";

  return (
    <header className="sticky top-0 z-40 prometheus-header wa-dark text-white shadow-md border-b border-white/10 pt-[env(safe-area-inset-top)]">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2 sm:gap-3 group focus:outline-none text-left cursor-pointer min-w-0"
            title="Voltar ao Dashboard"
          >
            <div className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-lg bg-black/35 border border-white/15 p-1 sm:p-1.5 flex items-center justify-center shadow-sm group-hover:scale-105 transition">
              <img
                src="/icon.png"
                alt="Prometheus"
                className="w-full h-full object-contain drop-shadow-[0_0_6px_rgba(255,120,0,0.65)]"
              />
            </div>
            <div className="leading-tight min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-lg sm:text-2xl font-bold tracking-wide uppercase truncate">
                  Prometheus
                </h1>
                <wa-tag
                  size="s"
                  variant={hasUpdate ? "success" : "neutral"}
                  appearance="outlined"
                  onClick={(e: MouseEvent) => {
                    e.stopPropagation();
                    onOpenSettings();
                  }}
                  title={
                    hasUpdate
                      ? `Nova versão v${updateInfo?.latestVersion} disponível no GitHub! Clique para ver.`
                      : `Versão instalada v${APP_VERSION} — clique para verificar atualizações`
                  }
                  className="hidden sm:inline-flex cursor-pointer font-mono"
                >
                  {hasUpdate && <wa-icon slot="start" name="circle-arrow-up" />}
                  v{APP_VERSION}
                  {hasUpdate ? ` → v${updateInfo?.latestVersion}` : ""}
                </wa-tag>
              </div>
              <p className="hidden sm:block text-[11px] text-white/70 truncate">
                {activePluginName ? `Plugin ativo: ${activePluginName}` : "Motor de ferramentas de desenvolvimento"}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <wa-tooltip for="btn-server-status">
            Inspecionar servidor local e banco SQLite
          </wa-tooltip>
          <wa-button
            id="btn-server-status"
            size="s"
            appearance="outlined"
            variant={isOnline ? "neutral" : "danger"}
            onClick={onOpenServerStatus}
            className="text-white"
          >
            <span
              slot="start"
              className={`w-2 h-2 rounded-full inline-block ${isOnline ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-rose-400"
                }`}
            />
            <span className="sm:hidden font-mono text-[11px]">
              {isOnline ? "On" : "Off"}
            </span>
            <span className="hidden sm:inline font-mono text-[11px]">
              {isOnline ? `127.0.0.1:${health?.port}` : "Servidor offline"}
            </span>
            {isOnline && (
              <span className="hidden md:inline-flex items-center gap-1 pl-2 ml-2 border-l border-white/20 text-white/80">
                <wa-icon name="database" />
                SQLite
              </span>
            )}
          </wa-button>

          <wa-button size="s" variant="brand" onClick={onOpenAddPlugin}>
            <wa-icon slot="start" name="plus" />
            <span className="hidden sm:inline">Acoplar Plugin</span>
          </wa-button>

          <wa-tooltip for="btn-settings">
            Configurações de tema, bordas e atualizações
          </wa-tooltip>
          <div className="relative">
            <wa-button
              id="btn-settings"
              size="s"
              appearance="outlined"
              variant="neutral"
              onClick={onOpenSettings}
              aria-label="Configurações"
            >
              <wa-icon name="gear" />
            </wa-button>
            {hasUpdate && (
              <wa-badge
                variant="success"
                pill
                attention="pulse"
                className="absolute -top-1.5 -right-1.5 pointer-events-none"
              >
                1
              </wa-badge>
            )}
          </div>

          {user && (
            <div className="flex items-center gap-1.5 pl-2 border-l border-white/15">
              <wa-tag size="s" appearance="outlined" className="hidden md:inline-flex">
                <wa-icon slot="start" name="user" />
                {user?.username ?? ""}
              </wa-tag>
              <wa-tooltip for="btn-logout">Sair da conta</wa-tooltip>
              <wa-button
                id="btn-logout"
                size="s"
                appearance="outlined"
                variant="danger"
                onClick={onLogout}
                aria-label="Sair da conta"
              >
                <wa-icon name="right-from-bracket" />
              </wa-button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
