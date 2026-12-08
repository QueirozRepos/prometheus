import { getAccentStyle, getPluginIcon } from "../core/plugin-visuals";
import type { PluginRecord } from "../core/types";

interface PluginTabBarProps {
  openPlugins: PluginRecord[];
  activeTabId: string | null;
  onSelectTab: (pluginId: string | null) => void;
  onCloseTab: (pluginId: string) => void;
  onCloseAllTabs: () => void;
}

export function PluginTabBar({
  openPlugins,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onCloseAllTabs,
}: PluginTabBarProps) {
  if (openPlugins.length === 0) return null;

  const isDashboardActive = activeTabId === null;

  return (
    <nav
      aria-label="Abas de plugins abertos"
      className="sticky top-16 z-30 bg-white/95 dark:bg-night-card/95 backdrop-blur-sm border-b border-slate-200 dark:border-night-line shadow-2xs"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Plugins abertos"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar py-1.5 min-w-0 flex-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isDashboardActive}
            onClick={() => onSelectTab(null)}
            className={`group shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer border ${
              isDashboardActive
                ? "bg-[var(--brand-soft)] text-[var(--brand-text)] border-[var(--brand-border)] shadow-2xs"
                : "bg-transparent text-slate-600 dark:text-slate-300 border-transparent hover:bg-slate-100 dark:hover:bg-night-card2"
            }`}
          >
            <wa-icon name="house" />
            <span>Dashboard</span>
          </button>

          <wa-divider orientation="vertical" className="h-5 mx-1 shrink-0" />

          {openPlugins.map((plugin) => {
            const isActive = activeTabId === plugin.id;
            const Icon = getPluginIcon(plugin.icon);
            const accent = getAccentStyle(plugin.accent);

            return (
              <div
                key={plugin.id}
                role="tab"
                aria-selected={isActive}
                tabIndex={0}
                onClick={() => onSelectTab(plugin.id)}
                onMouseDown={(e) => {
                  // Clique com o botão do meio fecha a aba (padrão desktop/navegador)
                  if (e.button === 1) {
                    e.preventDefault();
                    onCloseTab(plugin.id);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectTab(plugin.id);
                  }
                }}
                title={`${plugin.name} (v${plugin.version})`}
                className={`group shrink-0 inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer border max-w-[220px] select-none ${
                  isActive
                    ? "bg-[var(--brand-soft)] text-slate-900 dark:text-white border-[var(--brand-border)] shadow-2xs"
                    : "bg-slate-50/70 dark:bg-night-card2/50 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-night-line hover:bg-slate-100 dark:hover:bg-night-card2"
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${accent.iconBg} ${accent.iconText}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">{plugin.name}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(plugin.id);
                  }}
                  aria-label={`Fechar aba ${plugin.name}`}
                  title={`Fechar ${plugin.name}`}
                  className={`w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0 transition cursor-pointer ${
                    isActive
                      ? "text-slate-600 dark:text-slate-200 hover:bg-black/10 dark:hover:bg-white/15"
                      : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-black/5 dark:hover:bg-white/10"
                  }`}
                >
                  <wa-icon name="xmark" className="text-[11px]" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0 py-1.5">
          <wa-tag size="s" variant="neutral" appearance="outlined" className="hidden sm:inline-flex font-mono">
            {openPlugins.length} {openPlugins.length === 1 ? "aba" : "abas"}
          </wa-tag>
          {openPlugins.length > 1 && (
            <>
              <wa-tooltip for="btn-close-all-tabs">Fechar todas as abas de plugins</wa-tooltip>
              <wa-button
                id="btn-close-all-tabs"
                size="s"
                appearance="plain"
                variant="neutral"
                onClick={onCloseAllTabs}
                aria-label="Fechar todas as abas"
              >
                <wa-icon name="xmark" />
                <span className="hidden md:inline">Fechar todas</span>
              </wa-button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
