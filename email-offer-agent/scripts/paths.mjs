import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(__dirname, "..");

export function loadEnv() {
  const env = {};
  const envPath = join(ROOT, ".env");
  if (!existsSync(envPath)) return env;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

/** Pipeline step handoffs and structured logs (gitignored via `run/`). */
export function getRunDir(env = loadEnv()) {
  const dir = join(ROOT, env.PIPELINE_RUN_DIR ?? "./run");
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function runPath(filename, env = loadEnv()) {
  return join(getRunDir(env), filename);
}
