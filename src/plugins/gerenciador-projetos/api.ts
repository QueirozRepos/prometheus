import { getAuthHeaders, notifyUnauthorized } from "../../core/auth";
import type {
  ChecklistTemplate,
  ManagerStatistics,
  TaskChecklistMutationResult,
  TaskNode,
  TaskPayload,
  TemplatePayload,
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
    throw new Error(data.message || data.error || `Erro HTTP ${res.status}`);
  }
  return data as T;
}

export function createManagerApi(apiBaseUrl: string) {
  return {
    baseUrl: apiBaseUrl,

    // Tarefas e Projetos
    async getTasks(): Promise<TaskNode[]> {
      const r = await req<{ data: TaskNode[] }>(apiBaseUrl, "/api/manager/tasks");
      return r.data || [];
    },

    async saveTask(payload: TaskPayload): Promise<TaskNode> {
      if (payload.id) {
        const r = await req<{ data: TaskNode }>(
          apiBaseUrl,
          `/api/manager/tasks/${encodeURIComponent(payload.id)}`,
          { method: "PUT", body: JSON.stringify(payload) }
        );
        return r.data;
      }
      const r = await req<{ data: TaskNode }>(apiBaseUrl, "/api/manager/tasks", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return r.data;
    },

    async deleteTask(id: string): Promise<void> {
      await req(apiBaseUrl, `/api/manager/tasks/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    },

    async duplicateTask(id: string): Promise<TaskNode> {
      const r = await req<{ data: TaskNode }>(
        apiBaseUrl,
        `/api/manager/tasks/${encodeURIComponent(id)}/duplicate`,
        { method: "POST" }
      );
      return r.data;
    },

    async reorderTasks(items: Array<{ id: string; orderIndex: number }>): Promise<void> {
      await req(apiBaseUrl, "/api/manager/tasks/reorder", {
        method: "PUT",
        body: JSON.stringify({ items }),
      });
    },

    async moveTask(id: string, direction: "up" | "down"): Promise<{ moved: boolean }> {
      const r = await req<{ data: { moved: boolean } }>(
        apiBaseUrl,
        `/api/manager/tasks/${encodeURIComponent(id)}/move`,
        { method: "POST", body: JSON.stringify({ direction }) }
      );
      return r.data;
    },

    // Templates de Checklist
    async getTemplates(): Promise<ChecklistTemplate[]> {
      const r = await req<{ data: ChecklistTemplate[] }>(
        apiBaseUrl,
        "/api/manager/checklist-templates"
      );
      return r.data || [];
    },

    async getTemplateById(id: string): Promise<ChecklistTemplate> {
      const r = await req<{ data: ChecklistTemplate }>(
        apiBaseUrl,
        `/api/manager/checklist-templates/${encodeURIComponent(id)}`
      );
      return r.data;
    },

    async saveTemplate(payload: TemplatePayload): Promise<ChecklistTemplate> {
      if (payload.id) {
        const r = await req<{ data: ChecklistTemplate }>(
          apiBaseUrl,
          `/api/manager/checklist-templates/${encodeURIComponent(payload.id)}`,
          { method: "PUT", body: JSON.stringify(payload) }
        );
        return r.data;
      }
      const r = await req<{ data: ChecklistTemplate }>(
        apiBaseUrl,
        "/api/manager/checklist-templates",
        { method: "POST", body: JSON.stringify(payload) }
      );
      return r.data;
    },

    async deleteTemplate(id: string): Promise<void> {
      await req(apiBaseUrl, `/api/manager/checklist-templates/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    },

    // Checklist da Tarefa
    async attachTemplateToTask(
      taskId: string,
      templateId: string,
      replaceExisting = false
    ): Promise<TaskChecklistMutationResult> {
      const r = await req<{ data: TaskChecklistMutationResult }>(
        apiBaseUrl,
        `/api/manager/tasks/${encodeURIComponent(taskId)}/checklist/attach-template`,
        {
          method: "POST",
          body: JSON.stringify({ templateId, replaceExisting }),
        }
      );
      return r.data;
    },

    async addChecklistItem(
      taskId: string,
      title: string,
      parentItemId: string | null = null,
      templateId: string | null = null
    ): Promise<TaskChecklistMutationResult> {
      const r = await req<{ data: TaskChecklistMutationResult }>(
        apiBaseUrl,
        `/api/manager/tasks/${encodeURIComponent(taskId)}/checklist/items`,
        {
          method: "POST",
          body: JSON.stringify({ title, parentItemId, templateId }),
        }
      );
      return r.data;
    },

    async toggleChecklistItem(
      itemId: string,
      isCompleted?: boolean
    ): Promise<TaskChecklistMutationResult> {
      const r = await req<{ data: TaskChecklistMutationResult }>(
        apiBaseUrl,
        `/api/manager/tasks/checklist/items/${encodeURIComponent(itemId)}/toggle`,
        {
          method: "PATCH",
          body: JSON.stringify({ isCompleted }),
        }
      );
      return r.data;
    },

    async updateChecklistItem(
      itemId: string,
      payload: { title?: string; isCompleted?: boolean }
    ): Promise<TaskChecklistMutationResult> {
      const r = await req<{ data: TaskChecklistMutationResult }>(
        apiBaseUrl,
        `/api/manager/tasks/checklist/items/${encodeURIComponent(itemId)}`,
        { method: "PUT", body: JSON.stringify(payload) }
      );
      return r.data;
    },

    async deleteChecklistItem(itemId: string): Promise<TaskChecklistMutationResult> {
      const r = await req<{ data: TaskChecklistMutationResult }>(
        apiBaseUrl,
        `/api/manager/tasks/checklist/items/${encodeURIComponent(itemId)}`,
        { method: "DELETE" }
      );
      return r.data;
    },

    async clearTaskChecklist(taskId: string): Promise<TaskChecklistMutationResult> {
      const r = await req<{ data: TaskChecklistMutationResult }>(
        apiBaseUrl,
        `/api/manager/tasks/${encodeURIComponent(taskId)}/checklist`,
        { method: "DELETE" }
      );
      return r.data;
    },

    // Estatísticas
    async getStatistics(): Promise<ManagerStatistics> {
      const r = await req<{ data: ManagerStatistics }>(
        apiBaseUrl,
        "/api/manager/statistics"
      );
      return r.data;
    },
  };
}

export type ManagerApi = ReturnType<typeof createManagerApi>;
