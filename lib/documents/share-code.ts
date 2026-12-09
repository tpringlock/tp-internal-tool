/**
 * Short share links (C4, 0053): /s/<12 base62 characters>. The code is made
 * in the database (private.short_code); this module only checks and uses it.
 */

export const SHORT_CODE_LENGTH = 12;
const SHORT_CODE_RE = /^[0-9A-Za-z]{12}$/;

export function isShortCode(code: unknown): code is string {
  return typeof code === "string" && SHORT_CODE_RE.test(code);
}

/** Public address of a short link. */
export function shortShareUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/s/${code}`;
}

/** Number of hero pictures in public/share-hero (hero-1.jpg … hero-N.jpg). */
export const HERO_COUNT = 3;

/** Hero picture of a link: always the same one for the same code. */
export function heroIndex(code: string, count = HERO_COUNT): number {
  let h = 0;
  for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) >>> 0;
  return (h % count) + 1;
}

export function heroSrc(code: string): string {
  return `/share-hero/hero-${heroIndex(code)}.jpg`;
}

export type ShareStatus = "active" | "expired" | "revoked";

export function shareStatus(
  link: { expires_at: string; revoked_at: string | null },
  now: number = Date.now(),
): ShareStatus {
  if (link.revoked_at) return "revoked";
  if (new Date(link.expires_at).getTime() < now) return "expired";
  return "active";
}

/** Share durations offered in the portal (days). The database allows up to 31. */
export const SHARE_DAYS = [1, 3, 7, 14, 30] as const;

export function isShareDays(n: number): boolean {
  return (SHARE_DAYS as readonly number[]).includes(n);
}

/** tel: link for a Vietnamese phone number as typed in the profile. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/** Website as a link (adds https:// when the profile has a bare domain). */
export function websiteHref(site: string): string {
  return /^https?:\/\//i.test(site) ? site : `https://${site}`;
}

/** Zalo: a zalo.me link as typed, or a phone number turned into one. */
export function zaloHref(zalo: string): string {
  if (/^https?:\/\//i.test(zalo)) return zalo;
  const digits = zalo.replace(/\D/g, "");
  return digits ? `https://zalo.me/${digits}` : websiteHref(zalo);
}

/**
 * File address inside a link: `base` is /api/s/<code> (or an old
 * /api/share/... route); `doc` picks a file of a folder or bundle link.
 */
export function sharedFileHref(base: string, doc: string | null, download = false): string {
  const params = new URLSearchParams();
  if (doc) params.set("doc", doc);
  if (download) params.set("dl", "1");
  const q = params.toString();
  return q ? `${base}?${q}` : base;
}
