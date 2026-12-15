import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/dal";
import { ADMIN_ZONE_NAME, folderHref } from "@/lib/documents/folders";
import type { DocumentZone } from "@/lib/db/types";

interface Row {
  id: string;
  canonical_name: string;
  document_folders: {
    id: string;
    zone: DocumentZone;
    client_id: string | null;
    clients: { name: string } | null;
  } | null;
}

/**
 * Authenticated filename typeahead for the documents folder view. RLS scopes the
 * result to documents the caller may see, so employees only get their own files.
 * Returns up to 8 suggestions, each carrying the page of its folder (C2) for
 * navigation and the partner (or "Hành chính") as context.
 */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2) return NextResponse.json([]);

  const supabase = await createClient();
  // getSessionUser also rejects deactivated accounts (profiles.is_active).
  const user = await getSessionUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const { data } = await supabase
    .from("documents")
    .select("id, canonical_name, document_folders!inner ( id, zone, client_id, clients ( name ) )")
    .ilike("canonical_name", `%${q}%`)
    .order("created_at", { ascending: false })
    .limit(8);

  const rows = (data ?? []) as unknown as Row[];
  const results = rows
    .filter((r) => r.document_folders)
    .map((r) => {
      const folder = r.document_folders!;
      return {
        id: r.id,
        canonicalName: r.canonical_name,
        href: `${folderHref(folder)}?highlight=${r.id}#file-${r.id}`,
        clientName: folder.zone === "admin" ? ADMIN_ZONE_NAME : (folder.clients?.name ?? ""),
      };
    });

  return NextResponse.json(results);
}
