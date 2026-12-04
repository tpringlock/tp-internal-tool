import { describe, expect, it } from "vitest";
import {
  PROD_PROJECT_REF,
  PRODUCTION_FLAG,
  checkDevTarget,
  checkWriteTarget,
  isTestEnvironment,
  refFromDatabaseUrl,
  refFromSupabaseUrl,
} from "./target";

const DEV = "abcdefghijklmnopqrst";

describe("refFromSupabaseUrl", () => {
  it("reads the ref of a project URL", () => {
    expect(refFromSupabaseUrl(`https://${DEV}.supabase.co`)).toBe(DEV);
    expect(refFromSupabaseUrl(`https://${PROD_PROJECT_REF}.supabase.co/`)).toBe(PROD_PROJECT_REF);
  });

  it("returns null for anything else", () => {
    for (const v of [undefined, "", "not a url", "https://example.com", `https://${DEV}.supabase.co.evil.com`, "https://short.supabase.co"]) {
      expect(refFromSupabaseUrl(v), String(v)).toBeNull();
    }
  });
});

describe("refFromDatabaseUrl", () => {
  it("reads the ref of a pooler connection string", () => {
    expect(refFromDatabaseUrl(`postgresql://postgres.${DEV}:p%40ss@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres`)).toBe(DEV);
  });

  it("reads the ref of a direct connection string", () => {
    expect(refFromDatabaseUrl(`postgresql://postgres:secret@db.${PROD_PROJECT_REF}.supabase.co:5432/postgres`)).toBe(PROD_PROJECT_REF);
  });

  it("returns null when the project can't be told", () => {
    for (const v of [undefined, "", "postgresql://postgres:pw@localhost:5432/postgres", "garbage"]) {
      expect(refFromDatabaseUrl(v), String(v)).toBeNull();
    }
  });
});

describe("checkWriteTarget", () => {
  it("lets a dev project through without any flag", () => {
    expect(checkWriteTarget(DEV, [])).toEqual({ ok: true, ref: DEV });
  });

  it("stops on production unless the flag is given", () => {
    expect(checkWriteTarget(PROD_PROJECT_REF, ["--xoa"]).ok).toBe(false);
    expect(checkWriteTarget(PROD_PROJECT_REF, ["--xoa", PRODUCTION_FLAG])).toEqual({ ok: true, ref: PROD_PROJECT_REF });
  });

  it("stops when the project is unknown", () => {
    expect(checkWriteTarget(null, [PRODUCTION_FLAG]).ok).toBe(false);
  });
});

describe("checkDevTarget", () => {
  it("only accepts a known, non-production project", () => {
    expect(checkDevTarget(DEV)).toEqual({ ok: true, ref: DEV });
    expect(checkDevTarget(PROD_PROJECT_REF).ok).toBe(false);
    expect(checkDevTarget(null).ok).toBe(false);
  });
});

describe("isTestEnvironment", () => {
  it("is false only for the production project", () => {
    expect(isTestEnvironment(`https://${PROD_PROJECT_REF}.supabase.co`)).toBe(false);
    expect(isTestEnvironment(`https://${DEV}.supabase.co`)).toBe(true);
    expect(isTestEnvironment("http://localhost:54321")).toBe(true);
    expect(isTestEnvironment(undefined)).toBe(true);
  });
});
