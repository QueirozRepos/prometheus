import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Cloud,
  Cpu,
  Database,
  Globe,
  Layers,
  Monitor,
  Server,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { NODE_COLOR_STYLES, type ArchComponentKind, type ArchNodeData } from "../types";

const ARCH_ICONS: Record<ArchComponentKind, { label: string; Icon: LucideIcon }> = {
  actor: { label: "Usuário / Ator", Icon: UserRound },
  layer: { label: "Camada / Bloco", Icon: Layers },
  database: { label: "Banco de Dados", Icon: Database },
  client: { label: "Cliente / App", Icon: Monitor },
  gateway: { label: "API / Gateway", Icon: Server },
  service: { label: "Microsserviço", Icon: Cpu },
  queue: { label: "Fila / Worker", Icon: Layers },
  cloud: { label: "Cloud / Storage", Icon: Cloud },
  external: { label: "Serviço Externo", Icon: Globe },
};

const ARCH_ACCENT_STROKE: Record<string, string> = {
  blue: "text-blue-500 dark:text-blue-400 border-blue-500 dark:border-blue-400",
  emerald: "text-emerald-500 dark:text-emerald-400 border-emerald-500 dark:border-emerald-400",
  purple: "text-purple-500 dark:text-purple-400 border-purple-500 dark:border-purple-400",
  amber: "text-amber-500 dark:text-amber-400 border-amber-500 dark:border-amber-400",
  rose: "text-rose-500 dark:text-rose-400 border-rose-500 dark:border-rose-400",
  cyan: "text-cyan-500 dark:text-cyan-400 border-cyan-500 dark:border-cyan-400",
  slate: "text-slate-700 dark:text-slate-200 border-slate-500 dark:border-slate-400",
};

function FourSideHandles() {
  const cls =
    "!w-2.5 !h-2.5 !bg-slate-400 dark:!bg-slate-500 !border-2 !border-white dark:!border-slate-900 hover:!bg-cyan-500";
  return (
    <>
      <Handle type="source" position={Position.Left} id="left" className={cls} />
      <Handle type="source" position={Position.Top} id="top" className={cls} />
      <Handle type="source" position={Position.Right} id="right" className={cls} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={cls} />
    </>
  );
}

export function ArchNode({ data, selected }: NodeProps) {
  const archData = data as ArchNodeData;
  const kind = archData.kind ?? "service";
  const colorKey = archData.color ?? "blue";
  const color = NODE_COLOR_STYLES[colorKey] ?? NODE_COLOR_STYLES.blue;
  const strokeCls = ARCH_ACCENT_STROKE[colorKey] ?? ARCH_ACCENT_STROKE.blue;

  // Estilo 1: Usuário / Ator (silhueta limpa com rótulo abaixo)
  if (kind === "actor") {
    return (
      <div
        className={`relative px-4 py-2.5 rounded-xl flex flex-col items-center text-center transition-all ${
          selected
            ? `bg-white/90 dark:bg-slate-900/90 ring-2 ${color.ring} shadow-md`
            : "bg-transparent hover:bg-slate-100/60 dark:hover:bg-slate-800/40"
        }`}
      >
        <FourSideHandles />
        <UserRound className={`w-12 h-12 stroke-[1.6] ${strokeCls.split(" ")[0]}`} />
        <div className="mt-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 max-w-[140px] truncate">
          {archData.label || "Usuário"}
        </div>
        {archData.tech && (
          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
            {archData.tech}
          </div>
        )}
      </div>
    );
  }

  // Estilo 2: Banco de Dados (cilindro em destaque com rótulo abaixo)
  if (kind === "database") {
    return (
      <div
        className={`relative px-4 py-2.5 rounded-xl flex flex-col items-center text-center transition-all ${
          selected
            ? `bg-white/90 dark:bg-slate-900/90 ring-2 ${color.ring} shadow-md`
            : "bg-transparent hover:bg-slate-100/60 dark:hover:bg-slate-800/40"
        }`}
      >
        <FourSideHandles />
        <Database className={`w-12 h-12 stroke-[1.75] ${strokeCls.split(" ")[0]}`} />
        <div className="mt-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 max-w-[160px] leading-tight">
          {archData.label || "Banco de Dados"}
        </div>
        {archData.tech && (
          <div className="mt-0.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 truncate max-w-[160px]">
            {archData.tech}
          </div>
        )}
      </div>
    );
  }

  // Estilo 3: Camada / Bloco MVC (caixa limpa com cantos chanfrados e título centralizado)
  if (kind === "layer") {
    return (
      <div
        className={`relative min-w-[160px] max-w-[240px] px-5 py-3 bg-white dark:bg-slate-950 border-2 rounded-tl-xl rounded-br-xl rounded-tr-sm rounded-bl-sm shadow-sm text-center transition-all ${
          strokeCls
        } ${selected ? `ring-2 ${color.ring} shadow-md` : ""}`}
      >
        <FourSideHandles />
        <div className="text-sm font-extrabold tracking-tight text-slate-800 dark:text-slate-100 truncate">
          {archData.label || "Camada"}
        </div>
        {archData.tech && (
          <div className="mt-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {archData.tech}
          </div>
        )}
        {archData.description && (
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
            {archData.description}
          </p>
        )}
      </div>
    );
  }

  // Estilo 4: Card completo para Serviços, APIs, Filas, Cloud, Clientes
  const meta = ARCH_ICONS[kind] ?? ARCH_ICONS.service;
  const Icon = meta.Icon;

  return (
    <div
      className={`relative min-w-[200px] max-w-[260px] rounded-xl bg-white dark:bg-slate-900 border shadow-sm transition-shadow ${
        selected
          ? `ring-2 ${color.ring} ${color.border} shadow-md`
          : "border-slate-200 dark:border-slate-700"
      }`}
    >
      <FourSideHandles />

      <div className="p-3 flex items-start gap-2.5">
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${color.headerBg} ${color.headerText}`}
        >
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {meta.label}
          </div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
            {archData.label || "Componente"}
          </div>
          {archData.tech && (
            <div className="mt-1 inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 truncate max-w-full">
              {archData.tech}
            </div>
          )}
          {archData.description && (
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
              {archData.description}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
