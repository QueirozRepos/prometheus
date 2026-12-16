import { invoke } from "@tauri-apps/api/core";
import { getAuthHeaders, notifyUnauthorized } from "./auth";
import type {
  AuthUser,
  CreatePluginPayload,
  KvItem,
  PluginManifest,
  PluginRecord,
  ServerHealth,
  TableRowsData,
  TableSummary,
  UpdatePluginPayload,
} from "./types";

const DEFAULT_API_URL = "http://127.0.0.1:47821";

interface TauriServerInfo {
  url: string;
  host: string;
  port: number;
  dbPath: string;
  engine: string;
}

let resolvedBaseUrl: string | null = null;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function resolveApiBaseUrl(): Promise<string> {
  if (resolvedBaseUrl) return resolvedBaseUrl;

  if (isTauriRuntime()) {
    try {
      const info = await invoke<TauriServerInfo>("get_server_info");
      if (info?.url) {
        resolvedBaseUrl = info.url;
        return resolvedBaseUrl;
      }
    } catch (err) {
      console.warn("[API] Falha ao consultar get_server_info do Tauri, usando fallback:", err);
    }
  }

  if (
    typeof window !== "undefined" &&
    window.location.protocol.startsWith("http") &&
    window.location.port !== "1420" &&
    window.location.port !== "5173"
  ) {
    resolvedBaseUrl = window.location.origin;
    return resolvedBaseUrl;
  }

  const fallbackUrl: string = import.meta.env.VITE_API_URL || DEFAULT_API_URL;
  resolvedBaseUrl = fallbackUrl;
  return fallbackUrl;
}

async function request<T>(path: string, init?: RequestInit, skipAuthRedirect = false): Promise<T> {
  const baseUrl = await resolveApiBaseUrl();
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new Error(
      `Servidor local inacessível em ${baseUrl}. Mantenha o Prometheus ativo em segundo plano.`
    );
  }

  const data = await res.json().catch(() => null);
  if (res.status === 401 && !skipAuthRedirect) {
    notifyUnauthorized();
  }
  if (!res.ok || !data || typeof data !== "object" || data.ok === false) {
    throw new Error(data?.error || `Erro HTTP ${res.status}`);
  }
  return data as T;
}

export interface TursoSyncConfig {
  enabled: boolean;
  url: string;
  hasToken: boolean;
  tokenPreview: string;
  pendingCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
  online: boolean;
}

export interface TursoSyncResult {
  pushed: number;
  pulled: number;
  seeded: number;
  pendingCount: number;
  lastSyncAt: string;
  online: boolean;
}

export interface DbBackupInfo {
  name: string;
  path: string;
  sizeBytes: number;
  createdAt: string;
  reason: string;
}

export const localApi = {
  resolveBaseUrl: resolveApiBaseUrl,

  async getHealth(): Promise<ServerHealth> {
    return request<ServerHealth>("/api/health", undefined, true);
  },

  async login(identifier: string, password: string): Promise<{ token: string; user: AuthUser }> {
    const res = await request<{ token?: string; user?: AuthUser }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
      },
      true
    );
    if (!res.token || !res.user?.username) {
      throw new Error("Resposta inválida do servidor ao autenticar.");
    }
    return { token: res.token, user: res.user };
  },

  async register(username: string, email: string, password: string): Promise<{ token: string; user: AuthUser }> {
    const res = await request<{ token?: string; user?: AuthUser }>(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify({ username, email, password }),
      },
      true
    );
    if (!res.token || !res.user?.username) {
      throw new Error("Resposta inválida do servidor ao criar conta.");
    }
    return { token: res.token, user: res.user };
  },

  async getMe(): Promise<AuthUser> {
    const res = await request<{ user?: AuthUser }>("/api/auth/me");
    if (!res.user?.username) {
      throw new Error("Sessão inválida ou resposta incompleta do servidor.");
    }
    return res.user;
  },

  async logout(): Promise<void> {
    await request("/api/auth/logout", { method: "POST" }, true).catch(() => {});
  },

  async installGithubPlugin(pluginId: string): Promise<{ ok: boolean; pluginId: string; filesCount: number; rebuilt: boolean; message: string }> {
    return request("/api/plugins/install-github", {
      method: "POST",
      body: JSON.stringify({ pluginId }),
    });
  },

  async listPlugins(): Promise<PluginRecord[]> {
    const res = await request<{ plugins: PluginRecord[] }>("/api/plugins");
    return res.plugins;
  },

  async syncBuiltinPlugins(manifests: PluginManifest[]): Promise<PluginRecord[]> {
    const res = await request<{ plugins: PluginRecord[] }>("/api/plugins/sync", {
      method: "POST",
      body: JSON.stringify({ plugins: manifests }),
    });
    return res.plugins;
  },

  async createPlugin(payload: CreatePluginPayload): Promise<PluginRecord> {
    const res = await request<{ plugin: PluginRecord }>("/api/plugins", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return res.plugin;
  },

  async updatePlugin(id: string, patch: UpdatePluginPayload): Promise<PluginRecord> {
    const res = await request<{ plugin: PluginRecord }>(
      `/api/plugins/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    );
    return res.plugin;
  },

  async recordPluginOpen(id: string): Promise<PluginRecord> {
    const res = await request<{ plugin: PluginRecord }>(
      `/api/plugins/${encodeURIComponent(id)}/open`,
      { method: "POST" }
    );
    return res.plugin;
  },

  async deletePlugin(id: string): Promise<void> {
    await request(`/api/plugins/${encodeURIComponent(id)}`, { method: "DELETE" });
  },

  async listPluginKv(pluginId: string): Promise<KvItem[]> {
    const res = await request<{ items: KvItem[] }>(
      `/api/plugins/${encodeURIComponent(pluginId)}/kv`
    );
    return res.items;
  },

  async putPluginKv(pluginId: string, key: string, value: unknown): Promise<KvItem> {
    const res = await request<{ item: KvItem }>(
      `/api/plugins/${encodeURIComponent(pluginId)}/kv/${encodeURIComponent(key)}`,
      {
        method: "PUT",
        body: JSON.stringify({ value }),
      }
    );
    return res.item;
  },

  async deletePluginKv(pluginId: string, key: string): Promise<boolean> {
    const res = await request<{ deleted: boolean }>(
      `/api/plugins/${encodeURIComponent(pluginId)}/kv/${encodeURIComponent(key)}`,
      { method: "DELETE" }
    );
    return res.deleted;
  },

  async getSettings(): Promise<Record<string, unknown>> {
    const res = await request<{ settings: Record<string, unknown> }>("/api/settings");
    return res.settings;
  },

  async putSetting(key: string, value: unknown): Promise<void> {
    await request(`/api/settings/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    });
  },

  async listTables(): Promise<TableSummary[]> {
    const res = await request<{ tables: TableSummary[] }>("/api/db/tables");
    return res.tables;
  },

  async queryTable(name: string, limit = 50): Promise<TableRowsData> {
    const res = await request<{ data: TableRowsData }>(
      `/api/db/tables/${encodeURIComponent(name)}?limit=${limit}`
    );
    return res.data;
  },

  async getTursoConfig(): Promise<TursoSyncConfig> {
    const res = await request<{ config: TursoSyncConfig }>("/api/db/sync/config");
    return res.config;
  },

  async testTursoConnection(url: string, authToken?: string): Promise<number> {
    const res = await request<{ latencyMs: number }>("/api/db/sync/test", {
      method: "POST",
      body: JSON.stringify({ url, authToken }),
    });
    return res.latencyMs;
  },

  async saveTursoConfig(payload: {
    enabled: boolean;
    url: string;
    authToken?: string;
  }): Promise<{ config: TursoSyncConfig; syncResult?: TursoSyncResult | null }> {
    const res = await request<{ config: TursoSyncConfig; syncResult?: TursoSyncResult | null }>(
      "/api/db/sync/config",
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
    return { config: res.config, syncResult: res.syncResult };
  },

  async syncTursoNow(): Promise<{ config?: TursoSyncConfig; syncResult: TursoSyncResult }> {
    const res = await request<{ config?: TursoSyncConfig; syncResult: TursoSyncResult }>(
      "/api/db/sync/now",
      { method: "POST" }
    );
    return { config: res.config, syncResult: res.syncResult };
  },

  async preloginImportDb(fileBase64: string): Promise<{ backup: DbBackupInfo | null; message: string }> {
    const res = await request<{ backup: DbBackupInfo | null; message: string }>(
      "/api/db/prelogin/import",
      {
        method: "POST",
        body: JSON.stringify({ fileBase64 }),
      },
      true
    );
    return { backup: res.backup ?? null, message: res.message };
  },

  async preloginTestTurso(url: string, authToken?: string): Promise<number> {
    const res = await request<{ latencyMs: number }>(
      "/api/db/prelogin/turso/test",
      {
        method: "POST",
        body: JSON.stringify({ url, authToken }),
      },
      true
    );
    return res.latencyMs;
  },

  async preloginConnectTurso(
    url: string,
    authToken?: string
  ): Promise<{ backup: DbBackupInfo | null; syncResult: TursoSyncResult }> {
    const res = await request<{ backup: DbBackupInfo | null; syncResult: TursoSyncResult }>(
      "/api/db/prelogin/turso/connect",
      {
        method: "POST",
        body: JSON.stringify({ url, authToken }),
      },
      true
    );
    return { backup: res.backup ?? null, syncResult: res.syncResult };
  },

  async listBackups(): Promise<DbBackupInfo[]> {
    const res = await request<{ backups: DbBackupInfo[] }>("/api/db/backups");
    return res.backups ?? [];
  },

  async restoreBackup(name: string): Promise<{ backup: DbBackupInfo | null; message: string }> {
    const res = await request<{ backup: DbBackupInfo | null; message: string }>(
      "/api/db/backups/restore",
      {
        method: "POST",
        body: JSON.stringify({ name }),
      }
    );
    return { backup: res.backup ?? null, message: res.message };
  },
};
