import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, DocumentZone } from "@/lib/db/types";
import { shortShareUrl } from "./share-code";
import type { ShareBundleRow } from "./share-bundles";

export type { ShareBundleRow };

type Supabase = SupabaseClient<Database>;


interface BundleSelect {
  id: string;
  name: string;
  short_code: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  creator: { full_name: string } | null;
  share_bundle_items: { count: number }[];
}

const SELECT =
  "id, name, short_code, expires_at, revoked_at, created_at, creator:profiles!share_bundles_created_by_fkey ( full_name ), share_bundle_items ( count )";

function toRow(origin: string, b: BundleSelect): ShareBundleRow {
  return {
    id: b.id,
    name: b.name,
    url: shortShareUrl(origin, b.short_code),
    fileCount: b.share_bundle_items[0]?.count ?? 0,
    creatorName: b.creator?.full_name ?? null,
    expires_at: b.expires_at,
    revoked_at: b.revoked_at,
    created_at: b.created_at,
  };
}

/**
 * Bundles of one zone + partner, or holding one document. RLS (0053) returns
 * only the caller's own bundles, or every bundle for an admin.
 */
export async function loadShareBundles(
  supabase: Supabase,
  origin: string,
  where: { zone: DocumentZone; clientId: string | null } | { documentId: string },
  limit = 100,
): Promise<ShareBundleRow[]> {
  let query = supabase.from("share_bundles").select(SELECT);
  if ("documentId" in where) {
    const { data: items } = await supabase
      .from("share_bundle_items")
      .select("bundle_id")
      .eq("document_id", where.documentId)
      .limit(limit);
    const ids = (items ?? []).map((i) => i.bundle_id);
    if (ids.length === 0) return [];
    query = query.in("id", ids);
  } else {
    query = query.eq("zone", where.zone);
    query = where.clientId ? query.eq("client_id", where.clientId) : query.is("client_id", null);
  }
  const { data } = await query.order("created_at", { ascending: false }).limit(limit).returns<BundleSelect[]>();
  return (data ?? []).map((b) => toRow(origin, b));
}
