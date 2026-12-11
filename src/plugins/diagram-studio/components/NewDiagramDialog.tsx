import { useState } from "react";
import { DIAGRAM_TEMPLATES } from "../templates";
import type { DiagramKind } from "../types";

interface NewDiagramDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (kind: DiagramKind, name: string) => void;
}

export function NewDiagramDialog({ open, onClose, onCreate }: NewDiagramDialogProps) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<DiagramKind>("erd");

  const handleCreate = () => {
    const template = DIAGRAM_TEMPLATES.find((t) => t.kind === kind);
    const finalName = name.trim() || template?.title || "Novo Diagrama";
    onCreate(kind, finalName);
    setName("");
    onClose();
  };

  return (
    <wa-dialog
      open={open}
      label="Novo Diagrama"
      light-dismiss
      style={{ "--width": "36rem" }}
      onwa-hide={onClose}
    >
      <div className="space-y-4">
        <wa-input
          label="Nome do Diagrama"
          placeholder="Ex: Modelagem ERP, Arquitetura v2, Brainstorm..."
          value={name}
          onInput={(e: Event) => {
            const target = e.target as HTMLInputElement;
            setName(target.value);
          }}
        />

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Escolha um ponto de partida
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {DIAGRAM_TEMPLATES.map((tpl) => {
              const selected = kind === tpl.kind;
              return (
                <button
                  key={tpl.kind}
                  type="button"
                  onClick={() => setKind(tpl.kind)}
                  className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    selected
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/50 dark:bg-slate-800 ring-1 ring-[var(--brand-primary)]"
                      : "border-slate-200 dark:border-night-line hover:border-slate-300 dark:hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-xs text-slate-800 dark:text-slate-100">
                    <wa-icon name={tpl.icon} className="text-[var(--brand-text)]" />
                    {tpl.title}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {tpl.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div slot="footer" className="flex items-center justify-end gap-2">
        <wa-button variant="neutral" appearance="plain" onClick={onClose}>
          Cancelar
        </wa-button>
        <wa-button variant="brand" onClick={handleCreate}>
          Criar Diagrama
        </wa-button>
      </div>
    </wa-dialog>
  );
}
