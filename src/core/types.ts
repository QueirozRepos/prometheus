import type { ComponentType } from "react";
import type { AppearanceSettings } from "./appearance";

export type PluginAccent = "blue" | "emerald" | "purple" | "amber" | "rose" | "cyan";

export type PluginIconName =
  | "flask"
  | "folder-kanban"
  | "terminal"
  | "database"
  | "bar-chart"
  | "puzzle"
  | "globe"
  | "wrench"
  | "shield"
  | "cpu";

export type PluginKind = "builtin" | "external" | "planned";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  createdAt?: string;
}

export interface GithubPluginCandidate {
  id: string;
  name: string;
  description: string;
  version: string;
  testedForVersion: string | null;
  category: string;
  icon: string;
  accent: string;
  installedVersion: string | null;
  hasUpdate: boolean;
  isInstalled: boolean;
}

export interface PluginRecord {
  id: string;
  name: string;
  description: string;
  version: string;
  testedForVersion: string | null;
  category: string;
  icon: PluginIconName | string;
  accent: PluginAccent | string;
  kind: PluginKind;
  entryUrl: string | null;
  ownerUserId?: string | null;
  enabled: boolean;
  pinned: boolean;
  sortOrder: number;
  openCount: number;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PluginManifest {
  id: string;
  name: string;
  description: string;
  version: string;
  testedForVersion?: string;
  category: string;
  icon: PluginIconName;
  accent: PluginAccent;
  sortOrder?: number;
  pinned?: boolean;
  badge?: string;
}

export interface PluginStorageApi {
  list: () => Promise<KvItem[]>;
  get: <T = unknown>(key: string, fallback?: T) => Promise<T | undefined>;
  set: <T = unknown>(key: string, value: T) => Promise<KvItem>;
  remove: (key: string) => Promise<boolean>;
}

export interface PluginContext {
  plugin: PluginRecord;
  apiBaseUrl: string;
  theme: "light" | "dark";
  appearance: AppearanceSettings;
  storage: PluginStorageApi;
  notify: (message: string, variant?: "info" | "success" | "error") => void;
  close: () => void;
}

export interface PluginModule {
  manifest: PluginManifest;
  Component: ComponentType<{ ctx: PluginContext }>;
}

export interface KvItem {
  pluginId: string;
  key: string;
  value: unknown;
  updatedAt: string;
}

export interface TableSummary {
  name: string;
  rowCount: number;
}

export interface TableRowsData {
  table: string;
  columns: string[];
  rows: Record<string, unknown>[];
}

export interface ServerHealth {
  ok: boolean;
  status: "online" | "offline";
  engine: string;
  host: string;
  port: number;
  url: string;
  dbPath: string;
  uptimeSeconds: number;
  pluginsCount: number;
  tables: TableSummary[];
  timestamp: string;
}

export interface CreatePluginPayload {
  id: string;
  name: string;
  description: string;
  version?: string;
  testedForVersion?: string | null;
  category: string;
  icon: PluginIconName;
  accent: PluginAccent;
  kind: "external" | "planned";
  entryUrl?: string | null;
  pinned?: boolean;
}

export interface UpdatePluginPayload {
  name?: string;
  description?: string;
  version?: string;
  testedForVersion?: string | null;
  category?: string;
  icon?: string;
  accent?: string;
  entryUrl?: string | null;
  enabled?: boolean;
  pinned?: boolean;
  sortOrder?: number;
}
