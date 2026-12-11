interface SqlExportDialogProps {
  open: boolean;
  sql: string;
  onClose: () => void;
  onCopy: () => void;
}

export function SqlExportDialog({ open, sql, onClose, onCopy }: SqlExportDialogProps) {
  const handleDownload = () => {
    const blob = new Blob([sql], { type: "text/sql;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "schema.sql";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <wa-dialog
      open={open}
      label="Exportar SQL (DDL)"
      light-dismiss
      style={{ "--width": "42rem" }}
      onwa-hide={onClose}
    >
      <div className="space-y-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          DDL gerado automaticamente a partir das tabelas e relacionamentos FK do diagrama atual.
        </p>
        <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto max-h-96 leading-relaxed">
          {sql}
        </pre>
      </div>

      <div slot="footer" className="flex items-center justify-end gap-2">
        <wa-button variant="neutral" appearance="plain" onClick={onClose}>
          Fechar
        </wa-button>
        <wa-button variant="neutral" appearance="outlined" onClick={handleDownload}>
          <wa-icon slot="start" name="download" />
          Baixar .sql
        </wa-button>
        <wa-button variant="brand" onClick={onCopy}>
          <wa-icon slot="start" name="copy" />
          Copiar SQL
        </wa-button>
      </div>
    </wa-dialog>
  );
}
