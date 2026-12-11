import { type NodeProps } from "@xyflow/react";
import { StickyNote } from "lucide-react";
import { NODE_COLOR_STYLES, type NoteNodeData } from "../types";

export function NoteNode({ data, selected }: NodeProps) {
  const noteData = data as NoteNodeData;
  const color = NODE_COLOR_STYLES[noteData.color ?? "amber"] ?? NODE_COLOR_STYLES.amber;

  return (
    <div
      className={`min-w-[180px] max-w-[260px] rounded-xl border p-3 shadow-sm transition-shadow ${
        color.softBg
      } ${selected ? `ring-2 ${color.ring} ${color.border} shadow-md` : color.border}`}
    >
      <div className="flex items-center gap-1.5 mb-1.5">
        <StickyNote className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
          {noteData.label || "Nota"}
        </span>
      </div>
      <p className="text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
        {noteData.content || "Adicione observações no inspetor lateral."}
      </p>
    </div>
  );
}
