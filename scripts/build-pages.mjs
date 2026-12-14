import { spawnSync } from "node:child_process";
import { existsSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(projectRoot, "src", "app", "api");
const apiBackupDir = path.join(projectRoot, ".github-pages-api-backup");
const nextBin = path.join(projectRoot, "node_modules", "next", "dist", "bin", "next");
let exitCode = 1;
let apiMoved = false;

try {
  if (!existsSync(apiDir)) throw new Error(`Next.js API directory not found: ${apiDir}`);
  if (existsSync(apiBackupDir)) throw new Error(`Refusing to overwrite temporary backup: ${apiBackupDir}`);
  if (!existsSync(nextBin)) throw new Error("Next.js is not installed. Run npm ci first.");

  // GitHub Pages cannot run Next.js route handlers. Hide them only during this
  // export; the source routes are restored in finally and remain in the repo.
  renameSync(apiDir, apiBackupDir);
  apiMoved = true;
  rmSync(path.join(projectRoot, "next-pages"), { recursive: true, force: true });
  rmSync(path.join(projectRoot, "out"), { recursive: true, force: true });

  const result = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: projectRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      GITHUB_PAGES_BUILD: "true",
      NEXT_PUBLIC_GITHUB_PAGES: "true",
      NEXT_PUBLIC_BASE_PATH: "/Ultimate-Chess",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  });

  if (result.error) throw result.error;
  exitCode = result.status ?? 1;
} catch (error) {
  console.error("GitHub Pages export failed:", error);
} finally {
  if (apiMoved && existsSync(apiBackupDir)) {
    try {
      renameSync(apiBackupDir, apiDir);
    } catch (error) {
      console.error("Failed to restore src/app/api after export:", error);
      exitCode = 1;
    }
  }
}

process.exitCode = exitCode;
