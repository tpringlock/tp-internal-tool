/**
 * Build (or bring up to date) the DEV database from supabase/migrations/.
 *
 *   npx tsx scripts/dev/setup-db.mts            # apply every pending migration
 *   npx tsx scripts/dev/setup-db.mts --dry-run  # only list them
 *   npx tsx scripts/dev/setup-db.mts --yes      # no confirmation prompt (agent runs)
 *
 * Needs DEV_DATABASE_URL (the dev project's Postgres connection string, from
 * Supabase -> Project Settings -> Database) in the environment or .env.dev.
 * Refuses to run when that string points at the production project, or when
 * the project can't be told from it (lib/dev/target.ts). Runs
 * `npx supabase db push --db-url ...`, which asks for confirmation itself,
 * then supabase/dev/grant-api-access.sql (table access for the API roles,
 * which new Supabase projects no longer grant by default; see that file).
 *
 * The connection string is passed on the command line of the child process
 * only; it is never printed. npm (loglevel "notice", npm 11) echoes every
 * command npx runs, password included, so the child npx runs with loglevel
 * "warn".
 */
import { spawnSync } from "node:child_process";
import { checkDevTarget, refFromDatabaseUrl, refFromSupabaseUrl } from "../../lib/dev/target";
import { loadEnvFiles, requireEnv } from "./load-env";

loadEnvFiles();
const dbUrl = requireEnv("DEV_DATABASE_URL");
const target = checkDevTarget(refFromDatabaseUrl(dbUrl));
if (!target.ok) {
  console.error(target.error);
  process.exit(1);
}
const appRef = refFromSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
if (appRef && appRef !== target.ref) {
  console.error(
    `Dừng: DEV_DATABASE_URL trỏ vào project ${target.ref} nhưng NEXT_PUBLIC_SUPABASE_URL trỏ vào ${appRef}. ` +
      "Hai biến phải cùng một project dev.",
  );
  process.exit(1);
}

const dryRun = process.argv.includes("--dry-run");
// The Supabase CLI won't prompt when run by an agent: --yes is the user's go-ahead.
const yes = process.argv.includes("--yes") ? ["--yes"] : [];
console.log(`Database dev: ${target.ref}${dryRun ? " (chỉ liệt kê, không ghi)" : ""}`);
/** Run the Supabase CLI through npx without npm echoing the command line. */
function supabase(args: string[]) {
  return spawnSync("npx", ["supabase", ...args], {
    stdio: "inherit",
    env: { ...process.env, npm_config_loglevel: "warn" },
  });
}

const res = supabase(["db", "push", "--db-url", dbUrl, "--include-all", ...(dryRun ? ["--dry-run"] : yes)]);
if (res.status !== 0 || dryRun) process.exit(res.status ?? 1);

console.log("\nCấp quyền truy cập bảng cho API (supabase/dev/grant-api-access.sql)…");
const grants = supabase(["db", "query", `--remote=${dbUrl}`, "-f", "supabase/dev/grant-api-access.sql", ...yes]);
process.exit(grants.status ?? 1);
