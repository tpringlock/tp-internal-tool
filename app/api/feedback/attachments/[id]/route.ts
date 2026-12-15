import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { contentDisposition } from "@/lib/documents/serve";
import { FEEDBACK_BUCKET, isImageMime } from "@/lib/feedback/feedback";
import { isUuid } from "@/lib/utils";

/**
 * A ticket screenshot (F1, 0054). RLS decides access: the attachment row is
 * returned only to the ticket's creator, handler and admins. The file is
 * then read with the service role (private bucket, no storage policies) and
 * passed on as an inline image with `nosniff`.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  // getSessionUser also rejects deactivated accounts (profiles.is_active).
  const user = await getSessionUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const { id } = await params;
  if (!isUuid(id)) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: file } = await supabase
    .from("feedback_attachments")
    .select("storage_path, file_name, mime_type")
    .eq("id", id)
    .maybeSingle();
  if (!file || !isImageMime(file.mime_type)) return new NextResponse("Not found", { status: 404 });

  const { data: signed } = await createAdminClient().storage.from(FEEDBACK_BUCKET).createSignedUrl(file.storage_path, 60);
  if (!signed) return new NextResponse("File unavailable", { status: 502 });
  const upstream = await fetch(signed.signedUrl, { cache: "no-store" });
  if (!upstream.ok || !upstream.body) return new NextResponse("File unavailable", { status: 502 });

  const headers: Record<string, string> = {
    "Content-Type": file.mime_type,
    "Content-Disposition": contentDisposition("inline", file.file_name),
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
  const length = upstream.headers.get("content-length");
  if (length) headers["Content-Length"] = length;
  return new NextResponse(upstream.body, { status: 200, headers });
}
