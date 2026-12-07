import { localApi } from "./api";
import type { AppearanceSettings } from "./appearance";
import type { PluginContext, PluginRecord, PluginStorageApi } from "./types";

export function createPluginStorage(pluginId: string): PluginStorageApi {
  return {
    async list() {
      return localApi.listPluginKv(pluginId);
    },
    async get<T = unknown>(key: string, fallback?: T): Promise<T | undefined> {
      const items = await localApi.listPluginKv(pluginId);
      const found = items.find((item) => item.key === key);
      return found ? (found.value as T) : fallback;
    },
    async set<T = unknown>(key: string, value: T) {
      return localApi.putPluginKv(pluginId, key, value);
    },
    async remove(key: string) {
      return localApi.deletePluginKv(pluginId, key);
    },
  };
}

export function createPluginContext(params: {
  plugin: PluginRecord;
  apiBaseUrl: string;
  theme: "light" | "dark";
  appearance: AppearanceSettings;
  notify: (message: string, variant?: "info" | "success" | "error") => void;
  close: () => void;
}): PluginContext {
  return {
    plugin: params.plugin,
    apiBaseUrl: params.apiBaseUrl,
    theme: params.theme,
    appearance: params.appearance,
    storage: createPluginStorage(params.plugin.id),
    notify: params.notify,
    close: params.close,
  };
}
