import { useCallback, useEffect, useState } from "react";
import { localApi } from "../core/api";
import type { GithubPluginCandidate, PluginRecord } from "../core/types";
import { APP_VERSION, GITHUB_REPO_URL } from "../core/version";

interface GithubPluginsModalProps {
  open: boolean;
  installedPlugins: PluginRecord[];
  onClose: () => void;
  onNotify: (message: string, variant?: "info" | "success" | "error") => void;
}

const GITHUB_PLUGINS_API =
  "https://api.github.com/repos/QueirozRepos/prometheus/contents/src/plugins";

function parseManifestFromSource(id: string, source: string) {
  const str = (key: string) => {
    const match = source.match(new RegExp(`${key}\\s*:\\s*["'\`]([^"'\`]+)["'\`]`));
    return match ? match[1].trim() : null;
  };
  return {
    id: str("id") || id,
    name: str("name") || id,
    description: str("description") || "Plugin disponível no repositório oficial do Prometheus.",
    version: str("version") || "1.0.0",
    testedForVersion: str("testedForVersion"),
    category: str("category") || "Geral",
    icon: str("icon") || "puzzle",
    accent: str("accent") || "blue",
  };
}

function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function GithubPluginsModal({
  open,
  installedPlugins,
  onClose,
  onNotify,
}: GithubPluginsModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<GithubPluginCandidate[]>([]);
  const [installingId, setInstallingId] = useState<string | null>(null);

  const loadFromGithub = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(GITHUB_PLUGINS_API, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error(
            "Pasta src/plugins ainda não foi publicada no repositório GitHub."
          );
        }
        throw new Error(`GitHub API retornou HTTP ${res.status}`);
      }
      const entries = (await res.json()) as Array<{ name: string; type: string }>;
      const dirs = Array.isArray(entries) ? entries.filter((e) => e.type === "dir") : [];

      const fetched = await Promise.all(
        dirs.map(async (dir): Promise<GithubPluginCandidate> => {
          const rawUrl = `https://raw.githubusercontent.com/QueirozRepos/prometheus/main/src/plugins/${dir.name}/index.tsx`;
          let parsed = {
            id: dir.name,
            name: dir.name,
            description: "Plugin do repositório Prometheus.",
            version: "1.0.0",
            testedForVersion: null as string | null,
            category: "Geral",
            icon: "puzzle",
            accent: "blue",
          };
          try {
            const codeRes = await fetch(rawUrl);
            if (codeRes.ok) {
              const code = await codeRes.text();
              parsed = parseManifestFromSource(dir.name, code);
            }
          } catch {
            // fallback para metadados básicos
          }
          const localMatch = installedPlugins.find((p) => p.id === parsed.id);
          const isInstalled = Boolean(localMatch);
          const hasUpdate = Boolean(
            localMatch && compareSemver(parsed.version, localMatch.version) > 0
          );

          return {
            ...parsed,
            installedVersion: localMatch?.version ?? null,
            isInstalled,
            hasUpdate,
          };
        })
      );

      setCandidates(fetched);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível consultar plugins no GitHub."
      );
    } finally {
      setLoading(false);
    }
  }, [installedPlugins]);

  useEffect(() => {
    if (open) {
      loadFromGithub();
    }
  }, [open, loadFromGithub]);

  const handleInstall = async (candidate: GithubPluginCandidate) => {
    setInstallingId(candidate.id);
    try {
      const res = await localApi.installGithubPlugin(candidate.id);
      onNotify(res.message, "success");
      if (res.rebuilt) {
        setTimeout(() => window.location.reload(), 1200);
      } else {
        loadFromGithub();
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Erro ao instalar plugin do GitHub.",
        "error"
      );
    } finally {
      setInstallingId(null);
    }
  };

  return (
    <wa-dialog
      open={open}
      label="Plugins no Repositório GitHub"
      light-dismiss
      style={{ "--width": "42rem" }}
      onwa-hide={onClose}
    >
      <div slot="header-actions">
        <wa-button
          size="s"
          appearance="outlined"
          variant="neutral"
          loading={loading}
          onClick={loadFromGithub}
        >
          <wa-icon slot="start" name="arrows-rotate" />
          Atualizar
        </wa-button>
      </div>

      <div className="space-y-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Verifica novos plugins ou atualizações em <code className="font-mono">src/plugins</code>
        </p>

        {loading ? (
          <div className="py-10 text-center space-y-3 text-slate-500 dark:text-slate-400">
            <wa-spinner style={{ fontSize: "1.75rem" }} />
            <p className="text-xs font-medium">Consultando QueirozRepos/prometheus...</p>
          </div>
        ) : error ? (
          <wa-callout variant="warning" size="s">
            <wa-icon slot="icon" name="triangle-exclamation" />
            <div className="space-y-1.5 text-xs">
              <p className="font-semibold">{error}</p>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline font-semibold"
              >
                Abrir repositório no GitHub
                <wa-icon name="arrow-up-right-from-square" />
              </a>
            </div>
          </wa-callout>
        ) : candidates.length === 0 ? (
          <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">
            Nenhum plugin encontrado no repositório.
          </p>
        ) : (
          candidates.map((item) => {
            const installing = installingId === item.id;
            return (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-800 dark:text-slate-100">
                      {item.name}
                    </span>
                    <wa-tag size="s" variant="neutral" className="font-mono">
                      v{item.version}
                    </wa-tag>
                    <wa-tag size="s" variant="brand">
                      {item.category}
                    </wa-tag>
                    {item.testedForVersion && (
                      <wa-tag
                        size="s"
                        variant={item.testedForVersion === APP_VERSION ? "success" : "warning"}
                      >
                        <wa-icon slot="start" name="shield-halved" />
                        Prometheus v{item.testedForVersion}
                      </wa-tag>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {item.description}
                  </p>
                </div>

                <div className="shrink-0">
                  {item.isInstalled && !item.hasUpdate ? (
                    <wa-tag size="s" variant="success">
                      <wa-icon slot="start" name="circle-check" />
                      Instalado (v{item.installedVersion})
                    </wa-tag>
                  ) : (
                    <wa-button
                      size="s"
                      variant="brand"
                      loading={installing}
                      disabled={Boolean(installingId)}
                      onClick={() => handleInstall(item)}
                    >
                      <wa-icon slot="start" name="download" />
                      {item.hasUpdate ? "Atualizar" : "Instalar do GitHub"}
                    </wa-button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div slot="footer">
        <wa-button variant="neutral" appearance="outlined" onClick={onClose}>
          Fechar
        </wa-button>
      </div>
    </wa-dialog>
  );
}
