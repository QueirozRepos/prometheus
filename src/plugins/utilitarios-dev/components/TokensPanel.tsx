import { useEffect, useState } from "react";
import { Copy, FileText, History, Key, RefreshCw, Zap } from "lucide-react";
import {
  BYTE_FORMATS,
  generateTokens,
  type TokenFormat,
  type TokenGenerationResult,
} from "../crypto-utils";

interface HistoryEntry {
  value: string;
  meta: string;
  time: string;
}

interface TokensPanelProps {
  onCopy: (text: string, label?: string) => void;
  onNotify: (msg: string, variant?: "info" | "success" | "error") => void;
}

type PresetId = "hex256" | "hex160" | "hex512" | "jwt" | "apikey" | "password";

export function TokensPanel({ onCopy, onNotify }: TokensPanelProps) {
  const [format, setFormat] = useState<TokenFormat>("hex");
  const [size, setSize] = useState(32);
  const [count, setCount] = useState(1);
  const [prefix, setPrefix] = useState("");
  const [envKey, setEnvKey] = useState("API_SECRET_KEY");
  const [includeLower, setIncludeLower] = useState(true);
  const [includeUpper, setIncludeUpper] = useState(true);
  const [includeNumbers, setIncludeNumbers] = useState(true);
  const [includeSymbols, setIncludeSymbols] = useState(false);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);
  const [activePreset, setActivePreset] = useState<PresetId | null>("hex256");

  const [result, setResult] = useState<TokenGenerationResult>(() =>
    generateTokens({ format: "hex", bytes: 32, count: 1, envKey: "API_SECRET_KEY" })
  );
  const [history, setHistory] = useState<HistoryEntry[]>(() => [
    {
      value: result.tokens[0] || "",
      meta: `${result.format} (${result.length} chars, ${result.entropyBits} bits)`,
      time: new Date().toLocaleTimeString("pt-BR"),
    },
  ]);

  const isByteFormat = BYTE_FORMATS.has(format);

  const runGenerate = (overrides?: Partial<{
    format: TokenFormat;
    size: number;
    count: number;
    prefix: string;
    envKey: string;
    includeLower: boolean;
    includeUpper: boolean;
    includeNumbers: boolean;
    includeSymbols: boolean;
    excludeAmbiguous: boolean;
  }>) => {
    const f = overrides?.format ?? format;
    const s = overrides?.size ?? size;
    const c = overrides?.count ?? count;
    const p = overrides?.prefix ?? prefix;
    const e = overrides?.envKey ?? envKey;
    const byteFmt = BYTE_FORMATS.has(f);

    try {
      const next = generateTokens({
        format: f,
        count: c,
        prefix: p,
        envKey: e,
        bytes: byteFmt ? s : undefined,
        length: byteFmt ? undefined : s,
        includeLower: overrides?.includeLower ?? includeLower,
        includeUpper: overrides?.includeUpper ?? includeUpper,
        includeNumbers: overrides?.includeNumbers ?? includeNumbers,
        includeSymbols: overrides?.includeSymbols ?? includeSymbols,
        excludeAmbiguous: overrides?.excludeAmbiguous ?? excludeAmbiguous,
      });
      setResult(next);
      if (next.tokens[0]) {
        setHistory((prev) =>
          [
            {
              value: next.tokens[0],
              meta: `${next.format} (${next.length} chars, ${next.entropyBits} bits)`,
              time: new Date().toLocaleTimeString("pt-BR"),
            },
            ...prev,
          ].slice(0, 12)
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao gerar token.", "error");
    }
  };

  useEffect(() => {
    // Atualiza quando mudam as checkboxes de charset
  }, []);

  const applyPreset = (preset: PresetId) => {
    setActivePreset(preset);
    if (preset === "hex256") {
      setFormat("hex");
      setSize(32);
      setCount(1);
      setPrefix("");
      setEnvKey("API_SECRET_KEY");
      runGenerate({ format: "hex", size: 32, count: 1, prefix: "", envKey: "API_SECRET_KEY" });
    } else if (preset === "hex160") {
      setFormat("hex");
      setSize(20);
      setCount(1);
      setPrefix("");
      setEnvKey("SECRET_KEY");
      runGenerate({ format: "hex", size: 20, count: 1, prefix: "", envKey: "SECRET_KEY" });
    } else if (preset === "hex512") {
      setFormat("hex");
      setSize(64);
      setCount(1);
      setPrefix("");
      setEnvKey("MASTER_ENCRYPTION_KEY");
      runGenerate({
        format: "hex",
        size: 64,
        count: 1,
        prefix: "",
        envKey: "MASTER_ENCRYPTION_KEY",
      });
    } else if (preset === "jwt") {
      setFormat("base64url");
      setSize(48);
      setCount(1);
      setPrefix("");
      setEnvKey("JWT_SECRET");
      runGenerate({ format: "base64url", size: 48, count: 1, prefix: "", envKey: "JWT_SECRET" });
    } else if (preset === "apikey") {
      setFormat("api-key");
      setSize(40);
      setCount(1);
      setPrefix("prm_live_");
      setEnvKey("PROMETHEUS_API_KEY");
      setIncludeLower(true);
      setIncludeUpper(true);
      setIncludeNumbers(true);
      setIncludeSymbols(false);
      runGenerate({
        format: "api-key",
        size: 40,
        count: 1,
        prefix: "prm_live_",
        envKey: "PROMETHEUS_API_KEY",
        includeLower: true,
        includeUpper: true,
        includeNumbers: true,
        includeSymbols: false,
      });
    } else if (preset === "password") {
      setFormat("password");
      setSize(32);
      setCount(1);
      setPrefix("");
      setEnvKey("DB_PASSWORD");
      setIncludeLower(true);
      setIncludeUpper(true);
      setIncludeNumbers(true);
      setIncludeSymbols(true);
      setExcludeAmbiguous(true);
      runGenerate({
        format: "password",
        size: 32,
        count: 1,
        prefix: "",
        envKey: "DB_PASSWORD",
        includeLower: true,
        includeUpper: true,
        includeNumbers: true,
        includeSymbols: true,
        excludeAmbiguous: true,
      });
    }
  };

  const strengthColorMap = {
    emerald: "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300",
    blue: "prometheus-accent-badge",
    amber: "bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300",
    red: "bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300",
  };

  const outputText = result.tokens.join("\n");

  const handleCopyEnv = () => {
    const cleanKey = (envKey || "SECRET_KEY").trim().replace(/[^A-Za-z0-9_]/g, "") || "SECRET_KEY";
    const envLines = result.tokens
      .map((t, i) => `${result.tokens.length > 1 ? `${cleanKey}_${i + 1}` : cleanKey}=${t}`)
      .join("\n");
    onCopy(envLines, "Linha .env copiada!");
  };

  const presets: Array<{ id: PresetId; label: string; bolt?: boolean }> = [
    { id: "hex256", label: "Hex 256-bit (64 chars)", bolt: true },
    { id: "hex160", label: "Secret Key 160-bit (40 chars)" },
    { id: "hex512", label: "Hex 512-bit (128 chars)" },
    { id: "jwt", label: "JWT Secret (Base64URL)" },
    { id: "apikey", label: "API Key (prm_live_)" },
    { id: "password", label: "Senha Forte (32 chars)" },
  ];

  return (
    <div className="space-y-5">
      <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Key className="w-4 h-4 text-brand" />
              Gerador de Tokens &amp; Segredos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Gera chaves criptograficamente seguras (CSPRNG) prontas para APIs, webhooks e arquivos{" "}
              <code className="font-mono">.env</code>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono px-2.5 py-1 rounded bg-slate-200 dark:bg-night-card2 text-slate-700 dark:text-slate-300 font-semibold">
              {result.length} chars
            </span>
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded ${strengthColorMap[result.strength.color]}`}
            >
              {result.entropyBits} bits — {result.strength.label.split(" ")[0]}
            </span>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Presets */}
          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Presets Rápidos
            </span>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    activePreset === p.id
                      ? "prometheus-btn-primary shadow-xs"
                      : "bg-slate-100 dark:bg-night-card2 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-night-line hover:border-brand"
                  }`}
                >
                  {p.bolt && <Zap className="w-3 h-3" />}
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Resultado */}
          <div className="rounded-lg bg-slate-950 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="uppercase tracking-wider font-bold">Resultado Gerado</span>
              <span className="font-mono text-[11px]">
                formato: {result.format} • {isByteFormat ? `${size} bytes` : `${size} chars`}
                {result.count > 1 ? ` • ${result.count} itens` : ""}
              </span>
            </div>
            <textarea
              readOnly
              rows={Math.min(10, Math.max(2, result.tokens.length + 1))}
              value={outputText}
              className="w-full bg-transparent text-emerald-400 font-mono text-sm break-all focus:outline-none resize-y leading-relaxed"
            />
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => runGenerate()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg prometheus-btn-primary text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Gerar Novo
              </button>
              <button
                type="button"
                onClick={() => onCopy(outputText, "Token copiado!")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider transition cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Copiar
              </button>
              <button
                type="button"
                onClick={handleCopyEnv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 text-xs font-bold uppercase tracking-wider transition cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" /> Copiar como .env
              </button>
            </div>
          </div>

          {/* Configurações */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Formato
              </label>
              <select
                value={format}
                onChange={(e) => {
                  const nextFmt = e.target.value as TokenFormat;
                  setFormat(nextFmt);
                  setActivePreset(null);
                  runGenerate({ format: nextFmt });
                }}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
              >
                <option value="hex">Hex minúsculo (0-9a-f)</option>
                <option value="hex-upper">Hex MAIÚSCULO (0-9A-F)</option>
                <option value="base64url">Base64URL (URL-safe)</option>
                <option value="base64">Base64 padrão</option>
                <option value="api-key">API Key com Prefixo</option>
                <option value="alphanumeric">Alfanumérico</option>
                <option value="password">Senha Forte (c/ símbolos)</option>
                <option value="bytes-array">Array de Bytes</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                {isByteFormat ? "Tamanho (Bytes)" : "Comprimento (Chars)"}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={isByteFormat ? 4 : 8}
                  max={256}
                  value={size}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 32;
                    setSize(v);
                    setActivePreset(null);
                    runGenerate({ size: v });
                  }}
                  className="w-20 px-2.5 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                />
                <input
                  type="range"
                  min={isByteFormat ? 4 : 8}
                  max={128}
                  value={Math.min(128, size)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSize(v);
                    setActivePreset(null);
                    runGenerate({ size: v });
                  }}
                  className="flex-1 accent-brand"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Quantidade (1–50)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={count}
                onChange={(e) => {
                  const v = Math.min(50, Math.max(1, Number(e.target.value) || 1));
                  setCount(v);
                  runGenerate({ count: v });
                }}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Prefixo (Opcional)
              </label>
              <input
                type="text"
                value={prefix}
                onChange={(e) => {
                  setPrefix(e.target.value);
                  runGenerate({ prefix: e.target.value });
                }}
                placeholder="ex: prm_live_ ou whsec_"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Nome da Variável .env
              </label>
              <input
                type="text"
                value={envKey}
                onChange={(e) => setEnvKey(e.target.value)}
                placeholder="ex: SECRET_KEY"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
              />
            </div>

            {!isByteFormat && (
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-700 dark:text-slate-300 py-2">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLower}
                    onChange={(e) => {
                      setIncludeLower(e.target.checked);
                      runGenerate({ includeLower: e.target.checked });
                    }}
                    className="accent-brand"
                  />
                  a-z
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeUpper}
                    onChange={(e) => {
                      setIncludeUpper(e.target.checked);
                      runGenerate({ includeUpper: e.target.checked });
                    }}
                    className="accent-brand"
                  />
                  A-Z
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeNumbers}
                    onChange={(e) => {
                      setIncludeNumbers(e.target.checked);
                      runGenerate({ includeNumbers: e.target.checked });
                    }}
                    className="accent-brand"
                  />
                  0-9
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSymbols}
                    onChange={(e) => {
                      setIncludeSymbols(e.target.checked);
                      runGenerate({ includeSymbols: e.target.checked });
                    }}
                    className="accent-brand"
                  />
                  Símbolos (!@#)
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={excludeAmbiguous}
                    onChange={(e) => {
                      setExcludeAmbiguous(e.target.checked);
                      runGenerate({ excludeAmbiguous: e.target.checked });
                    }}
                    className="accent-brand"
                  />
                  Sem ambíguos (0O1lI)
                </label>
              </div>
            )}
          </div>
        </div>
      </article>

      {/* Histórico da Sessão */}
      <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        <div className="px-5 py-3 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 inline-flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" /> Histórico da Sessão (Memória Local)
          </span>
          <button
            type="button"
            onClick={() => {
              setHistory([]);
              onNotify("Histórico limpo.", "info");
            }}
            className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-semibold cursor-pointer"
          >
            Limpar histórico
          </button>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-night-line max-h-56 overflow-y-auto text-xs">
          {history.length === 0 ? (
            <div className="px-5 py-4 text-slate-400 italic">
              Os tokens gerados nesta sessão aparecerão aqui.
            </div>
          ) : (
            history.map((item, idx) => (
              <div
                key={`${item.time}-${idx}`}
                className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-night-card2"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-slate-800 dark:text-slate-100 truncate">
                    {item.value}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {item.meta} • {item.time}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onCopy(item.value, "Token do histórico copiado!")}
                  className="shrink-0 p-1.5 rounded-md bg-slate-100 dark:bg-night-bg hover:bg-brand hover:text-white transition cursor-pointer"
                  title="Copiar"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </article>
    </div>
  );
}
