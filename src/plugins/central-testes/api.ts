import { getAuthHeaders, notifyUnauthorized } from "../../core/auth";
import type {
  ApiCredential,
  SchemaNode,
  TestEnvironment,
  TestModule,
  TestProject,
  TestRunSummary,
  TestStatisticsData,
} from "./types";

async function req<T>(baseUrl: string, path: string, init?: RequestInit): Promise<T> {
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
      `Não foi possível conectar ao servidor local (${baseUrl}). Verifique se o Prometheus está ativo.`
    );
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    notifyUnauthorized();
  }
  if (!res.ok || data.success === false || data.ok === false) {
    const err = new Error(data.message || data.error || `Erro HTTP ${res.status}`) as Error & {
      status?: number;
      authError?: boolean;
    };
    err.status = res.status;
    err.authError = Boolean(data.authError);
    throw err;
  }
  return data as T;
}

export function createTestsApi(apiBaseUrl: string) {
  return {
    baseUrl: apiBaseUrl,

    // Projetos
    async listProjects(): Promise<TestProject[]> {
      const r = await req<{ data: TestProject[] }>(apiBaseUrl, "/api/tests/projects");
      return r.data || [];
    },
    async createProject(payload: Partial<TestProject>): Promise<TestProject> {
      const r = await req<{ data: TestProject }>(apiBaseUrl, "/api/tests/projects", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return r.data;
    },
    async updateProject(id: string, payload: Partial<TestProject>): Promise<TestProject> {
      const r = await req<{ data: TestProject }>(
        apiBaseUrl,
        `/api/tests/projects/${encodeURIComponent(id)}`,
        { method: "PUT", body: JSON.stringify(payload) }
      );
      return r.data;
    },
    async deleteProject(id: string): Promise<void> {
      await req(apiBaseUrl, `/api/tests/projects/${encodeURIComponent(id)}`, { method: "DELETE" });
    },

    // Módulos
    async listModules(projectId: string): Promise<TestModule[]> {
      const r = await req<{ data: TestModule[] }>(
        apiBaseUrl,
        `/api/tests/modules?project=${encodeURIComponent(projectId)}`
      );
      return r.data || [];
    },
    async createModule(payload: Record<string, unknown>): Promise<TestModule> {
      const r = await req<{ data: TestModule }>(apiBaseUrl, "/api/tests/modules", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return r.data;
    },
    async updateModule(id: string, payload: Record<string, unknown>): Promise<TestModule> {
      const r = await req<{ data: TestModule }>(
        apiBaseUrl,
        `/api/tests/modules/${encodeURIComponent(id)}`,
        { method: "PUT", body: JSON.stringify(payload) }
      );
      return r.data;
    },
    async toggleModuleLock(id: string, isLocked: boolean): Promise<TestModule> {
      const r = await req<{ data: TestModule }>(
        apiBaseUrl,
        `/api/tests/modules/${encodeURIComponent(id)}/lock`,
        { method: "PATCH", body: JSON.stringify({ is_locked: isLocked }) }
      );
      return r.data;
    },
    async duplicateModule(id: string): Promise<TestModule> {
      const r = await req<{ data: TestModule }>(
        apiBaseUrl,
        `/api/tests/modules/${encodeURIComponent(id)}/duplicate`,
        { method: "POST" }
      );
      return r.data;
    },
    async deleteModule(id: string): Promise<void> {
      await req(apiBaseUrl, `/api/tests/modules/${encodeURIComponent(id)}`, { method: "DELETE" });
    },

    // Credenciais
    async listCredentials(projectId: string): Promise<ApiCredential[]> {
      const r = await req<{ data: ApiCredential[] }>(
        apiBaseUrl,
        `/api/tests/credentials?project=${encodeURIComponent(projectId)}`
      );
      return r.data || [];
    },
    async saveCredential(payload: {
      var_name: string;
      key_value: string;
      description?: string;
    }): Promise<ApiCredential> {
      const r = await req<{ data: ApiCredential }>(apiBaseUrl, "/api/tests/credentials", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return r.data;
    },
    async deleteCredential(id: number): Promise<void> {
      await req(apiBaseUrl, `/api/tests/credentials/${id}`, { method: "DELETE" });
    },

    // Ambientes / Hosts
    async listEnvironments(projectId: string): Promise<TestEnvironment[]> {
      const r = await req<{ data: TestEnvironment[] }>(
        apiBaseUrl,
        `/api/tests/environments?project=${encodeURIComponent(projectId)}`
      );
      return r.data || [];
    },
    async saveEnvironment(payload: Partial<TestEnvironment>): Promise<TestEnvironment> {
      const hasId = Boolean(payload.id);
      const r = await req<{ data: TestEnvironment }>(
        apiBaseUrl,
        hasId ? `/api/tests/environments/${payload.id}` : "/api/tests/environments",
        { method: hasId ? "PUT" : "POST", body: JSON.stringify(payload) }
      );
      return r.data;
    },
    async deleteEnvironment(id: number): Promise<void> {
      await req(apiBaseUrl, `/api/tests/environments/${id}`, { method: "DELETE" });
    },

    // Inferência Live de Schema
    async inferSchema(payload: {
      targetUrl: string;
      authType: string;
      keyVar: string;
      headerName: string;
      moduleId?: string | null;
      timeoutMs?: number;
    }): Promise<{ status: number; inferredSchema: SchemaNode; rawSample: unknown }> {
      return req(apiBaseUrl, "/api/tests/infer-schema", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    // Histórico & Estatísticas
    async listRuns(projectId: string, serverType = "ALL", limit = 50): Promise<TestRunSummary[]> {
      const serverParam =
        serverType && serverType !== "ALL" ? `&serverType=${encodeURIComponent(serverType)}` : "";
      const r = await req<{ data: TestRunSummary[] }>(
        apiBaseUrl,
        `/api/tests/runs?limit=${limit}&projectId=${encodeURIComponent(projectId)}${serverParam}`
      );
      return r.data || [];
    },
    async getRunById(id: number): Promise<TestRunSummary> {
      const r = await req<{ data: TestRunSummary }>(apiBaseUrl, `/api/tests/runs/${id}`);
      return r.data;
    },
    async saveRun(payload: Record<string, unknown>): Promise<void> {
      await req(apiBaseUrl, "/api/tests/runs", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    async clearRuns(projectId: string, serverType = "ALL"): Promise<void> {
      const serverParam =
        serverType && serverType !== "ALL" ? `&serverType=${encodeURIComponent(serverType)}` : "";
      await req(
        apiBaseUrl,
        `/api/tests/runs?projectId=${encodeURIComponent(projectId)}${serverParam}`,
        { method: "DELETE" }
      );
    },
    async getStatistics(projectId: string, serverType = "ALL"): Promise<TestStatisticsData> {
      const serverParam =
        serverType && serverType !== "ALL" ? `&serverType=${encodeURIComponent(serverType)}` : "";
      const r = await req<{ data: TestStatisticsData }>(
        apiBaseUrl,
        `/api/tests/statistics?service=ALL&projectId=${encodeURIComponent(projectId)}${serverParam}`
      );
      return r.data;
    },
  };
}
