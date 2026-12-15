import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import type { Database } from "@/lib/db/types";

/** Paths a signed-out visitor may reach. Everything else requires a session. */
const PUBLIC_PREFIXES = [
  "/login",
  "/forgot-password",
  "/reset-password",
  "/share", // public client share viewer (older long-token links)
  "/api/share", // public share file stream (older long-token links)
  "/s", // short share links (C4): page + preview image
  "/api/s", // short share links: file stream
  "/auth", // email-link callbacks
  "/robots.txt", // app/robots.ts (disallow all); crawlers are signed out
];

/** Paths a signed-in user should be bounced away from (back to the portal). */
const AUTH_ONLY_PREFIXES = ["/login", "/forgot-password"];

function matches(pathname: string, prefixes: string[]) {
  return prefixes.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/**
 * Refreshes the Supabase session cookies on every request and enforces coarse
 * route protection. This is an optimistic check only; data access is still
 * guarded by RLS and per-route checks close to the data.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    env.supabaseUrl(),
    env.supabaseAnonKey(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: getClaims() must be called to refresh the token. Do not add other
  // logic between client creation and this call. It refreshes an expired
  // session, then verifies the JWT signature locally against the project's
  // cached JWKS (asymmetric keys), so unlike getUser() it costs no Auth
  // round-trip on the common path.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims ?? null;

  const { pathname } = request.nextUrl;
  const isPublic = matches(pathname, PUBLIC_PREFIXES);

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // Keep the query string of the page the visitor wanted (filters, tabs) in
    // `next`, not on the login URL where it would be dropped after sign-in.
    url.search = "";
    url.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  if (user && matches(pathname, AUTH_ONLY_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
