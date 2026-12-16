import { useEffect, useState } from "react";
import { localApi, type DbBackupInfo } from "../core/api";
import type { ServerHealth } from "../core/types";

interface ServerStatusModalProps {
  open: boolean;
  onClose: () => void;
  health: ServerHealth | null;
  error: string | null;
  onRefresh: () => void;
  refreshing: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  const [backups, setBackups] = useState<DbBackupInfo[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [restoringName, setRestoringName] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);

  const loadBackups = async () => {
    setLoadingBackups(true);
    try {
      const list = await localApi.listBackups();
      setBackups(list);
    } catch {
      setBackups([]);
    } finally {
      setLoadingBackups(false);
    }
  };

  useEffect(() => {
    if (open && isOnline) {
      setBackupFeedback(null);
      void loadBackups();
    }
  }, [open, isOnline]);

  const handleRestore = async (name: string) => {
    setRestoringName(name);
    setBackupFeedback(null);
    try {
      const res = await localApi.restoreBackup(name);
      setBackupFeedback({
        variant: "success",
        text: `${res.message}${res.backup ? ` (Backup atual salvo em ${res.backup.name})` : ""}`,
      });
      await loadBackups();
      onRefresh();
    } catch (err) {
      setBackupFeedback({
        variant: "danger",
        text: err instanceof Error ? err.message : "Falha ao restaurar backup.",
      });
    } finally {
      setRestoringName(null);
    }
  };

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

            <wa-divider />

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <wa-icon name="clock-rotate-left" />
                  Backups de Bancos Anteriores ({backups.length})
                </div>
                {loadingBackups && <wa-spinner style={{ fontSize: "0.9rem" }} />}
              </div>

              {backupFeedback && (
                <wa-callout variant={backupFeedback.variant} size="s">
                  <wa-icon
                    slot="icon"
                    name={backupFeedback.variant === "success" ? "circle-check" : "circle-exclamation"}
                  />
                  <span className="text-xs">{backupFeedback.text}</span>
                </wa-callout>
              )}

              {backups.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhum backup anterior encontrado. Backups são criados automaticamente ao importar
                  um .db ou conectar um banco Turso.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {backups.map((b) => (
                    <div
                      key={b.name}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {b.name}
                          </span>
                          <wa-tag size="s" variant="neutral">
                            {b.reason}
                          </wa-tag>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {formatBytes(b.sizeBytes)} •{" "}
                          {new Date(b.createdAt).toLocaleString("pt-BR")}
                        </div>
                      </div>
                      <wa-button
                        size="s"
                        variant="neutral"
                        appearance="outlined"
                        loading={restoringName === b.name}
                        disabled={restoringName !== null}
                        onClick={() => handleRestore(b.name)}
                      >
                        Restaurar
                      </wa-button>
                    </div>
                  ))}
                </div>
              )}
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
