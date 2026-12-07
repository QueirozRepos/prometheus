import { useEffect, useState } from "react";
import { localApi } from "../../core/api";
import type { PluginContext, PluginModule, TableRowsData, TableSummary } from "../../core/types";

function SqliteInspectorPlugin({ ctx }: { ctx: PluginContext }) {
  const [tables, setTables] = useState<TableSummary[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tableData, setTableData] = useState<TableRowsData | null>(null);
  const [loading, setLoading] = useState(false);

  const loadTables = async () => {
    setLoading(true);
    try {
      const list = await localApi.listTables();
      setTables(list);
      const target = selected && list.some((t) => t.name === selected) ? selected : list[0]?.name;
      if (target) {
        setSelected(target);
        const rows = await localApi.queryTable(target, 50);
        setTableData(rows);
      }
    } catch (err) {
      ctx.notify(err instanceof Error ? err.message : "Erro ao ler SQLite", "error");
    } finally {
      setLoading(false);
    }
  };

  const selectTable = async (name: string) => {
    setSelected(name);
    setLoading(true);
    try {
      const rows = await localApi.queryTable(name, 50);
      setTableData(rows);
    } catch (err) {
      ctx.notify(err instanceof Error ? err.message : "Erro ao consultar tabela", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTables();
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
      <div className="min-w-0 rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            <wa-icon name="database" className="text-[var(--brand-text)]" />
            Tabelas
          </div>
          <wa-tooltip for="btn-refresh-sqlite">Atualizar tabelas</wa-tooltip>
          <wa-button
            id="btn-refresh-sqlite"
            size="s"
            appearance="plain"
            variant="neutral"
            loading={loading}
            onClick={loadTables}
            aria-label="Atualizar tabelas"
          >
            <wa-icon name="arrows-rotate" />
          </wa-button>
        </div>

        <wa-divider />

        <div className="space-y-1.5">
          {loading && tables.length === 0 ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((n) => (
                <wa-skeleton key={n} effect="pulse" className="h-8 w-full rounded-lg" />
              ))}
            </div>
          ) : (
            tables.map((t) => (
              <wa-button
                key={t.name}
                size="s"
                variant={selected === t.name ? "brand" : "neutral"}
                appearance={selected === t.name ? "filled" : "plain"}
                onClick={() => selectTable(t.name)}
                className="wa-btn-list"
                title={t.name}
              >
                <wa-icon slot="start" name="table" />
                <span className="block font-mono truncate">{t.name}</span>
                <wa-tag
                  slot="end"
                  size="s"
                  variant={selected === t.name ? "neutral" : "brand"}
                >
                  {t.rowCount}
                </wa-tag>
              </wa-button>
            ))
          )}
        </div>
      </div>

      <div className="lg:col-span-3 min-w-0 rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 dark:bg-night-card2 border-b border-slate-200 dark:border-night-line flex items-center justify-between gap-2">
          <div className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">
            SELECT * FROM {tableData?.table ?? "..."} LIMIT 50
          </div>
          <wa-tag size="s" variant="neutral">
            {tableData?.rows.length ?? 0} linhas exibidas
          </wa-tag>
        </div>

        <div className="overflow-x-auto">
          {loading && !tableData ? (
            <div className="p-6 space-y-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <wa-skeleton key={n} effect="pulse" className="h-7 w-full rounded" />
              ))}
            </div>
          ) : !tableData || tableData.rows.length === 0 ? (
            <div className="p-6">
              <wa-callout variant="neutral" size="s">
                <wa-icon slot="icon" name="circle-info" />
                Tabela vazia ou nenhum dado carregado.
              </wa-callout>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 dark:bg-night-bg border-b border-slate-200 dark:border-night-line">
                <tr>
                  {tableData.columns.map((col) => (
                    <th
                      key={col}
                      className="px-3 py-2.5 font-mono font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-night-line">
                {tableData.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-night-card2/50">
                    {tableData.columns.map((col) => {
                      const val = row[col];
                      const text =
                        val === null || val === undefined
                          ? "NULL"
                          : typeof val === "object"
                          ? JSON.stringify(val)
                          : String(val);
                      return (
                        <td
                          key={col}
                          className="px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300 max-w-[240px] truncate"
                          title={text}
                        >
                          {text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

const plugin: PluginModule = {
  manifest: {
    id: "sqlite-inspector",
    name: "Explorador SQLite & API",
    description:
      "Inspecione em tempo real as tabelas e registros do banco SQLite local mantido pelo servidor embutido do Tauri.",
    version: "1.0.0",
    testedForVersion: "1.0.0",
    category: "Sistema",
    icon: "database",
    accent: "purple",
    sortOrder: 40,
  },
  Component: SqliteInspectorPlugin,
};

export default plugin;
