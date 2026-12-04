/**
 * Build (or bring up to date) the DEV database from supabase/migrations/.
 *
 *   npx tsx scripts/dev/setup-db.mts            # apply every pending migration
 *   npx tsx scripts/dev/setup-db.mts --dry-run  # only list them
 *
 * Needs DEV_DATABASE_URL (the dev project's Postgres connection string, from
 * Supabase -> Project Settings -> Database) in the environment or .env.dev.
 * Refuses to run when that string points at the production project, or when
 * the project can't be told from it (lib/dev/target.ts). Runs
 * `npx supabase db push --db-url ...`, which asks for confirmation itself.
 *
 * The connection string is passed on the command line of the child process
 * only; it is never printed.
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
console.log(`Database dev: ${target.ref}${dryRun ? " (chỉ liệt kê, không ghi)" : ""}`);
const res = spawnSync("npx", ["supabase", "db", "push", "--db-url", dbUrl, "--include-all", ...(dryRun ? ["--dry-run"] : [])], {
  stdio: "inherit",
});
process.exit(res.status ?? 1);
