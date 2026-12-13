export const APP_VERSION: string =
  typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "1.0.0";

export const GITHUB_REPO: string =
  typeof __GITHUB_REPO__ !== "undefined" ? __GITHUB_REPO__ : "QueirozRepos/prometheus";

export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;

export interface UpdateCheckResult {
  status: "up-to-date" | "update-available" | "error";
  currentVersion: string;
  latestVersion: string | null;
  source: "release" | "tag" | "package" | null;
  releaseName?: string | null;
  releaseNotes?: string | null;
  publishedAt?: string | null;
  releaseUrl: string;
  downloadUrl?: string | null;
  checkedAt: string;
  errorMessage?: string;
}

export function cleanVersion(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/^v/i, "")
    .split("-")[0];
}

/**
 * Compara duas versões SemVer (ex.: "1.0.1" vs "1.0.0").
 * Retorna > 0 se `a > b`, < 0 se `a < b`, 0 se iguais.
 */
export function compareSemver(a: string, b: string): number {
  const pa = cleanVersion(a)
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const pb = cleanVersion(b)
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function buildResult(
  latestVersion: string,
  source: "release" | "tag" | "package",
  extra: Partial<UpdateCheckResult> = {}
): UpdateCheckResult {
  const cleanLatest = cleanVersion(latestVersion);
  const hasUpdate = compareSemver(cleanLatest, APP_VERSION) > 0;
  return {
    status: hasUpdate ? "update-available" : "up-to-date",
    currentVersion: APP_VERSION,
    latestVersion: cleanLatest,
    source,
    releaseUrl: extra.releaseUrl || GITHUB_RELEASES_URL,
    downloadUrl: extra.downloadUrl || null,
    releaseName: extra.releaseName || null,
    releaseNotes: extra.releaseNotes || null,
    publishedAt: extra.publishedAt || null,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Consulta o repositório público no GitHub para verificar se existe uma versão mais recente:
 * 1) Releases oficiais (/releases/latest)
 * 2) Tags SemVer (/tags)
 * 3) package.json da branch main
 */
export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const checkedAt = new Date().toISOString();
  const headers: HeadersInit = {
    Accept: "application/vnd.github+json",
  };

  try {
    // 1. Tenta GitHub Releases
    const relRes = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers,
    });
    if (relRes.ok) {
      const rel = await relRes.json();
      const tag = String(rel.tag_name || rel.name || "");
      if (tag) {
        const assets: Array<{ name?: string; browser_download_url?: string }> = Array.isArray(
          rel.assets
        )
          ? rel.assets
          : [];
        const ua =
          typeof navigator !== "undefined"
            ? `${navigator.userAgent} ${navigator.platform}`
            : "";
        const isAndroid = /android/i.test(ua);
        const isLinux = !isAndroid && /linux/i.test(ua);
        const installerAsset = isAndroid
          ? assets.find((a) => /\.apk$/i.test(a.name || ""))
          : isLinux
            ? assets.find((a) => /\.deb$/i.test(a.name || "")) ||
              assets.find((a) => /\.appimage$/i.test(a.name || ""))
            : assets.find((a) => /\.(exe|msi)$/i.test(a.name || ""));
        return buildResult(tag, "release", {
          releaseName: rel.name || tag,
          releaseNotes: rel.body || null,
          publishedAt: rel.published_at || null,
          releaseUrl: rel.html_url || GITHUB_RELEASES_URL,
          downloadUrl: installerAsset?.browser_download_url || null,
        });
      }
    }

    // 2. Fallback: Tags do repositório
    const tagsRes = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/tags?per_page=15`, {
      headers,
    });
    if (tagsRes.ok) {
      const tags = (await tagsRes.json()) as Array<{ name?: string }>;
      const semverTags = tags
        .map((t) => String(t.name || ""))
        .filter((name) => /^v?\d+\.\d+\.\d+/.test(name))
        .sort((a, b) => compareSemver(b, a));
      if (semverTags.length > 0) {
        const topTag = semverTags[0];
        return buildResult(topTag, "tag", {
          releaseName: topTag,
          releaseUrl: `${GITHUB_REPO_URL}/releases/tag/${encodeURIComponent(topTag)}`,
        });
      }
    }

    // 3. Fallback: package.json na branch main
    const pkgRes = await fetch(
      `https://raw.githubusercontent.com/${GITHUB_REPO}/main/package.json`,
      { cache: "no-store" }
    );
    if (pkgRes.ok) {
      const pkg = (await pkgRes.json()) as { version?: string };
      if (pkg.version) {
        return buildResult(pkg.version, "package", {
          releaseName: `v${cleanVersion(pkg.version)}`,
          releaseUrl: GITHUB_REPO_URL,
        });
      }
    }

    return {
      status: "error",
      currentVersion: APP_VERSION,
      latestVersion: null,
      source: null,
      releaseUrl: GITHUB_RELEASES_URL,
      checkedAt,
      errorMessage:
        "Não foi possível consultar o repositório no GitHub (verifique se ele está público e se há conexão com a internet).",
    };
  } catch {
    return {
      status: "error",
      currentVersion: APP_VERSION,
      latestVersion: null,
      source: null,
      releaseUrl: GITHUB_RELEASES_URL,
      checkedAt,
      errorMessage: "Sem conexão com o GitHub no momento.",
    };
  }
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  );
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isTauriRuntime()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("open_external_url", { url });
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function installUpdate(
  updateInfo: UpdateCheckResult
): Promise<{ mode: "installer-started" | "opened-release" }> {
  if (isTauriRuntime() && updateInfo.downloadUrl) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("install_update", {
      downloadUrl: updateInfo.downloadUrl,
      version: updateInfo.latestVersion || "latest",
    });
    return { mode: "installer-started" };
  }

  await openExternalUrl(updateInfo.downloadUrl || updateInfo.releaseUrl);
  return { mode: "opened-release" };
}
