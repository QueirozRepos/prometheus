import { useMemo } from "react";
import type { AppearanceSettings } from "../core/appearance";
import { getBuiltinPluginModule } from "../core/plugin-registry";
import { createPluginContext } from "../core/plugin-sdk";
import { getAccentStyle, getPluginIcon } from "../core/plugin-visuals";
import type { PluginRecord } from "../core/types";
import { APP_VERSION } from "../core/version";

interface PluginWorkspaceProps {
  plugin: PluginRecord;
  apiBaseUrl: string;
  theme: "light" | "dark";
  appearance: AppearanceSettings;
  onBack: () => void;
  onCloseTab: () => void;
  onNotify: (message: string, variant?: "info" | "success" | "error") => void;
}

export function PluginWorkspace({
  plugin,
  apiBaseUrl,
  theme,
  appearance,
  onBack,
  onCloseTab,
  onNotify,
}: PluginWorkspaceProps) {
  const Icon = getPluginIcon(plugin.icon);
  const accent = getAccentStyle(plugin.accent);
  const builtinModule = getBuiltinPluginModule(plugin.id);

  // Memoizado para evitar recriação de contexto a cada toast/render
  const ctx = useMemo(
    () =>
      createPluginContext({
        plugin,
        apiBaseUrl,
        theme,
        appearance,
        notify: onNotify,
        close: onCloseTab,
      }),
    [plugin, apiBaseUrl, theme, appearance, onNotify, onCloseTab]
  );

  const scaffoldSnippet = `// src/plugins/${plugin.id}/index.tsx
import type { PluginModule } from "../../core/types";

function PluginView({ ctx }) {
  // Persistência pronta no SQLite local:
  // await ctx.storage.set("config", { ativo: true });
  return <div className="p-6">Meu plugin ${plugin.name}</div>;
}

const plugin: PluginModule = {
  manifest: {
    id: "${plugin.id}",
    name: "${plugin.name}",
    description: "${plugin.description || "Descrição da ferramenta"}",
    version: "1.0.0",
    category: "${plugin.category}",
    icon: "${plugin.icon}",
    accent: "${plugin.accent}",
  },
  Component: PluginView,
};

export default plugin;`;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="space-y-2 min-w-0">
          <wa-breadcrumb className="hidden sm:block">
            <wa-breadcrumb-item onClick={onBack} className="cursor-pointer">
              <wa-icon slot="start" name="house" />
              Dashboard
            </wa-breadcrumb-item>
            <wa-breadcrumb-item>{plugin.name}</wa-breadcrumb-item>
          </wa-breadcrumb>

          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <wa-button size="s" appearance="outlined" variant="neutral" onClick={onBack} className="shrink-0">
              <wa-icon slot="start" name="arrow-left" />
              <span className="hidden sm:inline">Voltar</span>
            </wa-button>

            <div
              className={`w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center ${accent.iconBg} ${accent.iconText}`}
            >
              <Icon className="w-5 h-5" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-xl font-bold text-slate-800 dark:text-slate-100 truncate">
                  {plugin.name}
                </h2>
                <wa-tag size="s" variant="neutral" className="font-mono">
                  v{plugin.version}
                </wa-tag>
                {plugin.testedForVersion && (
                  <wa-tag
                    size="s"
                    variant={plugin.testedForVersion === APP_VERSION ? "success" : "warning"}
                    title={`Testado para Prometheus v${plugin.testedForVersion}`}
                    className="hidden sm:inline-flex"
                  >
                    <wa-icon slot="start" name="shield-halved" />
                    Prometheus v{plugin.testedForVersion}
                  </wa-tag>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 sm:line-clamp-none">
                {plugin.description}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {plugin.kind === "external" && plugin.entryUrl && (
            <wa-button
              size="s"
              variant="brand"
              href={plugin.entryUrl}
              target="_blank"
              rel="noreferrer"
            >
              Abrir em aba externa
              <wa-icon slot="end" name="arrow-up-right-from-square" />
            </wa-button>
          )}
          <wa-button size="s" appearance="outlined" variant="neutral" onClick={onCloseTab}>
            <wa-icon slot="start" name="xmark" />
            Fechar aba
          </wa-button>
        </div>
      </div>

      <wa-divider />

      {builtinModule ? (
        <builtinModule.Component ctx={ctx} />
      ) : plugin.kind === "external" && plugin.entryUrl ? (
        <wa-card className="prometheus-surface overflow-hidden">
          <div
            slot="header"
            className="text-xs font-mono text-slate-500 dark:text-slate-400 flex items-center gap-2"
          >
            <wa-icon name="globe" />
            iframe acoplado → {plugin.entryUrl}
          </div>
          <iframe
            src={plugin.entryUrl}
            title={plugin.name}
            className="w-full h-[70vh] border-0 bg-white"
          />
        </wa-card>
      ) : (
        <div className="space-y-5">
          <wa-callout variant="brand">
            <wa-icon slot="icon" name="layer-group" />
            <div>
              <strong className="block text-sm">Slot de Plugin Pronto para Implementação</strong>
              <p className="text-xs mt-1">
                Este plugin já está registrado no SQLite local com o ID{" "}
                <code className="font-mono font-semibold">{plugin.id}</code>. Para acoplar a
                interface React dele automaticamente, crie o arquivo{" "}
                <code className="font-mono font-semibold">src/plugins/{plugin.id}/index.tsx</code>.
              </p>
            </div>
          </wa-callout>

          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-night-line">
            <div className="px-4 py-2 bg-slate-100 dark:bg-night-card2 text-xs font-mono text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <wa-icon name="code" />
                src/plugins/{plugin.id}/index.tsx
              </span>
              <wa-copy-button value={scaffoldSnippet} />
            </div>
            <pre className="p-4 text-xs font-mono overflow-x-auto bg-slate-950 text-slate-100 leading-relaxed">
              {scaffoldSnippet}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
