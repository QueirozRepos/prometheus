import {
  BarChart3,
  Cpu,
  Database,
  FlaskConical,
  FolderKanban,
  Globe,
  Puzzle,
  ShieldCheck,
  Terminal,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { PluginAccent, PluginIconName } from "./types";

export const PLUGIN_ICONS: Record<PluginIconName, { label: string; Icon: LucideIcon }> = {
  flask: { label: "Testes / QA", Icon: FlaskConical },
  "folder-kanban": { label: "Projetos", Icon: FolderKanban },
  terminal: { label: "Terminal / Dev", Icon: Terminal },
  database: { label: "Banco de Dados", Icon: Database },
  "bar-chart": { label: "Estatísticas", Icon: BarChart3 },
  puzzle: { label: "Plugin", Icon: Puzzle },
  globe: { label: "Web / API", Icon: Globe },
  wrench: { label: "Utilitário", Icon: Wrench },
  shield: { label: "Segurança", Icon: ShieldCheck },
  cpu: { label: "Automação", Icon: Cpu },
};

export function getPluginIcon(name: string): LucideIcon {
  return PLUGIN_ICONS[name as PluginIconName]?.Icon ?? Puzzle;
}

export interface AccentStyle {
  label: string;
  iconBg: string;
  iconText: string;
  badgeBg: string;
  badgeText: string;
  borderHover: string;
  dot: string;
}

export const PLUGIN_ACCENTS: Record<PluginAccent, AccentStyle> = {
  blue: {
    label: "Azul",
    iconBg: "bg-blue-50 dark:bg-blue-500/15",
    iconText: "text-[#17589b] dark:text-blue-300",
    badgeBg: "bg-blue-50 dark:bg-blue-500/15",
    badgeText: "text-[#17589b] dark:text-blue-300",
    borderHover: "hover:border-[#17589b]/60 dark:hover:border-blue-400/60",
    dot: "bg-[#17589b]",
  },
  emerald: {
    label: "Verde",
    iconBg: "bg-emerald-50 dark:bg-emerald-500/15",
    iconText: "text-emerald-700 dark:text-emerald-300",
    badgeBg: "bg-emerald-50 dark:bg-emerald-500/15",
    badgeText: "text-emerald-700 dark:text-emerald-300",
    borderHover: "hover:border-emerald-500/60 dark:hover:border-emerald-400/60",
    dot: "bg-emerald-500",
  },
  purple: {
    label: "Roxo",
    iconBg: "bg-purple-50 dark:bg-purple-500/15",
    iconText: "text-purple-700 dark:text-purple-300",
    badgeBg: "bg-purple-50 dark:bg-purple-500/15",
    badgeText: "text-purple-700 dark:text-purple-300",
    borderHover: "hover:border-purple-500/60 dark:hover:border-purple-400/60",
    dot: "bg-purple-500",
  },
  amber: {
    label: "Âmbar",
    iconBg: "bg-amber-50 dark:bg-amber-500/15",
    iconText: "text-amber-700 dark:text-amber-300",
    badgeBg: "bg-amber-50 dark:bg-amber-500/15",
    badgeText: "text-amber-700 dark:text-amber-300",
    borderHover: "hover:border-amber-500/60 dark:hover:border-amber-400/60",
    dot: "bg-amber-500",
  },
  rose: {
    label: "Rosa",
    iconBg: "bg-rose-50 dark:bg-rose-500/15",
    iconText: "text-rose-700 dark:text-rose-300",
    badgeBg: "bg-rose-50 dark:bg-rose-500/15",
    badgeText: "text-rose-700 dark:text-rose-300",
    borderHover: "hover:border-rose-500/60 dark:hover:border-rose-400/60",
    dot: "bg-rose-500",
  },
  cyan: {
    label: "Ciano",
    iconBg: "bg-cyan-50 dark:bg-cyan-500/15",
    iconText: "text-cyan-700 dark:text-cyan-300",
    badgeBg: "bg-cyan-50 dark:bg-cyan-500/15",
    badgeText: "text-cyan-700 dark:text-cyan-300",
    borderHover: "hover:border-cyan-500/60 dark:hover:border-cyan-400/60",
    dot: "bg-cyan-500",
  },
};

export function getAccentStyle(accent: string): AccentStyle {
  return PLUGIN_ACCENTS[accent as PluginAccent] ?? PLUGIN_ACCENTS.blue;
}
