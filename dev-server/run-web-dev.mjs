/**
 * Inicia simultaneamente o servidor local SQLite de dev e o Vite para preview em navegador.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const api = spawn(process.execPath, [path.join(__dirname, "server.mjs")], {
  cwd: rootDir,
  stdio: "inherit",
});

const viteBin = path.join(rootDir, "node_modules", "vite", "bin", "vite.js");
const vite = fs.existsSync(viteBin)
  ? spawn(process.execPath, [viteBin], {
      cwd: rootDir,
      stdio: "inherit",
    })
  : spawn("npx", ["vite"], {
      cwd: rootDir,
      stdio: "inherit",
      shell: process.platform === "win32",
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
