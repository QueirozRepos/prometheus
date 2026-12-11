import { Handle, Position, type NodeProps } from "@xyflow/react";
import { KeyRound, Link2, Table2 } from "lucide-react";
import { NODE_COLOR_STYLES, type TableNodeData } from "../types";

export function TableNode({ data, selected }: NodeProps) {
  const tableData = data as TableNodeData;
  const color = NODE_COLOR_STYLES[tableData.color ?? "blue"] ?? NODE_COLOR_STYLES.blue;
  const columns = tableData.columns ?? [];

  return (
    <div
      className={`min-w-[235px] max-w-[300px] rounded-xl bg-white dark:bg-slate-900 border shadow-sm transition-shadow ${
        selected
          ? `ring-2 ${color.ring} ${color.border} shadow-md`
          : "border-slate-200 dark:border-slate-700"
      }`}
    >
      <div
        className={`px-3 py-2 rounded-t-[11px] flex items-center justify-between gap-2 ${color.headerBg} ${color.headerText}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Table2 className="w-3.5 h-3.5 shrink-0 opacity-90" />
          <span className="font-mono text-xs font-bold truncate">
            {tableData.label || "nova_tabela"}
          </span>
        </div>
        <span className="text-[10px] font-mono opacity-80 shrink-0">
          {columns.length} col
        </span>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800 py-1">
        {columns.length === 0 ? (
          <div className="px-3 py-2 text-[11px] text-slate-400 italic">
            Sem colunas (edite no inspetor)
          </div>
        ) : (
          columns.map((col) => (
            <div
              key={col.id}
              className="relative px-3 py-1.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <Handle
                type="target"
                position={Position.Left}
                id={`${col.id}-target`}
                className="!w-2.5 !h-2.5 !bg-slate-400 dark:!bg-slate-500 !border-2 !border-white dark:!border-slate-900 hover:!bg-blue-500"
              />

              <div className="flex items-center gap-1.5 min-w-0">
                {col.isPrimary ? (
                  <span title="Primary Key" className="shrink-0 flex items-center">
                    <KeyRound className="w-3 h-3 text-amber-500" />
                  </span>
                ) : col.isForeign ? (
                  <span title="Foreign Key" className="shrink-0 flex items-center">
                    <Link2 className="w-3 h-3 text-cyan-500" />
                  </span>
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 shrink-0 ml-0.5 mr-1" />
                )}
                <span className="font-mono text-[11px] font-medium text-slate-800 dark:text-slate-100 truncate">
                  {col.name}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {col.isNullable && (
                  <span className="text-[9px] font-mono text-slate-400">NULL</span>
                )}
                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                  {col.type}
                </span>
              </div>

              <Handle
                type="source"
                position={Position.Right}
                id={`${col.id}-source`}
                className="!w-2.5 !h-2.5 !bg-slate-400 dark:!bg-slate-500 !border-2 !border-white dark:!border-slate-900 hover:!bg-blue-500"
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
