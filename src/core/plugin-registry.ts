import type { PluginManifest, PluginModule } from "./types";

/**
 * Descoberta automática de plugins locais (drop-in):
 * Basta criar `src/plugins/<id-do-plugin>/index.tsx` exportando `default` (PluginModule).
 * O Vite descobre automaticamente todos os módulos, sincroniza com o SQLite e renderiza no Dashboard.
 */
const discoveredModules = import.meta.glob<{ default?: PluginModule }>(
  "../plugins/*/index.tsx",
  { eager: true }
);

const moduleMap = new Map<string, PluginModule>();

for (const [filePath, exported] of Object.entries(discoveredModules)) {
  const mod = exported?.default;
  if (!mod || !mod.manifest?.id || !mod.Component) {
    console.warn(`[PluginRegistry] Módulo ignorado (manifest ou Component ausente): ${filePath}`);
    continue;
  }
  moduleMap.set(mod.manifest.id, mod);
}

export function getBuiltinPluginModules(): PluginModule[] {
  return Array.from(moduleMap.values()).sort(
    (a, b) => (a.manifest.sortOrder ?? 100) - (b.manifest.sortOrder ?? 100)
  );
}

export function getBuiltinManifests(): PluginManifest[] {
  return getBuiltinPluginModules().map((m) => m.manifest);
}

export function getBuiltinPluginModule(id: string): PluginModule | undefined {
  return moduleMap.get(id);
}
