/**
 * Script de versionamento semântico do Prometheus.
 * Uso:
 *   npm run release -- patch     (1.0.0 -> 1.0.1)
 *   npm run release -- minor     (1.0.0 -> 1.1.0)
 *   npm run release -- major     (1.0.0 -> 2.0.0)
 *   npm run release -- 1.2.3     (define versão explícita)
 *   npm run release -- patch --commit   (atualiza arquivos, cria commit e tag git)
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith("--"));
const shouldCommit = args.includes("--commit");

if (!target) {
  console.error("Uso: npm run release -- <patch|minor|major|X.Y.Z> [--commit]");
  process.exit(1);
}

const pkgPath = path.join(rootDir, "package.json");
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
const currentVersion = pkg.version || "1.0.0";

function computeNextVersion(curr, spec) {
  const clean = spec.replace(/^v/i, "").trim();
  if (/^\d+\.\d+\.\d+$/.test(clean)) return clean;

  const [maj, min, pat] = curr.split(".").map((n) => parseInt(n, 10) || 0);
  if (spec === "patch") return `${maj}.${min}.${pat + 1}`;
  if (spec === "minor") return `${maj}.${min + 1}.0`;
  if (spec === "major") return `${maj + 1}.0.0`;

  console.error(`Versão inválida: "${spec}". Use patch, minor, major ou X.Y.Z.`);
  process.exit(1);
}

const nextVersion = computeNextVersion(currentVersion, target);

// 1. package.json
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf-8");

// 2. src-tauri/tauri.conf.json
const tauriConfPath = path.join(rootDir, "src-tauri", "tauri.conf.json");
if (fs.existsSync(tauriConfPath)) {
  const conf = JSON.parse(fs.readFileSync(tauriConfPath, "utf-8"));
  conf.version = nextVersion;
  fs.writeFileSync(tauriConfPath, JSON.stringify(conf, null, 2) + "\n", "utf-8");
}

// 3. src-tauri/Cargo.toml
const cargoTomlPath = path.join(rootDir, "src-tauri", "Cargo.toml");
if (fs.existsSync(cargoTomlPath)) {
  const raw = fs.readFileSync(cargoTomlPath, "utf-8");
  const updated = raw.replace(
    /^version\s*=\s*"[^"]+"/m,
    `version = "${nextVersion}"`
  );
  fs.writeFileSync(cargoTomlPath, updated, "utf-8");
}

// 4. src-tauri/Cargo.lock (se existir)
const cargoLockPath = path.join(rootDir, "src-tauri", "Cargo.lock");
if (fs.existsSync(cargoLockPath)) {
  const raw = fs.readFileSync(cargoLockPath, "utf-8");
  const updated = raw.replace(
    /(name = "prometheus"\r?\nversion = )"[^"]+"/,
    `$1"${nextVersion}"`
  );
  fs.writeFileSync(cargoLockPath, updated, "utf-8");
}

console.log(`Prometheus atualizado: v${currentVersion} -> v${nextVersion}`);

if (shouldCommit) {
  execSync("git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml", {
    cwd: rootDir,
    stdio: "inherit",
  });
  execSync(`git commit -m "chore(release): v${nextVersion}"`, {
    cwd: rootDir,
    stdio: "inherit",
  });
  execSync(`git tag -a v${nextVersion} -m "Release v${nextVersion}"`, {
    cwd: rootDir,
    stdio: "inherit",
  });
  console.log(`\nCommit e tag v${nextVersion} criados! Agora execute:`);
  console.log(`  git push origin main --tags`);
} else {
  console.log(`\nPróximos passos para publicar no GitHub:`);
  console.log(`  npm run build`);
  console.log(`  git add .`);
  console.log(`  git commit -m "chore(release): v${nextVersion}"`);
  console.log(`  git tag -a v${nextVersion} -m "Release v${nextVersion}"`);
  console.log(`  git push origin main --tags`);
}
