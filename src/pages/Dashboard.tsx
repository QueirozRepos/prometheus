import { useMemo, useState } from "react";
import { PluginCard } from "../components/PluginCard";
import { getBuiltinPluginModule } from "../core/plugin-registry";
import type { PluginRecord, ServerHealth } from "../core/types";

interface DashboardProps {
  plugins: PluginRecord[];
  openPluginIds: string[];
  health: ServerHealth | null;
  loading: boolean;
  onOpenPlugin: (plugin: PluginRecord) => void;
  onTogglePin: (plugin: PluginRecord) => void;
  onToggleEnabled: (plugin: PluginRecord) => void;
  onDeletePlugin: (plugin: PluginRecord) => void;
  onOpenAddPlugin: () => void;
  onOpenGithubPlugins: () => void;
}

export function Dashboard({
  plugins,
  openPluginIds,
  health,
  loading,
  onOpenPlugin,
  onTogglePin,
  onToggleEnabled,
  onDeletePlugin,
  onOpenAddPlugin,
  onOpenGithubPlugins,
}: DashboardProps) {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("Todas");
  const [showDisabled, setShowDisabled] = useState(true);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of plugins) {
      if (p.category) set.add(p.category);
    }
    return ["Todas", ...Array.from(set).sort()];
  }, [plugins]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plugins.filter((p) => {
      if (!showDisabled && !p.enabled) return false;
      if (selectedCategory !== "Todas" && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [plugins, search, selectedCategory, showDisabled]);

  const pinnedPlugins = filtered.filter((p) => p.pinned);
  const regularPlugins = filtered.filter((p) => !p.pinned);

  const activeCount = plugins.filter((p) => p.enabled).length;
  const totalOpens = plugins.reduce((acc, p) => acc + p.openCount, 0);

  return (
    <div className="space-y-8">
      {/* Cabeçalho de Resumo limpo com hierarquia tipográfica e whitespace */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200/80 dark:border-night-line">
        <div className="space-y-2">
          <wa-tag size="s" variant="brand" appearance="outlined">
            <wa-icon slot="start" name="cubes" />
            Prometheus • Arquitetura Modular
          </wa-tag>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wide uppercase text-slate-800 dark:text-slate-100">
            Central de Plugins Acoplados
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Gerencie, abra e acople ferramentas operacionais em um único aplicativo desktop com
            servidor local embutido e persistência em SQLite.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:flex sm:items-center sm:gap-6 shrink-0">
          <div className="p-2.5 sm:p-0 rounded-xl sm:rounded-none bg-white/60 dark:bg-night-card/60 sm:bg-transparent border border-slate-200/70 dark:border-night-line sm:border-0">
            <div className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Plugins Ativos
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-800 dark:text-slate-100 mt-0.5">
              {activeCount}
              <span className="text-xs font-normal text-slate-400">/{plugins.length}</span>
            </div>
          </div>

          <wa-divider orientation="vertical" className="hidden sm:block h-10" />

          <div className="p-2.5 sm:p-0 rounded-xl sm:rounded-none bg-white/60 dark:bg-night-card/60 sm:bg-transparent border border-slate-200/70 dark:border-night-line sm:border-0">
            <div className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Acessos
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-800 dark:text-slate-100 mt-0.5">
              {totalOpens}
            </div>
          </div>

          <wa-divider orientation="vertical" className="hidden sm:block h-10" />

          <div className="p-2.5 sm:p-0 rounded-xl sm:rounded-none bg-white/60 dark:bg-night-card/60 sm:bg-transparent border border-slate-200/70 dark:border-night-line sm:border-0">
            <div className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
              <wa-icon name="database" /> SQLite
            </div>
            <div className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-1.5 truncate">
              {health?.ok ? `${health.tables.length} tabelas` : "Offline"}
            </div>
          </div>
        </div>
      </section>

      {/* Barra de Busca e Filtros */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex-1 max-w-md">
          <wa-input
            type="search"
            with-clear
            value={search}
            onInput={(e: Event) =>
              setSearch((e.target as HTMLInputElement).value)
            }
            onwa-clear={() => setSearch("")}
            placeholder="Buscar plugin por nome, categoria ou ID..."
          >
            <wa-icon slot="start" name="magnifying-glass" />
          </wa-input>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0 sm:flex-wrap">
          {categories.map((cat) => (
            <wa-button
              key={cat}
              size="s"
              variant={selectedCategory === cat ? "brand" : "neutral"}
              appearance={selectedCategory === cat ? "filled" : "outlined"}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </wa-button>
          ))}

          <wa-button
            size="s"
            variant="neutral"
            appearance="outlined"
            onClick={() => setShowDisabled((v) => !v)}
            title="Alternar visibilidade de plugins desativados"
          >
            <wa-icon slot="start" name={showDisabled ? "eye" : "eye-slash"} />
            {showDisabled ? "Mostrando todos" : "Só ativos"}
          </wa-button>

          <wa-button
            size="s"
            variant="neutral"
            appearance="outlined"
            onClick={onOpenGithubPlugins}
            title="Verificar e instalar plugins do repositório GitHub"
          >
            <wa-icon slot="start" family="brands" name="github" />
            Plugins no GitHub
          </wa-button>
        </div>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="p-5 rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line space-y-4"
            >
              <div className="flex items-center justify-between">
                <wa-skeleton effect="pulse" className="w-12 h-12 rounded-xl" />
                <wa-skeleton effect="pulse" className="w-20 h-6 rounded" />
              </div>
              <wa-skeleton effect="pulse" className="w-3/4 h-5 rounded" />
              <wa-skeleton effect="pulse" className="w-full h-12 rounded" />
              <div className="flex items-center justify-between pt-2">
                <wa-skeleton effect="pulse" className="w-24 h-4 rounded" />
                <wa-skeleton effect="pulse" className="w-24 h-8 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-night-card border border-dashed border-slate-300 dark:border-night-line p-12 text-center space-y-3">
          <wa-icon name="cubes" className="text-4xl text-slate-400" />
          <h3 className="text-base font-bold text-slate-700 dark:text-slate-200">
            Nenhum plugin encontrado
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ajuste os filtros de busca ou acople uma nova ferramenta ao hub.
          </p>
          <wa-button variant="brand" size="s" onClick={onOpenAddPlugin}>
            <wa-icon slot="start" name="plus" />
            Acoplar Novo Plugin
          </wa-button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Fixados */}
          {pinnedPlugins.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <wa-icon name="thumbtack" className="text-[var(--brand-text)]" />
                <span>Plugins Fixados ({pinnedPlugins.length})</span>
                <wa-divider className="flex-1" />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {pinnedPlugins.map((plugin) => (
                  <PluginCard
                    key={plugin.id}
                    plugin={plugin}
                    hasBuiltinCode={Boolean(getBuiltinPluginModule(plugin.id))}
                    isOpen={openPluginIds.includes(plugin.id)}
                    onOpen={onOpenPlugin}
                    onTogglePin={onTogglePin}
                    onToggleEnabled={onToggleEnabled}
                    onDelete={onDeletePlugin}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Todos os demais */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <wa-icon name="cubes" />
              <span>
                {pinnedPlugins.length > 0
                  ? `Outros Plugins (${regularPlugins.length})`
                  : `Plugins Disponíveis (${regularPlugins.length})`}
              </span>
              <wa-divider className="flex-1" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {regularPlugins.map((plugin) => (
                <PluginCard
                  key={plugin.id}
                  plugin={plugin}
                  hasBuiltinCode={Boolean(getBuiltinPluginModule(plugin.id))}
                  isOpen={openPluginIds.includes(plugin.id)}
                  onOpen={onOpenPlugin}
                  onTogglePin={onTogglePin}
                  onToggleEnabled={onToggleEnabled}
                  onDelete={onDeletePlugin}
                />
              ))}

              {/* Atalho para acoplar novo plugin */}
              <button
                type="button"
                onClick={onOpenAddPlugin}
                className="group min-h-[210px] rounded-xl border-2 border-dashed border-slate-300 dark:border-night-line hover:border-[var(--brand-primary)] bg-white/50 dark:bg-night-card/40 hover:bg-white dark:hover:bg-night-card p-6 flex flex-col items-center justify-center text-center gap-3 transition cursor-pointer"
              >
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-night-card2 text-slate-400 group-hover:text-[var(--brand-text)] flex items-center justify-center transition">
                  <wa-icon name="folder-plus" className="text-xl" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-700 dark:text-slate-200 group-hover:text-[var(--brand-text)]">
                    Acoplar Novo Plugin
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[220px]">
                    Adicione um módulo local em <code className="font-mono">src/plugins/</code> ou
                    conecte uma ferramenta web no SQLite.
                  </p>
                </div>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
