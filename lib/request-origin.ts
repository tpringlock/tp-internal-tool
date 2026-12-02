/**
 * The origin ("https://host") the visitor is using, read from the request
 * headers, so links the app shows (share links) carry the same domain as the
 * page they are on instead of a fixed NEXT_PUBLIC_SITE_URL. Pure, no
 * next/headers: see `lib/site-url.ts` for the server helper.
 */

// A host name with an optional port; anything else (spaces, slashes, "@", a
// list from a chain of proxies) is rejected and the fallback is used.
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/i;

const isLocal = (host: string) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) || /\.localhost(:\d+)?$/i.test(host);

export function originFromHeaders(get: (name: string) => string | null, fallback: string): string {
  const host = (get("x-forwarded-host") ?? get("host") ?? "").split(",")[0].trim();
  if (!host || !HOST.test(host)) return fallback.replace(/\/+$/, "");
  const proto = (get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const scheme = proto === "http" || proto === "https" ? proto : isLocal(host) ? "http" : "https";
  return `${scheme}://${host.toLowerCase()}`;
}
