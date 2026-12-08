import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Static check of the partner catalogue permissions (0050): every partner
 * server action starts with requirePartnerEditor() (admin, manager,
 * accountant); every /partners page, layout and route handler starts with
 * requirePartnerViewer(). Hiding buttons is not access control.
 */
const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

function files(dir: string, names: RegExp): string[] {
  const out: string[] = [];
  for (const e of readdirSync(join(ROOT, dir))) {
    const p = join(dir, e);
    if (statSync(join(ROOT, p)).isDirectory()) out.push(...files(p, names));
    else if (names.test(e)) out.push(relative(ROOT, join(ROOT, p)).replaceAll("\\", "/"));
  }
  return out;
}

/** "name -> guard on the first line" for every exported async function (incl. default). */
function guards(src: string): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const m of src.matchAll(/export (?:default )?async function (\w*)\(/g)) {
    const rest = src.slice(m.index!);
    const body = rest.slice(rest.search(/\)[^\n]*\{\n/) + 1);
    const first = body.split("\n")[1] ?? "";
    out.set(m[1] || "default", /^\s*(?:const \w+ = )?await (require\w+)\(\);/.exec(first)?.[1] ?? null);
  }
  return out;
}

describe("partner server-side guards", () => {
  it("every partner action starts with requirePartnerEditor", () => {
    const actions = guards(read("app/actions/partners.ts"));
    expect([...actions.keys()]).toEqual(
      expect.arrayContaining(["createPartner", "updatePartner", "previewPartnerImport", "confirmPartnerImport"]),
    );
    const wrong = [...actions].filter(([, g]) => g !== "requirePartnerEditor").map(([n, g]) => `${n}: ${g}`);
    expect(wrong).toEqual([]);
  });

  it("every /partners page, layout and route handler starts with requirePartnerViewer", () => {
    const targets = [...files("app/(app)/partners", /^(page|layout)\.tsx$/), ...files("app/api/partners", /^route\.ts$/)];
    expect(targets.length).toBeGreaterThanOrEqual(6);
    const wrong = targets.filter((f) => ![...guards(read(f)).values()].includes("requirePartnerViewer"));
    expect(wrong).toEqual([]);
  });

  it("the partner write RPC runs with the caller's rights (RLS applies)", () => {
    const sql = read("supabase/migrations/0050_partners.sql");
    expect(sql).toMatch(/function public\.partners_import\(p_rows jsonb\)[\s\S]*?security invoker/);
    expect(sql).not.toMatch(/partners_import[\s\S]*?security definer/);
  });
});
