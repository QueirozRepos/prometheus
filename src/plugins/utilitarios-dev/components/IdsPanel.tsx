import { useState } from "react";
import { CheckCircle2, Copy, Fingerprint, RefreshCw, Search, XCircle } from "lucide-react";
import { generateIds, inspectId, type IdInspectResult, type IdKind } from "../crypto-utils";

interface IdsPanelProps {
  onCopy: (text: string, label?: string) => void;
}

export function IdsPanel({ onCopy }: IdsPanelProps) {
  const [idType, setIdType] = useState<IdKind>("uuid-v4");
  const [count, setCount] = useState(5);
  const [nanoidLen, setNanoidLen] = useState(21);
  const [uppercase, setUppercase] = useState(false);
  const [noHyphens, setNoHyphens] = useState(false);

  const [ids, setIds] = useState<string[]>(() =>
    generateIds({ type: "uuid-v4", count: 5, uppercase: false, noHyphens: false })
  );

  const [inspectInput, setInspectInput] = useState("");
  const [inspectResult, setInspectResult] = useState<IdInspectResult | null>(null);

  const regen = (
    overrides?: Partial<{
      type: IdKind;
      count: number;
      length: number;
      uppercase: boolean;
      noHyphens: boolean;
    }>
  ) => {
    setIds(
      generateIds({
        type: overrides?.type ?? idType,
        count: overrides?.count ?? count,
        length: overrides?.length ?? nanoidLen,
        uppercase: overrides?.uppercase ?? uppercase,
        noHyphens: overrides?.noHyphens ?? noHyphens,
      })
    );
  };

  const handleInspect = () => {
    if (!inspectInput.trim()) {
      setInspectResult(null);
      return;
    }
    setInspectResult(inspectId(inspectInput));
  };

  return (
    <div className="space-y-5">
      <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line">
          <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Fingerprint className="w-4 h-4 text-brand" />
            Gerador de Identificadores (UUID v4 / v7 / ULID / NanoID)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gere IDs únicos em lote com suporte a ordenação temporal (UUID v7 e ULID).
          </p>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Tipo
              </label>
              <select
                value={idType}
                onChange={(e) => {
                  const t = e.target.value as IdKind;
                  setIdType(t);
                  regen({ type: t });
                }}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              >
                <option value="uuid-v4">UUID v4 (Aleatório)</option>
                <option value="uuid-v7">UUID v7 (Ordenável p/ DB)</option>
                <option value="ulid">ULID (Crockford Base32)</option>
                <option value="nanoid">NanoID (URL-safe)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Quantidade
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={count}
                onChange={(e) => {
                  const v = Math.min(50, Math.max(1, Number(e.target.value) || 1));
                  setCount(v);
                  regen({ count: v });
                }}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              />
            </div>

            {idType === "nanoid" && (
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                  Tamanho NanoID
                </label>
                <input
                  type="number"
                  min={6}
                  max={128}
                  value={nanoidLen}
                  onChange={(e) => {
                    const v = Math.min(128, Math.max(6, Number(e.target.value) || 21));
                    setNanoidLen(v);
                    regen({ length: v });
                  }}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-3 text-xs text-slate-700 dark:text-slate-300 pb-2">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={uppercase}
                  onChange={(e) => {
                    setUppercase(e.target.checked);
                    regen({ uppercase: e.target.checked });
                  }}
                  className="accent-brand"
                />
                MAIÚSCULO
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={noHyphens}
                  onChange={(e) => {
                    setNoHyphens(e.target.checked);
                    regen({ noHyphens: e.target.checked });
                  }}
                  className="accent-brand"
                />
                Sem hífens
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => regen()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg prometheus-btn-primary text-xs font-bold uppercase cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Gerar IDs
            </button>
            <button
              type="button"
              onClick={() => onCopy(ids.join("\n"), "IDs copiados!")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase transition cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Copiar Lista
            </button>
            <button
              type="button"
              onClick={() => onCopy(JSON.stringify(ids, null, 2), "Array JSON copiado!")}
              className="px-3.5 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase transition cursor-pointer"
            >
              JSON Array
            </button>
            <button
              type="button"
              onClick={() =>
                onCopy(`(${ids.map((id) => `'${id}'`).join(", ")})`, "Cláusula SQL IN copiada!")
              }
              className="px-3.5 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase transition cursor-pointer"
            >
              SQL IN (...)
            </button>
          </div>

          <textarea
            readOnly
            rows={6}
            value={ids.join("\n")}
            className="w-full p-4 rounded-lg bg-slate-950 text-sky-300 font-mono text-xs sm:text-sm border border-slate-800 focus:outline-none"
          />
        </div>
      </article>

      {/* Inspetor de UUID / ULID */}
      <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        <div className="px-5 py-3 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-brand" />
            Inspetor de UUID / ULID
          </h4>
        </div>
        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={inspectInput}
              onChange={(e) => setInspectInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleInspect();
              }}
              placeholder="Cole um UUID (v4/v7) ou ULID para extrair versão, variante e timestamp..."
              className="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
            <button
              type="button"
              onClick={handleInspect}
              className="px-4 py-2 rounded-lg prometheus-btn-primary text-xs font-bold uppercase cursor-pointer"
            >
              Inspecionar
            </button>
          </div>

          {inspectResult && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-xs font-mono space-y-1.5">
              {!inspectResult.valid ? (
                <div className="text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1.5">
                  <XCircle className="w-4 h-4" /> {inspectResult.error}
                </div>
              ) : (
                <>
                  <div className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> {inspectResult.kind} válido
                  </div>
                  <div>
                    <span className="text-slate-400">Canônico:</span>{" "}
                    <span className="text-slate-800 dark:text-slate-100">
                      {inspectResult.canonical}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Versão:</span>{" "}
                    <span>{inspectResult.version}</span> •{" "}
                    <span className="text-slate-400">Variante:</span>{" "}
                    <span>{inspectResult.variant}</span>
                  </div>
                  {inspectResult.timestampIso && inspectResult.timestampMs ? (
                    <>
                      <div>
                        <span className="text-slate-400">Timestamp (ISO):</span>{" "}
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          {inspectResult.timestampIso}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Local (pt-BR):</span>{" "}
                        <span>
                          {new Date(inspectResult.timestampMs).toLocaleString("pt-BR")} (
                          {inspectResult.timestampMs} ms)
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="text-slate-400">
                      Timestamp embutido: não aplicável para esta versão.
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </article>
    </div>
  );
}
