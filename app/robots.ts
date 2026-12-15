import type { MetadataRoute } from "next";

/**
 * Internal portal: nothing here should be crawled or indexed. Only the short
 * share links (/s/<code>, C4) are open to crawlers, so that Zalo, Facebook
 * and the like can read their title and preview image; those pages still
 * send `noindex` (lib/documents/share-metadata.ts), as does every other page
 * (root layout metadata). Listed in PUBLIC_PREFIXES (lib/supabase/proxy.ts)
 * so signed-out crawlers get the file instead of a redirect to the login page.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/s/", disallow: "/" },
  };
}
