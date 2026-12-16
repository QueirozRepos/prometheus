import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { getAccentStyle, getPluginIcon } from "../core/plugin-visuals";
import type { PluginRecord } from "../core/types";

interface PluginTabBarProps {
  openPlugins: PluginRecord[];
  activeTabId: string | null;
  canDetach?: boolean;
  onSelectTab: (pluginId: string | null) => void;
  onCloseTab: (pluginId: string) => void;
  onCloseAllTabs: () => void;
  onReorderTabs: (fromPluginId: string, toPluginId: string) => void;
  onDetachTab?: (pluginId: string) => void;
}

interface DragState {
  pluginId: string;
  pluginName: string;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  active: boolean;
  willDetach: boolean;
}

export function PluginTabBar({
  openPlugins,
  activeTabId,
  canDetach = false,
  onSelectTab,
  onCloseTab,
  onCloseAllTabs,
  onReorderTabs,
  onDetachTab,
}: PluginTabBarProps) {
  const navRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [dragState, setDragState] = useState<DragState | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      const movedEnough = dragState.active || Math.hypot(dx, dy) > 6;

      if (!movedEnough) return;

      const navRect = navRef.current?.getBoundingClientRect();
      const outsideViewport =
        e.clientX < 0 ||
        e.clientY < 0 ||
        e.clientX > window.innerWidth ||
        e.clientY > window.innerHeight;
      const farFromTabBar = navRect
        ? e.clientY < navRect.top - 48 || e.clientY > navRect.bottom + 80
        : false;
      const willDetach = canDetach && Boolean(onDetachTab) && (outsideViewport || farFromTabBar);

      if (!willDetach) {
        for (const plugin of openPlugins) {
          if (plugin.id === dragState.pluginId) continue;
          const el = tabRefs.current.get(plugin.id);
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (e.clientX >= rect.left && e.clientX <= rect.right) {
            onReorderTabs(dragState.pluginId, plugin.id);
            break;
          }
        }
      }

      setDragState((prev) =>
        prev
          ? {
              ...prev,
              currentX: e.clientX,
              currentY: e.clientY,
              active: true,
              willDetach,
            }
          : null
      );
    };

    const handlePointerUp = () => {
      if (dragState.active) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);

        if (dragState.willDetach && onDetachTab) {
          onDetachTab(dragState.pluginId);
        }
      }
      setDragState(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [dragState, openPlugins, canDetach, onDetachTab, onReorderTabs]);

  if (openPlugins.length === 0) return null;

  const isDashboardActive = activeTabId === null;

  const handleTabPointerDown = (e: ReactPointerEvent<HTMLDivElement>, plugin: PluginRecord) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    setDragState({
      pluginId: plugin.id,
      pluginName: plugin.name,
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      active: false,
      willDetach: false,
    });
  };

  return (
    <nav
      ref={navRef}
      aria-label="Abas de plugins abertos"
      className="sticky top-14 sm:top-16 z-30 bg-white/95 dark:bg-night-card/95 backdrop-blur-sm border-b border-slate-200 dark:border-night-line shadow-2xs"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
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

            const isDraggingThis = dragState?.active && dragState.pluginId === plugin.id;

            return (
              <div
                key={plugin.id}
                ref={(el) => {
                  if (el) tabRefs.current.set(plugin.id, el);
                  else tabRefs.current.delete(plugin.id);
                }}
                role="tab"
                aria-selected={isActive}
                tabIndex={0}
                onPointerDown={(e) => handleTabPointerDown(e, plugin)}
                onClick={() => {
                  if (suppressClickRef.current) return;
                  onSelectTab(plugin.id);
                }}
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
                title={`${plugin.name} (v${plugin.version}) — Arraste para reordenar${canDetach ? " ou para fora para abrir em nova janela" : ""}`}
                className={`group shrink-0 inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-medium transition cursor-grab active:cursor-grabbing border max-w-[240px] select-none ${
                  isDraggingThis ? "opacity-60 scale-95 ring-2 ring-[var(--brand-primary)]" : ""
                } ${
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
                {canDetach && onDetachTab && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDetachTab(plugin.id);
                    }}
                    aria-label={`Abrir ${plugin.name} em nova janela`}
                    title="Abrir em nova janela"
                    className={`w-5 h-5 rounded-md hidden group-hover:inline-flex items-center justify-center shrink-0 transition cursor-pointer ${
                      isActive
                        ? "text-slate-600 dark:text-slate-200 hover:bg-black/10 dark:hover:bg-white/15"
                        : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-black/5 dark:hover:bg-white/10"
                    }`}
                  >
                    <wa-icon name="arrow-up-right-from-square" className="text-[10px]" />
                  </button>
                )}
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

      {dragState?.active && dragState.willDetach && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg border border-white/15 flex items-center gap-2"
          style={{
            left: Math.min(Math.max(12, dragState.currentX + 12), window.innerWidth - 240),
            top: Math.min(Math.max(12, dragState.currentY + 12), window.innerHeight - 48),
          }}
        >
          <wa-icon name="arrow-up-right-from-square" />
          <span>Solte para abrir &ldquo;{dragState.pluginName}&rdquo; em nova janela</span>
        </div>
      )}
    </nav>
  );
}
