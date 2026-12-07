import { useEffect, useMemo, useState } from "react";
import type { ChecklistTemplate, TaskNode } from "../types";

interface AttachTemplateModalProps {
  open: boolean;
  tasks: TaskNode[];
  templates: ChecklistTemplate[];
  preselectedTaskId: string | null;
  preselectedTemplateId: string | null;
  onClose: () => void;
  onAttach: (
    taskId: string,
    templateId: string,
    replaceExisting: boolean
  ) => Promise<void>;
}

interface FlatTaskOption {
  id: string;
  label: string;
}

function flattenTasks(list: TaskNode[], prefix = ""): FlatTaskOption[] {
  const result: FlatTaskOption[] = [];
  for (const item of list) {
    const tag = item.isProject ? "[Projeto] " : "";
    result.push({ id: item.id, label: `${prefix}${tag}${item.title}` });
    if (item.subtasks?.length) {
      result.push(...flattenTasks(item.subtasks, `${prefix}— `));
    }
  }
  return result;
}

export function AttachTemplateModal({
  open,
  tasks,
  templates,
  preselectedTaskId,
  preselectedTemplateId,
  onClose,
  onAttach,
}: AttachTemplateModalProps) {
  const [taskId, setTaskId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [saving, setSaving] = useState(false);

  const flatOptions = useMemo(() => flattenTasks(tasks), [tasks]);

  useEffect(() => {
    if (!open) return;
    setTaskId(preselectedTaskId || "");
    setTemplateId(preselectedTemplateId || "");
    setReplaceExisting(false);
  }, [open, preselectedTaskId, preselectedTemplateId]);

  const handleSubmit = async (e?: { preventDefault?: () => void }) => {
    e?.preventDefault?.();
    if (!taskId || !templateId || saving) return;
    setSaving(true);
    try {
      await onAttach(taskId, templateId, replaceExisting);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <wa-dialog
      open={open}
      label="Atrelar Modelo de Checklist"
      light-dismiss
      style={{ "--width": "30rem" }}
      onwa-hide={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <wa-select
          label="Projeto, Tarefa ou Subtarefa"
          required
          value={taskId}
          placeholder="Selecione um destino..."
          onChange={(e: Event) => setTaskId((e.target as HTMLSelectElement).value)}
        >
          {flatOptions.map((opt) => (
            <wa-option key={opt.id} value={opt.id}>
              {opt.label}
            </wa-option>
          ))}
        </wa-select>

        <wa-select
          label="Modelo de Checklist"
          required
          value={templateId}
          placeholder="Selecione um template..."
          onChange={(e: Event) => setTemplateId((e.target as HTMLSelectElement).value)}
        >
          {templates.map((tpl) => {
            let totalSteps = (tpl.items || []).length;
            for (const i of tpl.items || []) {
              totalSteps += (i.subitems || []).length;
            }
            return (
              <wa-option key={tpl.id} value={tpl.id}>
                {tpl.title} ({totalSteps} passos)
              </wa-option>
            );
          })}
        </wa-select>

        <wa-checkbox
          checked={replaceExisting}
          onChange={(e: Event) => setReplaceExisting((e.target as HTMLInputElement).checked)}
        >
          Substituir checklist atual (se desmarcado, apenas adiciona os passos)
        </wa-checkbox>
      </form>

      <div slot="footer" className="flex items-center justify-end gap-2">
        <wa-button appearance="plain" variant="neutral" onClick={onClose}>
          Cancelar
        </wa-button>
        <wa-button
          variant="brand"
          loading={saving}
          disabled={saving || !taskId || !templateId}
          onClick={() => handleSubmit()}
        >
          <wa-icon slot="start" name="clipboard-check" />
          Atrelar Passos
        </wa-button>
      </div>
    </wa-dialog>
  );
}
