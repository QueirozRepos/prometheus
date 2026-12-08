import { getAccentStyle, getPluginIcon } from "../core/plugin-visuals";
import type { PluginRecord } from "../core/types";
import { APP_VERSION } from "../core/version";

interface PluginCardProps {
  plugin: PluginRecord;
  hasBuiltinCode: boolean;
  isOpen?: boolean;
  onOpen: (plugin: PluginRecord) => void;
  onTogglePin: (plugin: PluginRecord) => void;
  onToggleEnabled: (plugin: PluginRecord) => void;
  onDelete?: (plugin: PluginRecord) => void;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return "Nunca aberto";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Agora há pouco";
  if (mins < 60) return `Há ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Há ${hours}h`;
  const days = Math.floor(hours / 24);
  return `Há ${days}d`;
}

export function PluginCard({
  plugin,
  hasBuiltinCode,
  isOpen = false,
  onOpen,
  onTogglePin,
  onToggleEnabled,
  onDelete,
}: PluginCardProps) {
  const Icon = getPluginIcon(plugin.icon);
  const accent = getAccentStyle(plugin.accent);

  const kindLabel =
    plugin.kind === "builtin"
      ? hasBuiltinCode
        ? "Módulo Integrado"
        : "Sem bundle local"
      : plugin.kind === "external"
      ? "Plugin Web / Externo"
      : "Slot Planejado";

  const pinId = `pin-${plugin.id}`;
  const powerId = `power-${plugin.id}`;
  const deleteId = `delete-${plugin.id}`;

  return (
    <article
      className={`group relative flex flex-col justify-between rounded-xl bg-white dark:bg-night-card border transition-all duration-200 shadow-xs ${
        plugin.enabled
          ? `border-slate-200/90 dark:border-night-line ${accent.borderHover} hover:shadow-md`
          : "border-dashed border-slate-300 dark:border-slate-700 opacity-65"
      }`}
    >
      <div className="p-5 flex-1 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${accent.iconBg} ${accent.iconText}`}
          >
            <Icon className="w-6 h-6" />
          </div>

          <div className="flex items-center gap-1">
            <wa-tooltip for={pinId}>
              {plugin.pinned ? "Desafixar do topo" : "Fixar no topo"}
            </wa-tooltip>
            <wa-button
              id={pinId}
              size="s"
              appearance={plugin.pinned ? "filled" : "plain"}
              variant={plugin.pinned ? "brand" : "neutral"}
              onClick={() => onTogglePin(plugin)}
              aria-label={plugin.pinned ? "Desafixar do topo" : "Fixar no topo"}
            >
              <wa-icon name="thumbtack" />
            </wa-button>

            <wa-tooltip for={powerId}>
              {plugin.enabled ? "Desativar plugin" : "Ativar plugin"}
            </wa-tooltip>
            <wa-button
              id={powerId}
              size="s"
              appearance="plain"
              variant={plugin.enabled ? "success" : "neutral"}
              onClick={() => onToggleEnabled(plugin)}
              aria-label={plugin.enabled ? "Desativar plugin" : "Ativar plugin"}
            >
              <wa-icon name="power-off" />
            </wa-button>

            {plugin.kind !== "builtin" && onDelete && (
              <>
                <wa-tooltip for={deleteId}>Remover plugin do SQLite</wa-tooltip>
                <wa-button
                  id={deleteId}
                  size="s"
                  appearance="plain"
                  variant="danger"
                  onClick={() => onDelete(plugin)}
                  aria-label="Remover plugin do SQLite"
                >
                  <wa-icon name="trash" />
                </wa-button>
              </>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <wa-tag size="s" variant="neutral">
              {plugin.category}
            </wa-tag>
            <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
              v{plugin.version}
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">• {kindLabel}</span>
            {plugin.testedForVersion && (
              <wa-tag
                size="s"
                variant={plugin.testedForVersion === APP_VERSION ? "success" : "warning"}
                title={`Plugin construído e testado para Prometheus v${plugin.testedForVersion}`}
              >
                <wa-icon slot="start" name="shield-halved" />
                v{plugin.testedForVersion}
              </wa-tag>
            )}
            {isOpen && (
              <wa-tag size="s" variant="brand" appearance="outlined">
                <wa-icon slot="start" name="window-restore" />
                Aberto
              </wa-tag>
            )}
          </div>

          <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 group-hover:text-[var(--brand-text)] transition">
            {plugin.name}
          </h3>

          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
            {plugin.description || "Plugin acoplado ao hub Prometheus."}
          </p>
        </div>
      </div>

      <div className="px-5 py-3.5 rounded-b-xl bg-slate-50/90 dark:bg-night-card2/60 border-t border-slate-200/80 dark:border-night-line flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0 truncate">
          <wa-icon name="clock" />
          <span className="truncate">{formatRelativeTime(plugin.lastOpenedAt)}</span>
          {plugin.openCount > 0 && (
            <span className="text-slate-400 dark:text-slate-500">({plugin.openCount}x)</span>
          )}
        </div>

        <wa-button
          size="s"
          variant={plugin.enabled ? "brand" : "neutral"}
          disabled={!plugin.enabled}
          onClick={() => onOpen(plugin)}
        >
          {isOpen
            ? "Ir para aba"
            : plugin.kind === "external"
            ? "Abrir Web"
            : "Acessar"}
          <wa-icon
            slot="end"
            name={
              isOpen
                ? "arrow-up-right-from-square"
                : plugin.kind === "external"
                ? "arrow-up-right-from-square"
                : "arrow-right"
            }
          />
        </wa-button>
      </div>
    </article>
  );
}
