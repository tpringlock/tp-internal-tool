import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/dal";
import { logActivity } from "@/lib/activity";
import { streamDocument } from "@/lib/documents/serve";
import { dispositionFor } from "@/lib/documents/file-types";

/**
 * Streams a document. Access is authorised by RLS (the select returns the
 * row only if the user may see it), every access is logged, and the file is
 * fetched with the service role since the bucket is private.
 *
 * `?dl=1` forces a download (attachment); otherwise PDF and browser images
 * render inline and every other type downloads (C1, lib/documents/serve.ts).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const download = request.nextUrl.searchParams.get("dl") === "1";

  const supabase = await createClient();
  // getSessionUser also rejects deactivated accounts (profiles.is_active).
  const user = await getSessionUser();
  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { data: doc } = await supabase
    .from("documents")
    .select("id, storage_path, canonical_name, mime_type")
    .eq("id", id)
    .single();

  if (!doc) {
    return new NextResponse("Not found", { status: 404 });
  }

  // Types the browser cannot show always download, so log them as downloads.
  const downloaded = dispositionFor(doc.mime_type, download) === "attachment";
  await logActivity(supabase, {
    action: downloaded ? "document.downloaded" : "document.viewed",
    entityType: "document",
    entityId: doc.id,
    ip: request.headers.get("x-forwarded-for"),
  });

  return streamDocument({
    storagePath: doc.storage_path,
    canonicalName: doc.canonical_name,
    mimeType: doc.mime_type,
    download,
  });
}
