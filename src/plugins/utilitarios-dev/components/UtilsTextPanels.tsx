import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  RotateCcw,
  Type,
  XCircle,
} from "lucide-react";
import {
  formatRelativeTime,
  generateBrDocs,
  transformTextCase,
  validateBrDoc,
  type BrDocValidation,
  type TextCaseMode,
} from "../crypto-utils";

interface PanelProps {
  onCopy: (text: string, label?: string) => void;
  onNotify: (msg: string, variant?: "info" | "success" | "error") => void;
}

export function TimestampAndDocsPanel({ onCopy }: PanelProps) {
  const [liveUnix, setLiveUnix] = useState(() => Math.floor(Date.now() / 1000));
  const [tsInput, setTsInput] = useState(() => String(Math.floor(Date.now() / 1000)));

  useEffect(() => {
    const id = setInterval(() => setLiveUnix(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const parsedTs = useMemo(() => {
    const raw = tsInput.trim();
    if (!raw) return null;
    let date: Date;
    if (/^-?\d+$/.test(raw)) {
      const num = Number(raw);
      date = new Date(Math.abs(num) < 1e11 ? num * 1000 : num);
    } else {
      date = new Date(raw);
    }
    if (Number.isNaN(date.getTime())) return { valid: false as const };
    const ms = date.getTime();
    const sec = Math.floor(ms / 1000);
    const diffSec = sec - liveUnix;
    return {
      valid: true as const,
      sec: String(sec),
      ms: String(ms),
      iso: date.toISOString(),
      local: `${date.toLocaleString("pt-BR")} (${formatRelativeTime(diffSec)})`,
    };
  }, [tsInput, liveUnix]);

  // BR Docs
  const [docType, setDocType] = useState<"cpf" | "cnpj">("cnpj");
  const [docCount, setDocCount] = useState(5);
  const [docFormatted, setDocFormatted] = useState(true);
  const [docsOutput, setDocsOutput] = useState(() => generateBrDocs("cnpj", 5, true).join("\n"));

  const [validateInput, setValidateInput] = useState("");
  const [validationRes, setValidationRes] = useState<BrDocValidation | null>(null);

  const handleGenerateDocs = (
    overrides?: Partial<{ type: "cpf" | "cnpj"; count: number; formatted: boolean }>
  ) => {
    const t = overrides?.type ?? docType;
    const c = overrides?.count ?? docCount;
    const f = overrides?.formatted ?? docFormatted;
    setDocsOutput(generateBrDocs(t, c, f).join("\n"));
  };

  const handleValidateDoc = () => {
    if (!validateInput.trim()) {
      setValidationRes(null);
      return;
    }
    setValidationRes(validateBrDoc(validateInput));
  };

  return (
    <div className="space-y-5">
      {/* Timestamp */}
      <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Clock className="w-4 h-4 text-brand" />
              Conversor de Timestamp Unix / ISO
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Converta entre segundos, milissegundos, ISO 8601 e horário local.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="text-slate-500">Agora (Unix s):</span>
            <button
              type="button"
              onClick={() => onCopy(String(liveUnix), "Unix timestamp copiado!")}
              title="Clique para copiar"
              className="px-2.5 py-1 rounded prometheus-accent-badge font-bold hover:opacity-80 cursor-pointer"
            >
              {liveUnix}
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={tsInput}
              onChange={(e) => setTsInput(e.target.value)}
              placeholder="Ex: 1764676188 ou 1764676188000 ou 2026-12-07T11:49:48Z"
              className="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => setTsInput(String(Math.floor(Date.now() / 1000)))}
              className="px-4 py-2 rounded-lg prometheus-btn-primary text-xs font-bold uppercase cursor-pointer"
            >
              Usar Agora
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line">
              <div className="text-slate-400 uppercase text-[10px]">Unix (Segundos)</div>
              <div className="text-slate-800 dark:text-slate-100 font-bold mt-0.5">
                {!parsedTs ? "—" : parsedTs.valid ? parsedTs.sec : "Entrada inválida"}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line">
              <div className="text-slate-400 uppercase text-[10px]">Unix (Milissegundos)</div>
              <div className="text-slate-800 dark:text-slate-100 font-bold mt-0.5">
                {parsedTs?.valid ? parsedTs.ms : "—"}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line">
              <div className="text-slate-400 uppercase text-[10px]">ISO 8601 (UTC)</div>
              <div className="text-slate-800 dark:text-slate-100 font-bold mt-0.5">
                {parsedTs?.valid ? parsedTs.iso : "—"}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line">
              <div className="text-slate-400 uppercase text-[10px]">Local (pt-BR) / Relativo</div>
              <div className="text-slate-800 dark:text-slate-100 font-bold mt-0.5">
                {parsedTs?.valid ? parsedTs.local : "—"}
              </div>
            </div>
          </div>
        </div>
      </article>

      {/* CPF / CNPJ */}
      <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line">
          <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-brand" />
            Gerador &amp; Validador de CPF / CNPJ (Testes)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gere documentos matematicamente válidos para homologação e valide dígitos verificadores.
          </p>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={docType}
                onChange={(e) => {
                  const t = e.target.value as "cpf" | "cnpj";
                  setDocType(t);
                  handleGenerateDocs({ type: t });
                }}
                className="px-3 py-2 text-xs font-bold rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              >
                <option value="cnpj">CNPJ</option>
                <option value="cpf">CPF</option>
              </select>
              <input
                type="number"
                min={1}
                max={30}
                value={docCount}
                onChange={(e) => {
                  const c = Math.min(30, Math.max(1, Number(e.target.value) || 1));
                  setDocCount(c);
                  handleGenerateDocs({ count: c });
                }}
                className="w-20 px-2.5 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={docFormatted}
                  onChange={(e) => {
                    setDocFormatted(e.target.checked);
                    handleGenerateDocs({ formatted: e.target.checked });
                  }}
                  className="accent-brand"
                />
                Com máscara
              </label>
              <button
                type="button"
                onClick={() => handleGenerateDocs()}
                className="px-3.5 py-2 rounded-lg prometheus-btn-primary text-xs font-bold uppercase cursor-pointer"
              >
                Gerar
              </button>
              <button
                type="button"
                onClick={() => onCopy(docsOutput, "Documentos copiados!")}
                className="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                title="Copiar lista"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              readOnly
              rows={5}
              value={docsOutput}
              className="w-full p-3 rounded-lg bg-slate-950 text-amber-300 font-mono text-xs border border-slate-800 focus:outline-none"
            />
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400">
              Validar CPF ou CNPJ
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={validateInput}
                onChange={(e) => setValidateInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleValidateDoc();
                }}
                placeholder="Digite ou cole um CPF ou CNPJ (com ou sem máscara)..."
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleValidateDoc}
                className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase cursor-pointer"
              >
                Validar
              </button>
            </div>

            {validationRes && (
              <div
                className={`p-4 rounded-lg border text-xs font-mono space-y-1 ${
                  validationRes.valid
                    ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300"
                    : "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                }`}
              >
                <div className="font-bold flex items-center gap-1.5">
                  {validationRes.valid ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  {validationRes.type} {validationRes.valid ? "VÁLIDO" : "INVÁLIDO"}
                </div>
                {validationRes.valid ? (
                  <>
                    <div>
                      Formatado: <strong>{validationRes.formatted}</strong>
                    </div>
                    <div>
                      Apenas dígitos: <strong>{validationRes.clean}</strong>
                    </div>
                  </>
                ) : (
                  <div>{validationRes.reason}</div>
                )}
              </div>
            )}
          </div>
        </div>
      </article>
    </div>
  );
}

export function TextCounterPanel({ onCopy, onNotify }: PanelProps) {
  const [text, setText] = useState("");
  const [undoStack, setUndoStack] = useState<string[]>([]);

  const metrics = useMemo(() => {
    const chars = Array.from(text).length;
    const charsNoSpaces = Array.from(text.replace(/\s/g, "")).length;
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const lines = text.length === 0 ? 0 : text.split(/\r?\n/).length;
    const paragraphs = trimmed
      ? trimmed.split(/\r?\n\s*\r?\n/).filter((p) => p.trim().length > 0).length
      : 0;
    const bytes = new TextEncoder().encode(text).length;
    const seconds = Math.ceil((words / 200) * 60);
    const readingTime =
      seconds >= 60 ? `~${Math.floor(seconds / 60)}m ${seconds % 60}s` : `~${seconds}s`;
    return { chars, charsNoSpaces, words, lines, paragraphs, bytes, readingTime };
  }, [text]);

  const applyTransform = (mode: TextCaseMode, label: string) => {
    if (!text) {
      onNotify("Digite ou cole algum texto primeiro.", "info");
      return;
    }
    const next = transformTextCase(text, mode);
    if (next !== text) {
      setUndoStack((prev) => [...prev.slice(-19), text]);
      setText(next);
    }
    onNotify(`Convertido: ${label}`, "success");
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setText(last);
    onNotify("Alteração desfeita.", "info");
  };

  const handleClear = () => {
    if (!text) return;
    setUndoStack((prev) => [...prev.slice(-19), text]);
    setText("");
  };

  const primaryButtons: Array<{ mode: TextCaseMode; label: string; primary?: boolean }> = [
    { mode: "upper", label: "MAIÚSCULAS", primary: true },
    { mode: "lower", label: "minúsculas", primary: true },
    { mode: "toggle", label: "iNVERTER cAIXA" },
    { mode: "title", label: "Título (Title Case)" },
    { mode: "sentence", label: "Frase (Sentence case)" },
  ];

  const codeButtons: Array<{ mode: TextCaseMode; label: string; mono?: boolean }> = [
    { mode: "camel", label: "camelCase", mono: true },
    { mode: "pascal", label: "PascalCase", mono: true },
    { mode: "snake", label: "snake_case", mono: true },
    { mode: "kebab", label: "kebab-case", mono: true },
    { mode: "constant", label: "CONSTANT_CASE", mono: true },
    { mode: "slug", label: "slug-url", mono: true },
    { mode: "no-accents", label: "Remover acentos" },
    { mode: "trim-spaces", label: "Limpar espaços" },
  ];

  return (
    <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
      <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Type className="w-4 h-4 text-brand" />
            Conversor de Caixa &amp; Contador de Caracteres
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Converta entre maiúsculas, minúsculas e padrões de código com contagem em tempo real.
          </p>
        </div>
        <span className="text-xs font-mono px-2.5 py-1 rounded bg-slate-200 dark:bg-night-card2 text-slate-700 dark:text-slate-300">
          Leitura: {metrics.readingTime}
        </span>
      </div>

      <div className="p-5 space-y-5">
        {/* Contadores */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3 rounded-lg prometheus-accent-badge text-center">
            <div className="text-2xl font-bold font-mono">{metrics.chars.toLocaleString("pt-BR")}</div>
            <div className="text-[11px] uppercase font-bold opacity-80">Caracteres</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-center">
            <div className="text-2xl font-bold font-mono text-slate-800 dark:text-slate-100">
              {metrics.charsNoSpaces.toLocaleString("pt-BR")}
            </div>
            <div className="text-[11px] uppercase font-bold text-slate-500 dark:text-slate-400">
              Sem espaços
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-center">
            <div className="text-2xl font-bold font-mono text-slate-800 dark:text-slate-100">
              {metrics.words.toLocaleString("pt-BR")}
            </div>
            <div className="text-[11px] uppercase font-bold text-slate-500 dark:text-slate-400">
              Palavras
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-center">
            <div className="text-2xl font-bold font-mono text-slate-800 dark:text-slate-100">
              {metrics.lines.toLocaleString("pt-BR")}
            </div>
            <div className="text-[11px] uppercase font-bold text-slate-500 dark:text-slate-400">
              Linhas
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-center">
            <div className="text-2xl font-bold font-mono text-slate-800 dark:text-slate-100">
              {metrics.paragraphs.toLocaleString("pt-BR")}
            </div>
            <div className="text-[11px] uppercase font-bold text-slate-500 dark:text-slate-400">
              Parágrafos
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-center">
            <div className="text-2xl font-bold font-mono text-slate-800 dark:text-slate-100">
              {metrics.bytes.toLocaleString("pt-BR")}
            </div>
            <div className="text-[11px] uppercase font-bold text-slate-500 dark:text-slate-400">
              Bytes UTF-8
            </div>
          </div>
        </div>

        {/* Conversor de caixa */}
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Conversor de Maiúsculas / Minúsculas
          </div>
          <div className="flex flex-wrap gap-2">
            {primaryButtons.map((b) => (
              <button
                key={b.mode}
                type="button"
                onClick={() => applyTransform(b.mode, b.label)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  b.primary
                    ? "prometheus-btn-primary"
                    : "bg-slate-700 hover:bg-slate-600 text-white"
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>

        {/* Padrões de código */}
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Padrões de Código &amp; Limpeza
          </div>
          <div className="flex flex-wrap gap-2">
            {codeButtons.map((b) => (
              <button
                key={b.mode}
                type="button"
                onClick={() => applyTransform(b.mode, b.label)}
                className={`px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-night-card2 border border-slate-300 dark:border-night-line hover:border-brand text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer ${
                  b.mono ? "font-mono" : ""
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>

        {/* Editor */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-400">
              Texto
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold bg-slate-200 dark:bg-night-card2 text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-300 dark:hover:bg-night-bg transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Desfazer
              </button>
              <button
                type="button"
                onClick={() => onCopy(text, "Texto copiado!")}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer"
              >
                <Copy className="w-3 h-3" /> Copiar
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="px-3 py-1 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer"
              >
                Limpar
              </button>
            </div>
          </div>
          <textarea
            rows={9}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Digite ou cole seu texto aqui para contar caracteres e converter entre maiúsculas, minúsculas ou formatos de código..."
            className="w-full p-4 text-sm font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand leading-relaxed"
          />
        </div>
      </div>
    </article>
  );
}
