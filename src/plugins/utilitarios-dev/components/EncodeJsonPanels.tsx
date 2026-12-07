import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Code2,
  Copy,
  FileCode2,
  Link2,
  UserCheck,
} from "lucide-react";
import {
  measureJsonStats,
  runEncodeDecode,
  sortObjectKeysDeep,
  utf8ToBase64,
  type EncodeMode,
} from "../crypto-utils";

interface PanelProps {
  onCopy: (text: string, label?: string) => void;
  onNotify: (msg: string, variant?: "info" | "success" | "error") => void;
}

export function EncodePanel({ onCopy }: PanelProps) {
  const [mode, setMode] = useState<EncodeMode>("base64");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Basic Auth
  const [basicUser, setBasicUser] = useState("");
  const [basicPass, setBasicPass] = useState("");
  const basicHeader = useMemo(() => {
    if (!basicUser && !basicPass) return "";
    return `Authorization: Basic ${utf8ToBase64(`${basicUser}:${basicPass}`)}`;
  }, [basicUser, basicPass]);

  // URL Parser
  const [urlInput, setUrlInput] = useState("");
  const parsedUrl = useMemo(() => {
    const raw = urlInput.trim();
    if (!raw) return null;
    try {
      const normalized = /^https?:\/\//i.test(raw)
        ? raw
        : raw.startsWith("?")
          ? `https://local.dev/${raw}`
          : `https://${raw}`;
      const u = new URL(normalized);
      return {
        valid: true as const,
        host: u.host,
        pathname: u.pathname,
        params: Array.from(u.searchParams.entries()),
      };
    } catch {
      return { valid: false as const };
    }
  }, [urlInput]);

  const execute = (direction: "encode" | "decode") => {
    setError(null);
    try {
      setOutput(runEncodeDecode(mode, direction, input));
    } catch (err) {
      setError(
        `Erro ao ${direction === "encode" ? "codificar" : "decodificar"}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  };

  return (
    <div className="space-y-5">
      <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Code2 className="w-4 h-4 text-brand" />
              Codificadores &amp; Conversores
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Base64, Base64URL, URL Encode, HTML Entities, Texto ↔ Hex e Basic Auth.
            </p>
          </div>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as EncodeMode)}
            className="px-3 py-1.5 text-xs font-bold rounded-lg bg-white dark:bg-night-card2 border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
          >
            <option value="base64">Base64 (UTF-8)</option>
            <option value="base64url">Base64URL</option>
            <option value="url">URL Encode / Decode</option>
            <option value="hex">Texto ↔ Hexadecimal</option>
            <option value="html">HTML Entities</option>
          </select>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Entrada
              </label>
              <textarea
                rows={5}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Digite o texto original ou codificado..."
                className="w-full p-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Saída
              </label>
              <textarea
                rows={5}
                readOnly
                value={output}
                className="w-full p-3 text-xs font-mono rounded-lg bg-slate-100/70 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => execute("encode")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg prometheus-btn-primary text-xs font-bold uppercase cursor-pointer"
            >
              Codificar <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => execute("decode")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Decodificar
            </button>
            <button
              type="button"
              onClick={() => {
                setInput(output);
                setOutput(input);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-200 dark:bg-night-card2 text-slate-700 dark:text-slate-200 text-xs font-bold uppercase cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> Inverter
            </button>
            <button
              type="button"
              onClick={() => onCopy(output, "Saída copiada!")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Copiar Saída
            </button>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              {error}
            </div>
          )}
        </div>
      </article>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Basic Auth */}
        <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
          <div className="px-5 py-3 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-brand" /> Gerador Basic Auth
            </h4>
          </div>
          <div className="p-5 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={basicUser}
                onChange={(e) => setBasicUser(e.target.value)}
                placeholder="Usuário / Key"
                className="px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              />
              <input
                type="text"
                value={basicPass}
                onChange={(e) => setBasicPass(e.target.value)}
                placeholder="Senha / Secret"
                className="px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line">
              <input
                readOnly
                value={basicHeader}
                placeholder="Authorization: Basic ..."
                className="flex-1 bg-transparent font-mono text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onCopy(basicHeader, "Header Basic Auth copiado!")}
                className="p-1.5 rounded bg-slate-200 dark:bg-night-card2 hover:bg-brand hover:text-white cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </article>

        {/* URL Parser */}
        <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
          <div className="px-5 py-3 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-brand" /> Parser de URL &amp; Query Params
            </h4>
          </div>
          <div className="p-5 space-y-3">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://api.exemplo.com/items?page=1&lang=pt&active=true"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
            />
            <div className="text-xs font-mono bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line rounded-lg p-3 text-slate-500 max-h-40 overflow-y-auto space-y-2">
              {!parsedUrl ? (
                <span>Cole uma URL para inspecionar os parâmetros.</span>
              ) : !parsedUrl.valid ? (
                <span className="text-rose-500">URL inválida.</span>
              ) : (
                <>
                  <div className="text-[11px] text-slate-500">
                    <div>
                      <strong>Host:</strong> {parsedUrl.host}
                    </div>
                    <div>
                      <strong>Path:</strong> {parsedUrl.pathname}
                    </div>
                  </div>
                  {parsedUrl.params.length === 0 ? (
                    <div className="text-slate-400 italic">
                      Nenhum query parameter encontrado.
                    </div>
                  ) : (
                    parsedUrl.params.map(([k, v], i) => (
                      <div
                        key={`${k}-${i}`}
                        className="flex justify-between gap-2 py-1 border-b border-slate-200 dark:border-night-line last:border-b-0"
                      >
                        <span className="text-brand font-bold">{k}</span>
                        <span className="text-slate-700 dark:text-slate-200 break-all">{v}</span>
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}

export function JsonPanel({ onCopy, onNotify }: PanelProps) {
  const [text, setText] = useState("");

  const validation = useMemo(() => {
    const raw = text.trim();
    if (!raw) return { state: "empty" as const };
    try {
      const parsed = JSON.parse(raw);
      const stats = measureJsonStats(parsed);
      const bytes = new TextEncoder().encode(text).length;
      return { state: "valid" as const, parsed, stats, bytes };
    } catch (err) {
      return {
        state: "invalid" as const,
        error: err instanceof Error ? err.message : "JSON inválido",
      };
    }
  }, [text]);

  const applyAction = (
    action: "pretty-2" | "pretty-4" | "minify" | "sort" | "escape" | "unescape"
  ) => {
    const raw = text.trim();
    if (!raw) return;
    try {
      if (action === "unescape") {
        const unescaped = JSON.parse(raw);
        setText(typeof unescaped === "string" ? unescaped : JSON.stringify(unescaped, null, 2));
        onNotify("JSON desescapado!", "success");
        return;
      }
      const parsed = JSON.parse(raw);
      if (action === "pretty-2") setText(JSON.stringify(parsed, null, 2));
      else if (action === "pretty-4") setText(JSON.stringify(parsed, null, 4));
      else if (action === "minify") setText(JSON.stringify(parsed));
      else if (action === "sort") setText(JSON.stringify(sortObjectKeysDeep(parsed), null, 2));
      else if (action === "escape") setText(JSON.stringify(JSON.stringify(parsed)));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "JSON inválido", "error");
    }
  };

  const loadSample = () => {
    setText(
      JSON.stringify(
        {
          service: "Prometheus",
          version: "1.0.0",
          active: true,
          tokens: { algorithm: "CSPRNG", bits: 256 },
          modules: ["tokens", "jwt", "hash", "json"],
        },
        null,
        2
      )
    );
  };

  return (
    <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
      <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-brand" />
            JSON Formatador &amp; Validador
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Formate, minifique, ordene chaves, escape para string e valide estruturas JSON.
          </p>
        </div>

        <span
          className={`text-xs font-bold px-2.5 py-1 rounded ${
            validation.state === "valid"
              ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300"
              : validation.state === "invalid"
                ? "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300"
                : "bg-slate-200 dark:bg-night-card2 text-slate-600 dark:text-slate-300"
          }`}
        >
          {validation.state === "valid"
            ? "JSON Válido"
            : validation.state === "invalid"
              ? "JSON Inválido"
              : "Aguardando JSON"}
        </span>
      </div>

      <div className="p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => applyAction("pretty-2")}
            className="px-3 py-1.5 rounded-lg prometheus-btn-primary text-xs font-bold uppercase cursor-pointer"
          >
            Formatar (2 esp.)
          </button>
          <button
            type="button"
            onClick={() => applyAction("pretty-4")}
            className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase cursor-pointer"
          >
            Formatar (4 esp.)
          </button>
          <button
            type="button"
            onClick={() => applyAction("minify")}
            className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase cursor-pointer"
          >
            Minificar
          </button>
          <button
            type="button"
            onClick={() => applyAction("sort")}
            className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase cursor-pointer"
          >
            Ordenar Chaves
          </button>
          <button
            type="button"
            onClick={() => applyAction("escape")}
            className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-night-card2 text-slate-700 dark:text-slate-200 text-xs font-bold uppercase cursor-pointer"
          >
            Escapar String
          </button>
          <button
            type="button"
            onClick={() => applyAction("unescape")}
            className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-night-card2 text-slate-700 dark:text-slate-200 text-xs font-bold uppercase cursor-pointer"
          >
            Desescapar
          </button>
          <button
            type="button"
            onClick={loadSample}
            className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-night-card2 text-slate-700 dark:text-slate-200 text-xs font-bold uppercase cursor-pointer"
          >
            Exemplo
          </button>
          <button
            type="button"
            onClick={() => onCopy(text, "JSON copiado!")}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> Copiar
          </button>
        </div>

        <textarea
          rows={12}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder='{"status": "ok", "services": ["tokens", "jwt", "hash"]}'
          className="w-full p-4 text-xs font-mono rounded-lg bg-slate-950 text-slate-100 border border-slate-800 focus:outline-none focus:border-brand leading-relaxed"
        />

        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 flex flex-wrap gap-4">
          {validation.state === "valid" && (
            <>
              <span>
                Raiz: <strong className="text-slate-700 dark:text-slate-200">{validation.stats.rootType}</strong>
              </span>
              <span>
                Chaves: <strong className="text-slate-700 dark:text-slate-200">{validation.stats.keys}</strong>
              </span>
              <span>
                Profundidade: <strong className="text-slate-700 dark:text-slate-200">{validation.stats.maxDepth}</strong>
              </span>
              <span>
                Tamanho: <strong className="text-slate-700 dark:text-slate-200">{validation.bytes} bytes</strong>
              </span>
            </>
          )}
          {validation.state === "invalid" && (
            <span className="text-rose-600 dark:text-rose-400 font-semibold">
              {validation.error}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
