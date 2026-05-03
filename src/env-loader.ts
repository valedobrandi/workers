/**
 * Loads a .env file from the project root into process.env at startup.
 * This runs before anything else so all modules see the vars.
 *
 * Format: KEY=value (one per line, # for comments, no export keyword needed)
 * Existing env vars are NOT overwritten — shell exports always win.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(__dirname, "../.env");

export function loadDotEnv(): void {
  if (!fs.existsSync(ENV_PATH)) {
    return; // No .env file — that's fine, rely on shell env
  }

  const lines = fs.readFileSync(ENV_PATH, "utf-8").split("\n");

  for (const raw of lines) {
    const line = raw.trim();

    // Skip comments and empty lines
    if (!line || line.startsWith("#")) continue;

    // Strip optional leading "export "
    const stripped = line.startsWith("export ") ? line.slice(7) : line;

    const eqIndex = stripped.indexOf("=");
    if (eqIndex === -1) continue;

    const key = stripped.slice(0, eqIndex).trim();
    let value = stripped.slice(eqIndex + 1).trim();

    // Strip surrounding quotes if present
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    // Shell env wins — never overwrite an already-set var
    if (key && !(key in process.env)) {
      process.env[key] = value;
    }
  }

  process.stderr.write(`[ENV] Loaded .env from ${ENV_PATH}\n`);
}