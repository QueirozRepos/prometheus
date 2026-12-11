import { useCallback, useRef, useState } from "react";
import type { PluginContext, PluginModule } from "../../core/types";
import { CombinationsPanel } from "./components/CombinationsPanel";
import { CurlPanel } from "./components/CurlPanel";
import { EncodePanel, JsonPanel } from "./components/EncodeJsonPanels";
import { HashPanel } from "./components/HashPanel";
import { IdsPanel } from "./components/IdsPanel";
import { JwtPanel } from "./components/JwtPanel";
import { TokensPanel } from "./components/TokensPanel";
import { TextCounterPanel, TimestampAndDocsPanel } from "./components/UtilsTextPanels";

type ToolId = "tokens" | "ids" | "hash" | "jwt" | "encode" | "json" | "curl" | "utils" | "text" | "combinations";

interface ToolNavItem {
  id: ToolId;
  title: string;
  subtitle: string;
  iconName: string;
}

const TOOLS: ToolNavItem[] = [
  {
    id: "tokens",
    title: "Tokens & Segredos",
    subtitle: "Hex 256-bit, API Keys, .env",
    iconName: "key",
  },
  {
    id: "ids",
    title: "UUID / ULID / NanoID",
    subtitle: "v4, v7, ULID & Inspetor",
    iconName: "fingerprint",
  },
  {
    id: "hash",
    title: "Hash & HMAC",
    subtitle: "SHA-256/512, MD5, Webhooks",
    iconName: "shield-halved",
  },
  {
    id: "jwt",
    title: "JWT Studio",
    subtitle: "Decodificar, validar e assinar",
    iconName: "certificate",
  },
  {
    id: "encode",
    title: "Codificadores & URL",
    subtitle: "Base64, Basic Auth, Hex, Query",
    iconName: "code",
  },
  {
    id: "json",
    title: "JSON Formatador",
    subtitle: "Validar, formatar e ordenar",
    iconName: "file-code",
  },
  {
    id: "curl",
    title: "Gerador de cURL",
    subtitle: "HTTP, headers, auth & shell",
    iconName: "terminal",
  },
  {
    id: "utils",
    title: "Timestamp & CPF/CNPJ",
    subtitle: "Unix/ISO & Docs BR válidos",
    iconName: "clock",
  },
  {
    id: "text",
    title: "Texto & Contador",
    subtitle: "MAIÚSCULAS, minúsculas & chars",
    iconName: "font",
  },
  {
    id: "combinations",
    title: "Combinações",
    subtitle: "Espaço de busca & entropia",
    iconName: "calculator",
  },
];

function UtilitariosDevPlugin({ ctx }: { ctx: PluginContext }) {
  const [activeTool, setActiveTool] = useState<ToolId>("tokens");
  const notifyRef = useRef(ctx.notify);
  notifyRef.current = ctx.notify;

  const notify = useCallback(
    (msg: string, variant: "info" | "success" | "error" = "info") => {
      notifyRef.current(msg, variant);
    },
    []
  );

  const copyText = useCallback(async (text: string, label = "Copiado para a área de transferência!") => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      notifyRef.current(label, "success");
    } catch {
      try {
        const tmp = document.createElement("textarea");
        tmp.value = text;
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand("copy");
        document.body.removeChild(tmp);
        notifyRef.current(label, "success");
      } catch {
        notifyRef.current("Não foi possível copiar automaticamente.", "error");
      }
    }
  }, []);

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* Sidebar de Serviços */}
      <aside className="prometheus-surface w-full lg:w-64 shrink-0 rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Serviços
          </span>
          <wa-tag size="s" variant="brand">
            {TOOLS.length}
          </wa-tag>
        </div>

        <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 divide-y divide-slate-100 dark:divide-night-line">
          {TOOLS.map(({ id, title, subtitle, iconName }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTool(id)}
                className={`w-full text-left px-4 py-3 flex items-center gap-3 transition border-l-4 cursor-pointer ${
                  active
                    ? "border-l-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-text)] font-bold"
                    : "border-l-transparent hover:bg-slate-50 dark:hover:bg-night-card2 text-slate-700 dark:text-slate-300"
                }`}
              >
                <wa-icon
                  name={iconName}
                  className={active ? "text-[var(--brand-text)] shrink-0" : "text-slate-400 shrink-0"}
                />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm leading-tight truncate">{title}</div>
                  <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400 truncate">
                    {subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Área do painel ativo */}
      <section className="flex-1 min-w-0 w-full">
        {activeTool === "tokens" && <TokensPanel onCopy={copyText} onNotify={notify} />}
        {activeTool === "ids" && <IdsPanel onCopy={copyText} />}
        {activeTool === "hash" && <HashPanel onCopy={copyText} onNotify={notify} />}
        {activeTool === "jwt" && <JwtPanel onCopy={copyText} onNotify={notify} />}
        {activeTool === "encode" && <EncodePanel onCopy={copyText} onNotify={notify} />}
        {activeTool === "json" && <JsonPanel onCopy={copyText} onNotify={notify} />}
        {activeTool === "curl" && <CurlPanel onCopy={copyText} onNotify={notify} />}
        {activeTool === "utils" && (
          <TimestampAndDocsPanel onCopy={copyText} onNotify={notify} />
        )}
        {activeTool === "text" && <TextCounterPanel onCopy={copyText} onNotify={notify} />}
        {activeTool === "combinations" && <CombinationsPanel onCopy={copyText} />}
      </section>
    </div>
  );
}

const plugin: PluginModule = {
  manifest: {
    id: "utilitarios-dev",
    name: "Utilitários Dev",
    description:
      "10 ferramentas criptográficas e dev offline: Tokens CSPRNG, UUID v4/v7/ULID/NanoID, Hash & HMAC, JWT Studio, Codificadores, JSON, Gerador de cURL, Timestamp, CPF/CNPJ, Texto e Contador de Combinações.",
    version: "1.0.0",
    testedForVersion: "1.0.0",
    category: "Desenvolvimento",
    icon: "terminal",
    accent: "amber",
    sortOrder: 30,
    pinned: true,
  },
  Component: UtilitariosDevPlugin,
};

export default plugin;
