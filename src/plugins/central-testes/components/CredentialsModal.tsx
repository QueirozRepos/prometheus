import { useState } from "react";
import type { ApiCredential } from "../types";

interface CredentialsModalProps {
  open: boolean;
  onClose: () => void;
  credentials: ApiCredential[];
  onSaveCredential: (payload: {
    var_name: string;
    key_value: string;
    description: string;
  }) => Promise<string | null>;
  onDeleteCredential: (id: number) => Promise<void>;
}

export function CredentialsModal({
  open,
  onClose,
  credentials,
  onSaveCredential,
  onDeleteCredential,
}: CredentialsModalProps) {
  const [varName, setVarName] = useState("");
  const [keyValue, setKeyValue] = useState("");
  const [description, setDescription] = useState("");
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e?: { preventDefault?: () => void }) => {
    e?.preventDefault?.();
    if (!varName.trim() || !keyValue.trim()) return;
    setSaving(true);
    try {
      const savedName = await onSaveCredential({
        var_name: varName.trim(),
        key_value: keyValue.trim(),
        description: description.trim(),
      });
      if (savedName) {
        setVarName("");
        setKeyValue("");
        setDescription("");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <wa-dialog
      open={open}
      label="Chaves de API & Variáveis de Autenticação"
      light-dismiss
      style={{ "--width": "48rem" }}
      onwa-hide={onClose}
    >
      <div className="space-y-6 text-xs">
        <p className="text-slate-500 dark:text-slate-400">
          Armazenadas no SQLite local e injetadas pelo proxy no servidor sem expor no cliente.
        </p>

        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line space-y-3"
        >
          <div className="font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Cadastrar Nova Variável de API
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <wa-input
              label="Nome da Variável"
              required
              value={varName}
              onInput={(e: Event) => setVarName((e.target as HTMLInputElement).value)}
              placeholder="API_METRICS_KEY"
              className="font-mono uppercase"
            />
            <wa-input
              label="Valor da Chave / Token"
              type="password"
              password-toggle
              required
              value={keyValue}
              onInput={(e: Event) => setKeyValue((e.target as HTMLInputElement).value)}
              placeholder="Insira o token ou chave secreta"
              className="font-mono"
            />
          </div>
          <wa-input
            label="Descrição / Finalidade"
            value={description}
            onInput={(e: Event) => setDescription((e.target as HTMLInputElement).value)}
            placeholder="ex: Chave para acesso aos endpoints de métricas"
          />
          <div className="flex justify-end">
            <wa-button
              size="s"
              variant="brand"
              loading={saving}
              disabled={saving || !varName.trim() || !keyValue.trim()}
              onClick={() => handleSubmit()}
            >
              <wa-icon slot="start" name="plus" />
              Salvar Chave no SQLite
            </wa-button>
          </div>
        </form>

        <div className="rounded-xl border border-slate-200 dark:border-night-line overflow-hidden">
          <div className="p-3 bg-slate-100 dark:bg-night-card2 border-b border-slate-200 dark:border-night-line font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
            <span>Chaves Cadastradas no Banco</span>
            <wa-tag size="s" variant="neutral">{credentials.length}</wa-tag>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-night-line uppercase text-slate-500 dark:text-slate-400 bg-white dark:bg-night-card">
                  <th className="py-2.5 px-3">Variável</th>
                  <th className="py-2.5 px-3">Descrição</th>
                  <th className="py-2.5 px-3">Valor</th>
                  <th className="py-2.5 px-3">Criada em</th>
                  <th className="py-2.5 px-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-night-line">
                {credentials.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400 italic">
                      Nenhuma chave de API cadastrada no banco.
                    </td>
                  </tr>
                ) : (
                  credentials.map((c) => {
                    const show = Boolean(revealed[c.id]);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-night-card2">
                        <td className="py-2.5 px-3 font-mono font-bold text-[var(--brand-text)]">
                          {c.var_name}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          {c.description || "--"}
                        </td>
                        <td className="py-2.5 px-3 font-mono">
                          <div className="flex items-center gap-2">
                            <span className="text-slate-500 dark:text-slate-300 break-all max-w-[200px] truncate">
                              {show ? c.key_value : "••••••••••••••••"}
                            </span>
                            <wa-button
                              size="s"
                              appearance="plain"
                              variant="neutral"
                              onClick={() =>
                                setRevealed((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                              }
                              aria-label="Mostrar ou ocultar"
                            >
                              <wa-icon name={show ? "eye-slash" : "eye"} />
                            </wa-button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-400 font-mono text-[11px]">
                          {c.created_at ? new Date(c.created_at).toLocaleDateString() : "--"}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <wa-button
                            size="s"
                            appearance="plain"
                            variant="danger"
                            onClick={() => onDeleteCredential(c.id)}
                            aria-label="Excluir chave"
                          >
                            <wa-icon name="trash" />
                          </wa-button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div slot="footer">
        <wa-button variant="neutral" appearance="outlined" onClick={onClose}>
          Fechar
        </wa-button>
      </div>
    </wa-dialog>
  );
}
