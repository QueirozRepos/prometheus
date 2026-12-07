import type { ServerHealth } from "../core/types";

interface ServerStatusModalProps {
  open: boolean;
  onClose: () => void;
  health: ServerHealth | null;
  error: string | null;
  onRefresh: () => void;
  refreshing: boolean;
}

export function ServerStatusModal({
  open,
  onClose,
  health,
  error,
  onRefresh,
  refreshing,
}: ServerStatusModalProps) {
  const isOnline = Boolean(health?.ok && !error);

  return (
    <wa-dialog
      open={open}
      label="Servidor Local & Banco SQLite"
      light-dismiss
      style={{ "--width": "34rem" }}
      onwa-hide={onClose}
    >
      <div className="space-y-4">
        <wa-callout variant={isOnline ? "success" : "danger"}>
          <wa-icon
            slot="icon"
            name={isOnline ? "circle-check" : "circle-xmark"}
          />
          <div className="flex items-center justify-between gap-3 w-full">
            <div>
              <div className="text-sm font-bold">
                {isOnline ? "Servidor Local Operacional" : "Servidor Local Indisponível"}
              </div>
              <div className="text-xs opacity-85 mt-0.5">
                {isOnline
                  ? `Engine: ${health?.engine} • Uptime: ${health?.uptimeSeconds ?? 0}s`
                  : error || "Inicie via `npm run tauri dev` ou `npm run dev:web`."}
              </div>
            </div>
            <wa-button
              size="s"
              appearance="outlined"
              variant={isOnline ? "success" : "danger"}
              loading={refreshing}
              onClick={onRefresh}
              title="Atualizar status"
            >
              <wa-icon name="arrows-rotate" />
            </wa-button>
          </div>
        </wa-callout>

        {health && (
          <>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500 dark:text-slate-400">Endpoint Base</span>
                <code className="font-mono font-semibold text-[var(--brand-text)]">
                  {health.url}
                </code>
              </div>
              <wa-divider />
              <div className="flex flex-col gap-1.5 py-2">
                <span className="text-slate-500 dark:text-slate-400">Arquivo SQLite Local</span>
                <code className="font-mono text-[11px] bg-slate-100 dark:bg-night-bg px-2.5 py-1.5 rounded-lg break-all text-slate-700 dark:text-slate-300">
                  {health.dbPath}
                </code>
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                <wa-icon name="database" />
                Tabelas SQLite ({health.tables.length})
              </div>
              <div className="grid grid-cols-3 gap-2">
                {health.tables.map((t) => (
                  <div
                    key={t.name}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line"
                  >
                    <div className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {t.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.rowCount} registro{t.rowCount === 1 ? "" : "s"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <div slot="footer">
        <wa-button variant="neutral" appearance="outlined" onClick={onClose}>
          Fechar
        </wa-button>
      </div>
    </wa-dialog>
  );
}
