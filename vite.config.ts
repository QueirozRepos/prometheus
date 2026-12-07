import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import pkg from "./package.json";

const appVersion: string = pkg.version || "1.0.0";
const repoUrl: string =
  typeof pkg.repository === "string"
    ? pkg.repository
    : pkg.repository?.url || "https://github.com/QueirozRepos/prometheus.git";
const githubRepoMatch = repoUrl.match(/github\.com[:/]([^/]+\/[^/.]+)/i);
const githubRepo = githubRepoMatch ? githubRepoMatch[1] : "QueirozRepos/prometheus";

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
  ?.env;
const host = env?.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __GITHUB_REPO__: JSON.stringify(githubRepo),
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**", "**/data/**"],
    },
  },
});
