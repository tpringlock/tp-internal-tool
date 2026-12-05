/**
 * Which Supabase project a script is about to touch, and whether it may.
 * Pure helpers shared by the scripts in scripts/ (tsx) and their tests.
 *
 * - Scripts that write and may legitimately run on production (seed-gia-dinh,
 *   import-clients) need an explicit `--production` flag for it.
 * - Dev-only scripts (scripts/dev/*) refuse production outright.
 */

/** The production project (also named in CLAUDE.md). */
export const PROD_PROJECT_REF = "surnokungqebqzzlyrsz";

/** Flag a writing script needs to run against production. */
export const PRODUCTION_FLAG = "--production";

const REF = "[a-z0-9]{20}";

/** "https://<ref>.supabase.co" -> ref; null for any other URL. */
export function refFromSupabaseUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const m = new RegExp(`^(${REF})\\.supabase\\.co$`).exec(new URL(url).hostname);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/**
 * Project ref of a Postgres connection string, in either Supabase form:
 *   postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:6543/postgres
 *   postgresql://postgres:<pw>@db.<ref>.supabase.co:5432/postgres
 * null when it can't be told (then dev-only scripts refuse to run).
 */
export function refFromDatabaseUrl(dbUrl: string | undefined | null): string | null {
  if (!dbUrl) return null;
  try {
    const u = new URL(dbUrl);
    const user = new RegExp(`^postgres\\.(${REF})$`).exec(decodeURIComponent(u.username));
    if (user) return user[1];
    const host = new RegExp(`^db\\.(${REF})\\.supabase\\.co$`).exec(u.hostname);
    return host ? host[1] : null;
  } catch {
    return null;
  }
}

export type TargetCheck = { ok: true; ref: string } | { ok: false; error: string };

/** For scripts that write and may run on production with an explicit flag. */
export function checkWriteTarget(ref: string | null, args: readonly string[]): TargetCheck {
  if (!ref) return { ok: false, error: "Không xác định được project Supabase từ cấu hình." };
  if (ref === PROD_PROJECT_REF && !args.includes(PRODUCTION_FLAG)) {
    return {
      ok: false,
      error:
        `Dừng: cấu hình đang trỏ vào database THẬT (${ref}).\n` +
        `Nếu thật sự muốn ghi lên database thật, chạy lại kèm cờ ${PRODUCTION_FLAG}.`,
    };
  }
  return { ok: true, ref };
}

/** For dev-only scripts: never production, and the project must be known. */
export function checkDevTarget(ref: string | null): TargetCheck {
  if (!ref) {
    return { ok: false, error: "Không xác định được project Supabase từ cấu hình, dừng để an toàn." };
  }
  if (ref === PROD_PROJECT_REF) {
    return { ok: false, error: `Dừng: script này chỉ chạy trên database DEV, cấu hình đang trỏ vào database THẬT (${ref}).` };
  }
  return { ok: true, ref };
}

/**
 * True unless the app is wired to the production project. Drives the "test
 * environment" banner: any other project (dev, local, unknown) shows it, so
 * the banner can't be forgotten by leaving out an env var.
 */
export function isTestEnvironment(supabaseUrl: string | undefined | null): boolean {
  return refFromSupabaseUrl(supabaseUrl) !== PROD_PROJECT_REF;
}
