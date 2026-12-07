export type TaskStatus = "nao-comeocou" | "andamento" | "pause" | "finalizada";

export interface ChecklistSummary {
  total: number;
  completed: number;
  percent: number;
}

export interface ChecklistItemNode {
  id: string;
  taskId: string;
  templateId?: string | null;
  parentItemId?: string | null;
  title: string;
  isCompleted: boolean;
  orderIndex: number;
  completedAt?: string | null;
  createdAt?: string;
  subitems: ChecklistItemNode[];
}

export interface TaskNode {
  id: string;
  parentId: string | null;
  title: string;
  description: string;
  color: string;
  icon: string;
  isProject: boolean;
  time: string | null;
  status: TaskStatus | null;
  orderIndex: number;
  createdAt?: string;
  checklist: ChecklistItemNode[];
  checklistSummary: ChecklistSummary;
  subtasks: TaskNode[];
}

export interface ChecklistTemplateItem {
  id: string;
  templateId: string;
  parentItemId?: string | null;
  title: string;
  orderIndex: number;
  createdAt?: string;
  subitems: ChecklistTemplateItem[];
}

export interface ChecklistTemplate {
  id: string;
  title: string;
  description: string;
  createdAt?: string;
  items: ChecklistTemplateItem[];
}

export interface DraftChecklistStep {
  title: string;
  subitems: string[];
}

export interface TaskPayload {
  id?: string | null;
  parentId?: string | null;
  title: string;
  description?: string;
  color?: string;
  icon?: string;
  isProject?: boolean;
  time?: string | null;
  status?: TaskStatus | null;
  checklistTemplateId?: string | null;
  checklistItems?: DraftChecklistStep[];
}

export interface TemplatePayload {
  id?: string | null;
  title: string;
  description?: string;
  items: DraftChecklistStep[];
}

export interface ManagerStatistics {
  totalCount: number;
  projectCount: number;
  taskCount: number;
  completedCount: number;
  totalTimeHours: number;
  completionRate: number;
  statusCounts: {
    "Não Começou": number;
    "Em Andamento": number;
    Pausada: number;
    Finalizada: number;
  };
  checklistTotal: number;
  checklistCompleted: number;
  checklistRate: number;
}

export interface TaskChecklistMutationResult {
  item?: ChecklistItemNode;
  checklist: ChecklistItemNode[];
  summary: ChecklistSummary;
}

export const STATUS_META: Record<
  TaskStatus,
  { label: string; dot: string; badgeClass: string }
> = {
  "nao-comeocou": {
    label: "Não Começou",
    dot: "bg-slate-400",
    badgeClass:
      "bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700",
  },
  andamento: {
    label: "Em Andamento",
    dot: "bg-blue-500",
    badgeClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/80",
  },
  pause: {
    label: "Pausada",
    dot: "bg-amber-500",
    badgeClass:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80",
  },
  finalizada: {
    label: "Finalizada",
    dot: "bg-emerald-500",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80",
  },
};

export function isItemCompleted(item: TaskNode): boolean {
  if (item.status === "finalizada") return true;
  if (item.isProject && item.subtasks && item.subtasks.length > 0) {
    return item.subtasks.every((sub) => isItemCompleted(sub));
  }
  return false;
}

export function countCompletedItems(tasks: TaskNode[]): number {
  let count = 0;
  const walk = (list: TaskNode[]) => {
    for (const item of list) {
      if (isItemCompleted(item)) count++;
      if (item.subtasks?.length) walk(item.subtasks);
    }
  };
  walk(tasks);
  return count;
}

export function matchesTaskFilter(
  task: TaskNode,
  query: string,
  showCompleted: boolean
): boolean {
  if (!showCompleted && isItemCompleted(task)) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (task.title.toLowerCase().includes(q)) return true;
  if (task.description?.toLowerCase().includes(q)) return true;
  if (
    task.checklist?.some(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.subitems?.some((s) => s.title.toLowerCase().includes(q))
    )
  ) {
    return true;
  }
  if (task.subtasks?.length) {
    return task.subtasks.some((sub) => matchesTaskFilter(sub, q, showCompleted));
  }
  return false;
}
