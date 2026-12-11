import { useMemo, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  Lock,
  Plus,
  RotateCcw,
  Settings2,
  Terminal,
  Trash2,
  Upload,
} from "lucide-react";

interface CurlPanelProps {
  onCopy: (text: string, label?: string) => void;
  onNotify: (msg: string, variant?: "info" | "success" | "error") => void;
}

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
type AuthType = "none" | "bearer" | "basic" | "apikey";
type BodyType = "none" | "json" | "raw" | "urlencoded" | "formdata";
type ShellTarget = "bash" | "cmd" | "powershell";
type ConfigTab = "params" | "headers" | "auth" | "body" | "options";

interface KeyValueRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  isFile?: boolean;
}

const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

const METHOD_BADGE_CLASS: Record<HttpMethod, string> = {
  GET: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  POST: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  PUT: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300",
  PATCH: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300",
  DELETE: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300",
  HEAD: "bg-slate-200 text-slate-800 dark:bg-slate-600/30 dark:text-slate-300",
  OPTIONS: "bg-slate-200 text-slate-800 dark:bg-slate-600/30 dark:text-slate-300",
};

const COMMON_HEADERS: Array<{ label: string; key: string; value: string }> = [
  { label: "JSON Content-Type", key: "Content-Type", value: "application/json" },
  { label: "Accept JSON", key: "Accept", value: "application/json" },
  { label: "User-Agent", key: "User-Agent", value: "Prometheus-Client/1.0" },
  { label: "Cache-Control", key: "Cache-Control", value: "no-cache" },
];

function makeId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function escapeBashSingleQuote(val: string): string {
  return `'${val.replace(/'/g, `'\\''`)}'`;
}

function escapeCmdDoubleQuote(val: string): string {
  return `"${val.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/%/g, "%%")}"`;
}

function escapePowerShellSingleQuote(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

function quoteArg(val: string, shell: ShellTarget): string {
  if (shell === "bash") return escapeBashSingleQuote(val);
  if (shell === "cmd") return escapeCmdDoubleQuote(val);
  return escapePowerShellSingleQuote(val);
}

/**
 * Tokeniza um comando cURL simples para preenchimento automático dos campos.
 */
function tokenizeCurlCommand(input: string): string[] {
  const cleaned = input.replace(/\\\r?\n/g, " ").replace(/\^\r?\n/g, " ").trim();
  const tokens: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (quote) {
      if (ch === "\\" && quote === '"' && i + 1 < cleaned.length) {
        current += cleaned[i + 1];
        i++;
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

export function CurlPanel({ onCopy, onNotify }: CurlPanelProps) {
  const [method, setMethod] = useState<HttpMethod>("GET");
  const [url, setUrl] = useState("https://api.exemplo.com/v1/usuarios");
  const [activeTab, setActiveTab] = useState<ConfigTab>("params");

  const [params, setParams] = useState<KeyValueRow[]>([
    { id: makeId(), key: "page", value: "1", enabled: true },
    { id: makeId(), key: "limit", value: "20", enabled: true },
  ]);

  const [headers, setHeaders] = useState<KeyValueRow[]>([
    { id: makeId(), key: "Accept", value: "application/json", enabled: true },
  ]);

  // Auth
  const [authType, setAuthType] = useState<AuthType>("none");
  const [bearerToken, setBearerToken] = useState("");
  const [basicUser, setBasicUser] = useState("");
  const [basicPass, setBasicPass] = useState("");
  const [apiKeyName, setApiKeyName] = useState("X-API-Key");
  const [apiKeyValue, setApiKeyValue] = useState("");
  const [apiKeyIn, setApiKeyIn] = useState<"header" | "query">("header");

  // Body
  const [bodyType, setBodyType] = useState<BodyType>("none");
  const [jsonBody, setJsonBody] = useState('{\n  "nome": "Maria Silva",\n  "ativo": true\n}');
  const [rawBody, setRawBody] = useState("");
  const [urlEncodedRows, setUrlEncodedRows] = useState<KeyValueRow[]>([
    { id: makeId(), key: "grant_type", value: "client_credentials", enabled: true },
  ]);
  const [formDataRows, setFormDataRows] = useState<KeyValueRow[]>([
    { id: makeId(), key: "arquivo", value: "./documento.pdf", enabled: true, isFile: true },
    { id: makeId(), key: "descricao", value: "Comprovante", enabled: true, isFile: false },
  ]);

  // Flags / Options
  const [followRedirects, setFollowRedirects] = useState(true);
  const [insecureSsl, setInsecureSsl] = useState(false);
  const [includeHeaders, setIncludeHeaders] = useState(false);
  const [verbose, setVerbose] = useState(false);
  const [silent, setSilent] = useState(false);
  const [compressed, setCompressed] = useState(false);
  const [maxTime, setMaxTime] = useState("");
  const [proxyUrl, setProxyUrl] = useState("");

  // Output formatting
  const [shellTarget, setShellTarget] = useState<ShellTarget>("bash");
  const [multiline, setMultiline] = useState(true);
  const [longFlags, setLongFlags] = useState(false);

  // Import cURL modal/drawer inline
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState("");

  const jsonValidation = useMemo(() => {
    if (bodyType !== "json") return { valid: true, error: null as string | null };
    const trimmed = jsonBody.trim();
    if (!trimmed) return { valid: true, error: null };
    try {
      JSON.parse(trimmed);
      return { valid: true, error: null };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : "JSON inválido",
      };
    }
  }, [bodyType, jsonBody]);

  const finalUrl = useMemo(() => {
    const base = url.trim() || "https://api.exemplo.com";
    const activeParams = params.filter((p) => p.enabled && p.key.trim() !== "");
    if (authType === "apikey" && apiKeyIn === "query" && apiKeyName.trim() && apiKeyValue) {
      activeParams.push({
        id: "apikey-query",
        key: apiKeyName.trim(),
        value: apiKeyValue,
        enabled: true,
      });
    }
    if (activeParams.length === 0) return base;

    const queryPairs = activeParams.map(
      (p) => `${encodeURIComponent(p.key.trim())}=${encodeURIComponent(p.value)}`
    );
    const separator = base.includes("?") ? "&" : "?";
    return `${base}${separator}${queryPairs.join("&")}`;
  }, [url, params, authType, apiKeyIn, apiKeyName, apiKeyValue]);

  const curlCommand = useMemo(() => {
    const cmdBin = shellTarget === "powershell" ? "curl.exe" : "curl";
    const parts: string[] = [];

    const fMethod = longFlags ? "--request" : "-X";
    const fHeader = longFlags ? "--header" : "-H";
    const fData = longFlags ? "--data-raw" : "-d";
    const fForm = longFlags ? "--form" : "-F";
    const fUrlEncode = "--data-urlencode";
    const fUser = longFlags ? "--user" : "-u";

    if (method !== "GET" || bodyType !== "none") {
      parts.push(`${fMethod} ${method}`);
    }

    parts.push(quoteArg(finalUrl, shellTarget));

    if (followRedirects) parts.push(longFlags ? "--location" : "-L");
    if (insecureSsl) parts.push(longFlags ? "--insecure" : "-k");
    if (includeHeaders) parts.push(longFlags ? "--include" : "-i");
    if (verbose) parts.push(longFlags ? "--verbose" : "-v");
    if (silent) parts.push(longFlags ? "--silent" : "-s");
    if (compressed) parts.push("--compressed");
    if (maxTime.trim() && Number(maxTime) > 0) {
      parts.push(`--max-time ${Number(maxTime)}`);
    }
    if (proxyUrl.trim()) {
      parts.push(`${longFlags ? "--proxy" : "-x"} ${quoteArg(proxyUrl.trim(), shellTarget)}`);
    }

    // Headers
    const effectiveHeaders = headers.filter((h) => h.enabled && h.key.trim() !== "");
    const hasContentType = effectiveHeaders.some(
      (h) => h.key.trim().toLowerCase() === "content-type"
    );

    if (bodyType === "json" && !hasContentType) {
      effectiveHeaders.unshift({
        id: "auto-ct-json",
        key: "Content-Type",
        value: "application/json",
        enabled: true,
      });
    }

    if (authType === "bearer" && bearerToken.trim()) {
      effectiveHeaders.push({
        id: "auth-bearer",
        key: "Authorization",
        value: `Bearer ${bearerToken.trim()}`,
        enabled: true,
      });
    } else if (authType === "apikey" && apiKeyIn === "header" && apiKeyName.trim()) {
      effectiveHeaders.push({
        id: "auth-apikey",
        key: apiKeyName.trim(),
        value: apiKeyValue,
        enabled: true,
      });
    }

    for (const h of effectiveHeaders) {
      parts.push(`${fHeader} ${quoteArg(`${h.key.trim()}: ${h.value}`, shellTarget)}`);
    }

    if (authType === "basic" && (basicUser || basicPass)) {
      parts.push(`${fUser} ${quoteArg(`${basicUser}:${basicPass}`, shellTarget)}`);
    }

    // Body
    if (bodyType === "json" && jsonBody.trim()) {
      let payload = jsonBody.trim();
      if (shellTarget === "cmd" || !multiline) {
        try {
          payload = JSON.stringify(JSON.parse(payload));
        } catch {
          payload = payload.replace(/\r?\n/g, " ");
        }
      }
      parts.push(`${fData} ${quoteArg(payload, shellTarget)}`);
    } else if (bodyType === "raw" && rawBody) {
      parts.push(`${fData} ${quoteArg(rawBody, shellTarget)}`);
    } else if (bodyType === "urlencoded") {
      for (const row of urlEncodedRows) {
        if (!row.enabled || !row.key.trim()) continue;
        parts.push(`${fUrlEncode} ${quoteArg(`${row.key.trim()}=${row.value}`, shellTarget)}`);
      }
    } else if (bodyType === "formdata") {
      for (const row of formDataRows) {
        if (!row.enabled || !row.key.trim()) continue;
        const val = row.isFile && !row.value.startsWith("@") ? `@${row.value}` : row.value;
        parts.push(`${fForm} ${quoteArg(`${row.key.trim()}=${val}`, shellTarget)}`);
      }
    }

    if (!multiline) {
      return `${cmdBin} ${parts.join(" ")}`;
    }

    const cont = shellTarget === "cmd" ? " ^" : shellTarget === "powershell" ? " `" : " \\";
    if (parts.length === 1) {
      return `${cmdBin} ${parts[0]}`;
    }
    return `${cmdBin} ${parts.join(`${cont}\n  `)}`;
  }, [
    shellTarget,
    longFlags,
    method,
    bodyType,
    finalUrl,
    followRedirects,
    insecureSsl,
    includeHeaders,
    verbose,
    silent,
    compressed,
    maxTime,
    proxyUrl,
    headers,
    authType,
    bearerToken,
    apiKeyIn,
    apiKeyName,
    apiKeyValue,
    basicUser,
    basicPass,
    jsonBody,
    rawBody,
    urlEncodedRows,
    formDataRows,
    multiline,
  ]);

  const updateList = (
    setter: React.Dispatch<React.SetStateAction<KeyValueRow[]>>,
    id: string,
    patch: Partial<KeyValueRow>
  ) => {
    setter((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeRow = (setter: React.Dispatch<React.SetStateAction<KeyValueRow[]>>, id: string) => {
    setter((prev) => prev.filter((row) => row.id !== id));
  };

  const formatJsonBody = () => {
    try {
      const parsed = JSON.parse(jsonBody);
      setJsonBody(JSON.stringify(parsed, null, 2));
      onNotify("JSON formatado.", "success");
    } catch {
      onNotify("Não foi possível formatar: JSON inválido.", "error");
    }
  };

  const applyPreset = (preset: "get" | "post-json" | "bearer" | "form" | "graphql") => {
    if (preset === "get") {
      setMethod("GET");
      setUrl("https://api.exemplo.com/v1/itens");
      setParams([{ id: makeId(), key: "ativo", value: "true", enabled: true }]);
      setHeaders([{ id: makeId(), key: "Accept", value: "application/json", enabled: true }]);
      setAuthType("none");
      setBodyType("none");
    } else if (preset === "post-json") {
      setMethod("POST");
      setUrl("https://api.exemplo.com/v1/usuarios");
      setParams([]);
      setHeaders([{ id: makeId(), key: "Accept", value: "application/json", enabled: true }]);
      setAuthType("none");
      setBodyType("json");
      setJsonBody('{\n  "nome": "Ana Costa",\n  "email": "ana@exemplo.com"\n}');
    } else if (preset === "bearer") {
      setMethod("GET");
      setUrl("https://api.exemplo.com/v1/perfil");
      setParams([]);
      setHeaders([{ id: makeId(), key: "Accept", value: "application/json", enabled: true }]);
      setAuthType("bearer");
      setBearerToken("seu_token_jwt_aqui");
      setBodyType("none");
    } else if (preset === "form") {
      setMethod("POST");
      setUrl("https://auth.exemplo.com/oauth/token");
      setParams([]);
      setHeaders([]);
      setAuthType("none");
      setBodyType("urlencoded");
      setUrlEncodedRows([
        { id: makeId(), key: "grant_type", value: "client_credentials", enabled: true },
        { id: makeId(), key: "client_id", value: "app_123", enabled: true },
      ]);
    } else if (preset === "graphql") {
      setMethod("POST");
      setUrl("https://api.exemplo.com/graphql");
      setParams([]);
      setHeaders([{ id: makeId(), key: "Accept", value: "application/json", enabled: true }]);
      setAuthType("none");
      setBodyType("json");
      setJsonBody('{\n  "query": "query { viewer { id name } }"\n}');
    }
    onNotify("Modelo aplicado.", "info");
  };

  const handleImportCurl = () => {
    const tokens = tokenizeCurlCommand(importText);
    if (tokens.length === 0) {
      onNotify("Cole um comando cURL válido para importar.", "error");
      return;
    }

    let parsedMethod: HttpMethod | null = null;
    let parsedUrl = "";
    const parsedHeaders: KeyValueRow[] = [];
    let parsedBody = "";
    const parsedForm: KeyValueRow[] = [];
    let parsedBasic: [string, string] | null = null;
    let parsedFollow = false;
    let parsedInsecure = false;
    let parsedInclude = false;
    let parsedVerbose = false;
    let parsedSilent = false;
    let parsedCompressed = false;
    let parsedMaxTime = "";
    let parsedProxy = "";

    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (i === 0 && (tk === "curl" || tk === "curl.exe")) continue;

      if (tk === "-X" || tk === "--request") {
        const next = (tokens[i + 1] ?? "").toUpperCase() as HttpMethod;
        if (HTTP_METHODS.includes(next)) parsedMethod = next;
        i++;
      } else if (tk === "-H" || tk === "--header") {
        const rawH = tokens[i + 1] ?? "";
        const sep = rawH.indexOf(":");
        if (sep > 0) {
          parsedHeaders.push({
            id: makeId(),
            key: rawH.slice(0, sep).trim(),
            value: rawH.slice(sep + 1).trim(),
            enabled: true,
          });
        }
        i++;
      } else if (
        tk === "-d" ||
        tk === "--data" ||
        tk === "--data-raw" ||
        tk === "--data-binary"
      ) {
        parsedBody = tokens[i + 1] ?? "";
        i++;
      } else if (tk === "-F" || tk === "--form") {
        const rawF = tokens[i + 1] ?? "";
        const eq = rawF.indexOf("=");
        if (eq > 0) {
          const k = rawF.slice(0, eq);
          const v = rawF.slice(eq + 1);
          parsedForm.push({
            id: makeId(),
            key: k,
            value: v.startsWith("@") ? v.slice(1) : v,
            enabled: true,
            isFile: v.startsWith("@"),
          });
        }
        i++;
      } else if (tk === "-u" || tk === "--user") {
        const rawU = tokens[i + 1] ?? "";
        const sep = rawU.indexOf(":");
        if (sep >= 0) {
          parsedBasic = [rawU.slice(0, sep), rawU.slice(sep + 1)];
        } else {
          parsedBasic = [rawU, ""];
        }
        i++;
      } else if (tk === "-L" || tk === "--location") {
        parsedFollow = true;
      } else if (tk === "-k" || tk === "--insecure") {
        parsedInsecure = true;
      } else if (tk === "-i" || tk === "--include") {
        parsedInclude = true;
      } else if (tk === "-v" || tk === "--verbose") {
        parsedVerbose = true;
      } else if (tk === "-s" || tk === "--silent") {
        parsedSilent = true;
      } else if (tk === "--compressed") {
        parsedCompressed = true;
      } else if (tk === "--max-time" || tk === "-m") {
        parsedMaxTime = tokens[i + 1] ?? "";
        i++;
      } else if (tk === "-x" || tk === "--proxy") {
        parsedProxy = tokens[i + 1] ?? "";
        i++;
      } else if (!tk.startsWith("-") && !parsedUrl) {
        parsedUrl = tk;
      }
    }

    if (!parsedUrl) {
      onNotify("Não foi possível identificar a URL no comando cURL.", "error");
      return;
    }

    // Separa query params se houver
    try {
      const u = new URL(parsedUrl);
      const qEntries = Array.from(u.searchParams.entries());
      u.search = "";
      setUrl(u.toString());
      setParams(
        qEntries.map(([key, value]) => ({ id: makeId(), key, value, enabled: true }))
      );
    } catch {
      setUrl(parsedUrl);
      setParams([]);
    }

    // Extrai Bearer se presente nos headers
    const bearerHeader = parsedHeaders.find(
      (h) => h.key.toLowerCase() === "authorization" && /^bearer\s+/i.test(h.value)
    );
    if (bearerHeader) {
      setAuthType("bearer");
      setBearerToken(bearerHeader.value.replace(/^bearer\s+/i, "").trim());
      setHeaders(parsedHeaders.filter((h) => h.id !== bearerHeader.id));
    } else if (parsedBasic) {
      setAuthType("basic");
      setBasicUser(parsedBasic[0]);
      setBasicPass(parsedBasic[1]);
      setHeaders(parsedHeaders);
    } else {
      setAuthType("none");
      setHeaders(parsedHeaders);
    }

    if (parsedForm.length > 0) {
      setBodyType("formdata");
      setFormDataRows(parsedForm);
      setMethod(parsedMethod ?? "POST");
    } else if (parsedBody) {
      let isJson = false;
      try {
        const obj = JSON.parse(parsedBody);
        setJsonBody(JSON.stringify(obj, null, 2));
        isJson = true;
      } catch {
        // not JSON
      }
      if (isJson) {
        setBodyType("json");
      } else {
        setBodyType("raw");
        setRawBody(parsedBody);
      }
      setMethod(parsedMethod ?? "POST");
    } else {
      setBodyType("none");
      setMethod(parsedMethod ?? "GET");
    }

    setFollowRedirects(parsedFollow);
    setInsecureSsl(parsedInsecure);
    setIncludeHeaders(parsedInclude);
    setVerbose(parsedVerbose);
    setSilent(parsedSilent);
    setCompressed(parsedCompressed);
    setMaxTime(parsedMaxTime);
    setProxyUrl(parsedProxy);
    setShowImport(false);
    setImportText("");
    onNotify("Comando cURL importado com sucesso!", "success");
  };

  const resetAll = () => {
    setMethod("GET");
    setUrl("https://api.exemplo.com/v1/recurso");
    setParams([]);
    setHeaders([{ id: makeId(), key: "Accept", value: "application/json", enabled: true }]);
    setAuthType("none");
    setBearerToken("");
    setBasicUser("");
    setBasicPass("");
    setApiKeyValue("");
    setBodyType("none");
    setRawBody("");
    setFollowRedirects(true);
    setInsecureSsl(false);
    setIncludeHeaders(false);
    setVerbose(false);
    setSilent(false);
    setCompressed(false);
    setMaxTime("");
    setProxyUrl("");
    onNotify("Campos restaurados.", "info");
  };

  const activeParamsCount = params.filter((p) => p.enabled && p.key.trim()).length;
  const activeHeadersCount = headers.filter((h) => h.enabled && h.key.trim()).length;

  return (
    <div className="space-y-5">
      <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        {/* Cabeçalho */}
        <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-brand" />
              Gerador de cURL
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Monte, importe e exporte comandos cURL prontos para Bash, CMD ou PowerShell.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowImport((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-700 dark:text-slate-200 hover:border-brand cursor-pointer transition"
            >
              <Upload className="w-3.5 h-3.5" />
              {showImport ? "Fechar importação" : "Importar cURL"}
            </button>
            <button
              type="button"
              onClick={resetAll}
              title="Limpar e restaurar padrão"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpar
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Importador rápido */}
          {showImport && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Colar comando cURL existente
                </span>
                <button
                  type="button"
                  onClick={handleImportCurl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg prometheus-btn-primary text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Aplicar nos campos
                </button>
              </div>
              <textarea
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={`curl -X POST 'https://api.exemplo.com/v1/itens' -H 'Authorization: Bearer abc123' -d '{"nome":"teste"}'`}
                className="w-full p-3 text-xs font-mono rounded-lg bg-white dark:bg-night-card border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
              />
            </div>
          )}

          {/* Presets rápidos */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              Modelos:
            </span>
            {[
              { id: "get" as const, label: "GET JSON" },
              { id: "post-json" as const, label: "POST JSON" },
              { id: "bearer" as const, label: "Bearer Auth" },
              { id: "form" as const, label: "OAuth Form" },
              { id: "graphql" as const, label: "GraphQL" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-700 dark:text-slate-300 hover:border-brand cursor-pointer transition"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Barra Método + URL */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as HttpMethod)}
              aria-label="Método HTTP"
              className={`sm:w-36 px-3 py-2.5 text-xs font-mono font-bold rounded-lg border border-slate-300 dark:border-night-line focus:outline-none focus:border-brand cursor-pointer ${METHOD_BADGE_CLASS[method]}`}
            >
              {HTTP_METHODS.map((m) => (
                <option key={m} value={m} className="bg-white dark:bg-night-card text-slate-800 dark:text-slate-100">
                  {m}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://api.exemplo.com/v1/recurso"
              aria-label="URL da requisição"
              className="flex-1 px-3.5 py-2.5 text-sm font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
          </div>

          {/* Abas de configuração */}
          <div className="border border-slate-200 dark:border-night-line rounded-xl overflow-hidden">
            <div className="flex flex-wrap bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line">
              {(
                [
                  { id: "params", label: `Query Params${activeParamsCount ? ` (${activeParamsCount})` : ""}` },
                  { id: "headers", label: `Headers${activeHeadersCount ? ` (${activeHeadersCount})` : ""}` },
                  { id: "auth", label: `Auth${authType !== "none" ? " •" : ""}` },
                  { id: "body", label: `Body${bodyType !== "none" ? ` (${bodyType})` : ""}` },
                  { id: "options", label: "Opções cURL" },
                ] as const
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-4 py-2.5 text-xs font-bold border-b-2 transition cursor-pointer ${
                      isActive
                        ? "border-b-[var(--brand-primary)] text-[var(--brand-text)] bg-white dark:bg-night-card"
                        : "border-b-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="p-4 bg-white dark:bg-night-card">
              {/* TAB: PARAMS */}
              {activeTab === "params" && (
                <div className="space-y-3">
                  {params.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Nenhum parâmetro de query configurado.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {params.map((row) => (
                        <div key={row.id} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={row.enabled}
                            onChange={(e) => updateList(setParams, row.id, { enabled: e.target.checked })}
                            className="accent-brand cursor-pointer"
                            aria-label="Ativar parâmetro"
                          />
                          <input
                            type="text"
                            value={row.key}
                            onChange={(e) => updateList(setParams, row.id, { key: e.target.value })}
                            placeholder="chave"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            value={row.value}
                            onChange={(e) => updateList(setParams, row.id, { value: e.target.value })}
                            placeholder="valor"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => removeRow(setParams, row.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                            title="Remover"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setParams((prev) => [...prev, { id: makeId(), key: "", value: "", enabled: true }])
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-dashed border-slate-300 dark:border-night-line text-slate-600 dark:text-slate-300 hover:border-brand cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar parâmetro
                  </button>
                </div>
              )}

              {/* TAB: HEADERS */}
              {activeTab === "headers" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-400 mr-1">Atalhos:</span>
                    {COMMON_HEADERS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setHeaders((prev) => [
                            ...prev,
                            { id: makeId(), key: preset.key, value: preset.value, enabled: true },
                          ])
                        }
                        className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-600 dark:text-slate-300 hover:border-brand cursor-pointer"
                      >
                        + {preset.label}
                      </button>
                    ))}
                  </div>

                  {headers.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Nenhum header customizado adicionado.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {headers.map((row) => (
                        <div key={row.id} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={row.enabled}
                            onChange={(e) => updateList(setHeaders, row.id, { enabled: e.target.checked })}
                            className="accent-brand cursor-pointer"
                            aria-label="Ativar header"
                          />
                          <input
                            type="text"
                            value={row.key}
                            onChange={(e) => updateList(setHeaders, row.id, { key: e.target.value })}
                            placeholder="Header"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            value={row.value}
                            onChange={(e) => updateList(setHeaders, row.id, { value: e.target.value })}
                            placeholder="Valor"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => removeRow(setHeaders, row.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                            title="Remover"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setHeaders((prev) => [...prev, { id: makeId(), key: "", value: "", enabled: true }])
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-dashed border-slate-300 dark:border-night-line text-slate-600 dark:text-slate-300 hover:border-brand cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar header
                  </button>
                </div>
              )}

              {/* TAB: AUTH */}
              {activeTab === "auth" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: "none", label: "Sem autenticação" },
                        { id: "bearer", label: "Bearer Token" },
                        { id: "basic", label: "Basic Auth (-u)" },
                        { id: "apikey", label: "API Key" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAuthType(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                          authType === opt.id
                            ? "prometheus-btn-primary border-transparent"
                            : "bg-slate-50 dark:bg-night-bg border-slate-200 dark:border-night-line text-slate-600 dark:text-slate-300 hover:border-brand"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {authType === "none" && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" />
                      Nenhuma credencial será adicionada ao comando.
                    </p>
                  )}

                  {authType === "bearer" && (
                    <div>
                      <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                        Token Bearer
                      </label>
                      <input
                        type="text"
                        value={bearerToken}
                        onChange={(e) => setBearerToken(e.target.value)}
                        placeholder="eyJhbGciOiJIUzI1NiIs..."
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  )}

                  {authType === "basic" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                          Usuário
                        </label>
                        <input
                          type="text"
                          value={basicUser}
                          onChange={(e) => setBasicUser(e.target.value)}
                          placeholder="usuario"
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                          Senha
                        </label>
                        <input
                          type="text"
                          value={basicPass}
                          onChange={(e) => setBasicPass(e.target.value)}
                          placeholder="senha"
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  )}

                  {authType === "apikey" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                          Nome da Chave
                        </label>
                        <input
                          type="text"
                          value={apiKeyName}
                          onChange={(e) => setApiKeyName(e.target.value)}
                          placeholder="X-API-Key"
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                          Valor
                        </label>
                        <input
                          type="text"
                          value={apiKeyValue}
                          onChange={(e) => setApiKeyValue(e.target.value)}
                          placeholder="sk_live_..."
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                          Enviar em
                        </label>
                        <select
                          value={apiKeyIn}
                          onChange={(e) => setApiKeyIn(e.target.value as "header" | "query")}
                          className="w-full px-3 py-2 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                        >
                          <option value="header">Header</option>
                          <option value="query">Query Param</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB: BODY */}
              {activeTab === "body" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: "none", label: "Sem Body" },
                        { id: "json", label: "JSON" },
                        { id: "raw", label: "Texto / Raw" },
                        { id: "urlencoded", label: "x-www-form-urlencoded" },
                        { id: "formdata", label: "multipart/form-data (-F)" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBodyType(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                          bodyType === opt.id
                            ? "prometheus-btn-primary border-transparent"
                            : "bg-slate-50 dark:bg-night-bg border-slate-200 dark:border-night-line text-slate-600 dark:text-slate-300 hover:border-brand"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {bodyType === "json" && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          <FileJson className="w-3.5 h-3.5" />
                          {jsonValidation.valid ? (
                            <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" /> JSON válido
                            </span>
                          ) : (
                            <span className="text-rose-600 dark:text-rose-400">
                              {jsonValidation.error}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={formatJsonBody}
                          className="px-2.5 py-1 rounded text-xs font-semibold bg-slate-100 dark:bg-night-bg border border-slate-200 dark:border-night-line text-slate-700 dark:text-slate-200 hover:border-brand cursor-pointer"
                        >
                          Formatar JSON
                        </button>
                      </div>
                      <textarea
                        rows={7}
                        value={jsonBody}
                        onChange={(e) => setJsonBody(e.target.value)}
                        className="w-full p-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                  )}

                  {bodyType === "raw" && (
                    <textarea
                      rows={6}
                      value={rawBody}
                      onChange={(e) => setRawBody(e.target.value)}
                      placeholder="Corpo em texto puro, XML, etc..."
                      className="w-full p-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                    />
                  )}

                  {bodyType === "urlencoded" && (
                    <div className="space-y-2">
                      {urlEncodedRows.map((row) => (
                        <div key={row.id} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={row.enabled}
                            onChange={(e) =>
                              updateList(setUrlEncodedRows, row.id, { enabled: e.target.checked })
                            }
                            className="accent-brand cursor-pointer"
                          />
                          <input
                            type="text"
                            value={row.key}
                            onChange={(e) => updateList(setUrlEncodedRows, row.id, { key: e.target.value })}
                            placeholder="campo"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            value={row.value}
                            onChange={(e) => updateList(setUrlEncodedRows, row.id, { value: e.target.value })}
                            placeholder="valor"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => removeRow(setUrlEncodedRows, row.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setUrlEncodedRows((prev) => [
                            ...prev,
                            { id: makeId(), key: "", value: "", enabled: true },
                          ])
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-dashed border-slate-300 dark:border-night-line text-slate-600 dark:text-slate-300 hover:border-brand cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar campo
                      </button>
                    </div>
                  )}

                  {bodyType === "formdata" && (
                    <div className="space-y-2">
                      {formDataRows.map((row) => (
                        <div key={row.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                          <input
                            type="checkbox"
                            checked={row.enabled}
                            onChange={(e) =>
                              updateList(setFormDataRows, row.id, { enabled: e.target.checked })
                            }
                            className="accent-brand cursor-pointer"
                          />
                          <input
                            type="text"
                            value={row.key}
                            onChange={(e) => updateList(setFormDataRows, row.id, { key: e.target.value })}
                            placeholder="campo"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                          />
                          <select
                            value={row.isFile ? "file" : "text"}
                            onChange={(e) =>
                              updateList(setFormDataRows, row.id, { isFile: e.target.value === "file" })
                            }
                            className="px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-700 dark:text-slate-200"
                          >
                            <option value="text">Texto</option>
                            <option value="file">Arquivo (@)</option>
                          </select>
                          <input
                            type="text"
                            value={row.value}
                            onChange={(e) => updateList(setFormDataRows, row.id, { value: e.target.value })}
                            placeholder={row.isFile ? "./caminho/arquivo.pdf" : "valor"}
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => removeRow(setFormDataRows, row.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setFormDataRows((prev) => [
                            ...prev,
                            { id: makeId(), key: "", value: "", enabled: true, isFile: false },
                          ])
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-dashed border-slate-300 dark:border-night-line text-slate-600 dark:text-slate-300 hover:border-brand cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar campo
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* TAB: OPTIONS */}
              {activeTab === "options" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {[
                      {
                        label: "Seguir redirecionamentos (-L)",
                        checked: followRedirects,
                        onChange: setFollowRedirects,
                      },
                      {
                        label: "Ignorar SSL inválido (-k)",
                        checked: insecureSsl,
                        onChange: setInsecureSsl,
                      },
                      {
                        label: "Incluir headers na saída (-i)",
                        checked: includeHeaders,
                        onChange: setIncludeHeaders,
                      },
                      {
                        label: "Modo verboso (-v)",
                        checked: verbose,
                        onChange: setVerbose,
                      },
                      {
                        label: "Modo silencioso (-s)",
                        checked: silent,
                        onChange: setSilent,
                      },
                      {
                        label: "Aceitar compressão (--compressed)",
                        checked: compressed,
                        onChange: setCompressed,
                      },
                    ].map((opt) => (
                      <label
                        key={opt.label}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={opt.checked}
                          onChange={(e) => opt.onChange(e.target.checked)}
                          className="accent-brand cursor-pointer"
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                        Timeout (--max-time em segundos)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={maxTime}
                        onChange={(e) => setMaxTime(e.target.value)}
                        placeholder="Ex: 30"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                        Proxy (-x)
                      </label>
                      <input
                        type="text"
                        value={proxyUrl}
                        onChange={(e) => setProxyUrl(e.target.value)}
                        placeholder="http://127.0.0.1:8080"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Saída gerada */}
          <div className="rounded-xl border border-slate-200 dark:border-night-line overflow-hidden bg-slate-900 text-slate-100">
            <div className="px-4 py-2.5 bg-slate-800/90 border-b border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Code2 className="w-3.5 h-3.5 text-amber-400" />
                  Comando gerado
                </span>
                <div className="flex items-center rounded-md bg-slate-900/80 p-0.5 border border-slate-700">
                  {(
                    [
                      { id: "bash", label: "Bash / Linux" },
                      { id: "cmd", label: "CMD" },
                      { id: "powershell", label: "PowerShell" },
                    ] as const
                  ).map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => setShellTarget(sh.id)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer transition ${
                        shellTarget === sh.id
                          ? "bg-amber-500 text-slate-950"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={multiline}
                    onChange={(e) => setMultiline(e.target.checked)}
                    className="accent-amber-400 cursor-pointer"
                  />
                  Multilinha
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={longFlags}
                    onChange={(e) => setLongFlags(e.target.checked)}
                    className="accent-amber-400 cursor-pointer"
                  />
                  <Settings2 className="w-3 h-3" />
                  Flags longas
                </label>
                <button
                  type="button"
                  onClick={() => onCopy(curlCommand, "Comando cURL copiado!")}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer transition"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copiar cURL
                </button>
              </div>
            </div>

            <pre className="p-4 text-xs font-mono leading-relaxed overflow-x-auto whitespace-pre-wrap break-all select-all">
              {curlCommand}
            </pre>
          </div>
        </div>
      </article>
    </div>
  );
}
