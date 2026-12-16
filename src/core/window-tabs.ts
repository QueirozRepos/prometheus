import { emit } from "@tauri-apps/api/event";
import { getAllWebviewWindows, getCurrentWebviewWindow, WebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { PluginRecord } from "./types";

export const DOCK_PLUGIN_EVENT = "prometheus:dock-plugin";

export function isTauriDesktop(): boolean {
  if (typeof window === "undefined") return false;
  if (!("__TAURI_INTERNALS__" in window)) return false;
  return !/Android/i.test(navigator.userAgent);
}

export function getDetachedPluginIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const id = params.get("detachedPlugin");
  return id && id.trim().length > 0 ? id.trim() : null;
}

export function getDetachedWindowLabel(pluginId: string): string {
  const sanitized = pluginId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `plugin-${sanitized}`;
}

export async function detachPluginToWindow(plugin: PluginRecord): Promise<void> {
  if (!isTauriDesktop()) {
    throw new Error("Janelas destacadas estão disponíveis apenas no aplicativo desktop.");
  }

  const label = getDetachedWindowLabel(plugin.id);
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) {
    await existing.setFocus();
    return;
  }

  const targetUrl = `/?detachedPlugin=${encodeURIComponent(plugin.id)}`;

  await new Promise<void>((resolve, reject) => {
    const win = new WebviewWindow(label, {
      url: targetUrl,
      title: `${plugin.name} — Prometheus`,
      width: 1120,
      height: 760,
      minWidth: 640,
      minHeight: 480,
      center: true,
    });

    win.once("tauri://created", () => resolve());
    win.once("tauri://error", (err) => {
      reject(new Error(typeof err.payload === "string" ? err.payload : "Falha ao criar nova janela."));
    });
  });
}

export async function dockPluginToMainWindow(pluginId: string): Promise<void> {
  await emit(DOCK_PLUGIN_EVENT, { pluginId });
  try {
    const mainWin = await WebviewWindow.getByLabel("main");
    if (mainWin) {
      await mainWin.setFocus();
    }
  } catch {
    // ignore focus errors
  }
  const current = getCurrentWebviewWindow();
  await current.close();
}

export async function isCurrentWindowOverMainTabBar(): Promise<boolean> {
  try {
    const allWindows = await getAllWebviewWindows();
    const mainWin = allWindows.find((w) => w.label === "main");
    if (!mainWin) return false;

    const current = getCurrentWebviewWindow();
    if (current.label === "main") return false;

    const [curPos, curSize, mainPos, mainSize] = await Promise.all([
      current.outerPosition(),
      current.outerSize(),
      mainWin.outerPosition(),
      mainWin.outerSize(),
    ]);

    const centerX = curPos.x + curSize.width / 2;
    const topY = curPos.y + 24;

    const withinX = centerX >= mainPos.x && centerX <= mainPos.x + mainSize.width;
    const withinTopZone = topY >= mainPos.y && topY <= mainPos.y + 150;
    return withinX && withinTopZone;
  } catch {
    return false;
  }
}
