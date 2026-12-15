import type { DocumentZone } from "@/lib/db/types";
import { matchesSearch } from "@/lib/search";

/**
 * C6: several files behind one short link. The database checks everything
 * again (share_bundle_create in 0053); these helpers drive the portal UI and
 * the public page. Pure and client-safe.
 */

export const BUNDLE_MAX_FILES = 100;
export const BUNDLE_NAME_MAX = 160;

/** One zone + one partner: the scope every file of a bundle must share. */
export function bundleScopeKey(zone: DocumentZone, clientId: string | null | undefined): string {
  return zone === "admin" ? "admin" : `${zone}:${clientId ?? ""}`;
}

export type BundleSelectionCheck = "ok" | "empty" | "too_many" | "mixed";

export function checkBundleSelection(items: readonly { scope: string }[]): BundleSelectionCheck {
  if (items.length === 0) return "empty";
  if (items.length > BUNDLE_MAX_FILES) return "too_many";
  const first = items[0].scope;
  return items.every((i) => i.scope === first) ? "ok" : "mixed";
}

/** Suggested bundle name: the non-empty parts joined by " – ", cut to the limit. */
export function defaultBundleName(parts: readonly (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const p of parts) {
    const s = (p ?? "").replace(/\s+/g, " ").trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    kept.push(s);
  }
  return kept.join(" – ").slice(0, BUNDLE_NAME_MAX).trim();
}

export type BundleNameCheck = "ok" | "empty" | "too_long";

export function checkBundleName(name: string): BundleNameCheck {
  const s = name.trim();
  if (!s) return "empty";
  if (s.length > BUNDLE_NAME_MAX) return "too_long";
  return "ok";
}

/**
 * Files grouped by their folder label; groups in order of first appearance,
 * files keep their order inside a group.
 */
export function groupFilesByFolder<T extends { group: string }>(files: readonly T[]): { group: string; files: T[] }[] {
  const out: { group: string; files: T[] }[] = [];
  const byGroup = new Map<string, T[]>();
  for (const f of files) {
    let list = byGroup.get(f.group);
    if (!list) {
      list = [];
      byGroup.set(f.group, list);
      out.push({ group: f.group, files: list });
    }
    list.push(f);
  }
  return out;
}

/** Files whose name or folder matches the query (accent-insensitive). */
export function filterSharedFiles<T extends { name: string; group: string }>(files: readonly T[], query: string): T[] {
  return files.filter((f) => matchesSearch([f.name, f.group], query));
}

/** SQLSTATE of share_bundle_create -> message key (ShareBundles namespace). */
export function bundleErrorKey(code: string | null | undefined): "errInput" | "errNotAllowed" | "errMixed" | "errCreateFailed" {
  switch (code) {
    case "22023":
      return "errInput";
    case "42501":
      return "errNotAllowed";
    case "P0001":
      return "errMixed";
    default:
      return "errCreateFailed";
  }
}

/** A bundle as the portal lists it (C6). */
export interface ShareBundleRow {
  id: string;
  name: string;
  url: string;
  fileCount: number;
  creatorName: string | null;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}
