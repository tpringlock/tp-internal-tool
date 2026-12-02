import "server-only";
import { headers } from "next/headers";
import { env } from "@/lib/env";
import { originFromHeaders } from "@/lib/request-origin";

/**
 * Origin of the current request (the domain the user has open), falling back
 * to NEXT_PUBLIC_SITE_URL. Used for share links so they match the site's
 * address instead of the Vercel default domain.
 */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  return originFromHeaders((name) => h.get(name), env.siteUrl());
}
