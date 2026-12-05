/**
 * Minimal .env loader for the dev scripts: fills only variables that are not
 * already set, so `node --env-file=...` or an exported variable always wins.
 * Reads .env.dev only (gitignored, dev project values, see
 * docs/moi-truong-dev.md), never .env.local: that file holds the PRODUCTION
 * keys, and mixing the two would pair a dev URL with a production key.
 */
import { existsSync, readFileSync } from "node:fs";

export function loadEnvFiles(files: readonly string[] = [".env.dev"]): void {
  for (const file of files) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!m) continue;
      if (!(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }
}

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`Thiếu biến môi trường ${name} (xem docs/moi-truong-dev.md).`);
    process.exit(1);
  }
  return v;
}
