/**
 * Inicia simultaneamente o servidor local SQLite de dev e o Vite para preview em navegador.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const api = spawn(process.execPath, [path.join(__dirname, "server.mjs")], {
  cwd: rootDir,
  stdio: "inherit",
});

const viteCmd = process.platform === "win32" ? "npx.cmd" : "npx";
const vite = spawn(viteCmd, ["vite"], {
  cwd: rootDir,
  stdio: "inherit",
});

function shutdown() {
  api.kill();
  vite.kill();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
api.on("exit", () => vite.kill());
vite.on("exit", () => api.kill());
