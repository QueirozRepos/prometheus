import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { Plus } from "lucide-react";
import { uid } from "../templates";
import { NODE_COLOR_STYLES, type MindmapNodeData } from "../types";

export function MindmapNode({ id, data, selected, positionAbsoluteX, positionAbsoluteY }: NodeProps) {
  const mmData = data as MindmapNodeData;
  const color = NODE_COLOR_STYLES[mmData.color ?? "cyan"] ?? NODE_COLOR_STYLES.cyan;
  const { addNodes, addEdges } = useReactFlow();

  const isRoot = mmData.level === "root";

  const handleAddChild = (e: React.MouseEvent) => {
    e.stopPropagation();
    const childId = uid("mm");
    const nextLevel = isRoot ? "branch" : "leaf";
    const offsetY = Math.round((Math.random() - 0.5) * 110);

    addNodes({
      id: childId,
      type: "mindmapNode",
      position: {
        x: (positionAbsoluteX ?? 0) + 250,
        y: (positionAbsoluteY ?? 0) + offsetY,
      },
      data: {
        label: "Nova ideia",
        color: mmData.color ?? "cyan",
        level: nextLevel,
      } satisfies MindmapNodeData,
    });

    addEdges({
      id: uid("e"),
      source: id,
      target: childId,
      type: "default",
      data: { curve: "default", directed: false, label: "", cardinality: "" },
    });
  };

  return (
    <div
      className={`group relative min-w-[160px] max-w-[260px] rounded-2xl border px-3.5 py-2.5 shadow-sm transition-all ${
        isRoot
          ? `${color.headerBg} ${color.headerText} border-transparent`
          : `bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 ${color.border}`
      } ${selected ? `ring-2 ${color.ring} shadow-md` : ""}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bg-slate-400 dark:!bg-slate-500 !border-2 !border-white dark:!border-slate-900"
      />

      <div className="flex items-start gap-2">
        {!isRoot && <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${color.dot}`} />}
        <div className="min-w-0 flex-1">
          <div className={`text-xs font-bold leading-snug break-words ${isRoot ? "text-sm" : ""}`}>
            {mmData.label || "Tópico"}
          </div>
          {mmData.subtitle && (
            <div
              className={`text-[11px] mt-0.5 leading-snug break-words ${
                isRoot ? "opacity-85" : "text-slate-500 dark:text-slate-400"
              }`}
            >
              {mmData.subtitle}
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={handleAddChild}
        title="Adicionar ramificação filha"
        className="nodrag nopan opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute -right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 flex items-center justify-center shadow hover:scale-110 z-10 cursor-pointer"
      >
        <Plus className="w-3 h-3" />
      </button>

      <Handle
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !bg-slate-400 dark:!bg-slate-500 !border-2 !border-white dark:!border-slate-900"
      />
    </div>
  );
}
