import { useState } from "react";
import { PLUGIN_ACCENTS, PLUGIN_ICONS } from "../core/plugin-visuals";
import type { CreatePluginPayload, PluginAccent, PluginIconName } from "../core/types";

interface AddPluginModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: CreatePluginPayload) => Promise<void>;
}

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function AddPluginModal({ open, onClose, onSubmit }: AddPluginModalProps) {
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [idEdited, setIdEdited] = useState(false);
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Operações");
  const [kind, setKind] = useState<"planned" | "external">("planned");
  const [entryUrl, setEntryUrl] = useState("");
  const [icon, setIcon] = useState<PluginIconName>("puzzle");
  const [accent, setAccent] = useState<PluginAccent>("blue");
  const [pinned, setPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!idEdited) {
      setId(slugify(value));
    }
  };

  const handleSubmit = async (e?: { preventDefault?: () => void }) => {
    e?.preventDefault?.();
    setError(null);

    const cleanId = slugify(id || name);
    if (!cleanId || !name.trim()) {
      setError("Informe o nome e um identificador válido para o plugin.");
      return;
    }
    if (kind === "external" && !entryUrl.trim()) {
      setError("Informe a URL local ou externa para abrir o plugin Web.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        id: cleanId,
        name: name.trim(),
        description: description.trim(),
        category: category.trim() || "Geral",
        kind,
        entryUrl: kind === "external" ? entryUrl.trim() : null,
        icon,
        accent,
        pinned,
        version: "0.1.0",
      });
      setName("");
      setId("");
      setIdEdited(false);
      setDescription("");
      setEntryUrl("");
      setPinned(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar plugin no SQLite.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <wa-dialog
      open={open}
      label="Acoplar Novo Plugin"
      light-dismiss
      style={{ "--width": "38rem" }}
      onwa-hide={onClose}
    >
      <form id="add-plugin-form" onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Registra dinamicamente no banco SQLite local e adiciona um card no Dashboard.
        </p>

        {error && (
          <wa-callout variant="danger" size="s">
            <wa-icon slot="icon" name="circle-exclamation" />
            <span className="text-xs">{error}</span>
          </wa-callout>
        )}

        {/* Tipo de acoplamento */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setKind("planned")}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              kind === "planned"
                ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]"
                : "border-slate-200 dark:border-night-line hover:bg-slate-50 dark:hover:bg-night-card2"
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-800 dark:text-slate-100">
              <wa-icon name="layer-group" className="text-[var(--brand-text)]" />
              Módulo Local (Slot)
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Reserva o card e gera o guia para criar <code className="font-mono">src/plugins/&lt;id&gt;</code>.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setKind("external")}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              kind === "external"
                ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]"
                : "border-slate-200 dark:border-night-line hover:bg-slate-50 dark:hover:bg-night-card2"
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-800 dark:text-slate-100">
              <wa-icon name="globe" className="text-[var(--brand-text)]" />
              Aplicação Web / URL
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Acopla uma ferramenta rodando em outro servidor local ou URL (via workspace).
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <wa-input
            label="Nome da Ferramenta"
            required
            value={name}
            onInput={(e: Event) =>
              handleNameChange((e.target as HTMLInputElement).value)
            }
            placeholder="Ex: Monitor de Filas"
          />

          <wa-input
            label="Identificador (slug)"
            required
            value={id}
            onInput={(e: Event) => {
              setIdEdited(true);
              setId(slugify((e.target as HTMLInputElement).value));
            }}
            placeholder="monitor-de-filas"
            className="font-mono"
          />
        </div>

        <wa-textarea
          label="Descrição"
          rows={2}
          resize="none"
          value={description}
          onInput={(e: Event) =>
            setDescription((e.target as HTMLTextAreaElement).value)
          }
          placeholder="O que esta ferramenta faz dentro do Prometheus..."
        />

        {kind === "external" && (
          <wa-input
            label="URL de Entrada"
            type="url"
            required
            value={entryUrl}
            onInput={(e: Event) =>
              setEntryUrl((e.target as HTMLInputElement).value)
            }
            placeholder="http://localhost:3000/minha-ferramenta"
          >
            <wa-icon slot="start" name="link" />
          </wa-input>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <wa-input
            label="Categoria"
            value={category}
            onInput={(e: Event) =>
              setCategory((e.target as HTMLInputElement).value)
            }
            placeholder="QA & Testes, Gestão, Dev..."
          />

          <wa-select
            label="Ícone"
            value={icon}
            onChange={(e: Event) =>
              setIcon((e.target as HTMLSelectElement).value as PluginIconName)
            }
          >
            {Object.entries(PLUGIN_ICONS).map(([key, item]) => (
              <wa-option key={key} value={key}>
                {item.label}
              </wa-option>
            ))}
          </wa-select>
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Cor de destaque
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            {(Object.keys(PLUGIN_ACCENTS) as PluginAccent[]).map((key) => {
              const style = PLUGIN_ACCENTS[key];
              const selected = accent === key;
              return (
                <wa-button
                  key={key}
                  size="s"
                  variant={selected ? "brand" : "neutral"}
                  appearance={selected ? "filled" : "outlined"}
                  onClick={() => setAccent(key)}
                >
                  <span slot="start" className={`w-2.5 h-2.5 rounded-full inline-block ${style.dot}`} />
                  {style.label}
                </wa-button>
              );
            })}
          </div>
        </div>

        <wa-checkbox
          checked={pinned}
          onChange={(e: Event) =>
            setPinned((e.target as HTMLInputElement).checked)
          }
        >
          Fixar plugin no topo do Dashboard
        </wa-checkbox>
      </form>

      <div slot="footer" className="flex items-center justify-end gap-2">
        <wa-button appearance="plain" variant="neutral" onClick={onClose}>
          Cancelar
        </wa-button>
        <wa-button
          variant="brand"
          loading={submitting}
          disabled={submitting}
          onClick={() => handleSubmit()}
        >
          <wa-icon slot="start" name="plus" />
          Acoplar no SQLite
        </wa-button>
      </div>
    </wa-dialog>
  );
}
