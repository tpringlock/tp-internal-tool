import { type NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { streamDocument } from "@/lib/documents/serve";
import { isPreviewBot } from "@/lib/documents/share-bots";
import { resolveSharedDocument } from "@/lib/documents/share-resolve";

/**
 * Public: streams one document of an older partner folder link
 * (/share/folder/<token>). The token must be live AND `?doc=<id>` must be a
 * customer-zone file of that partner. `?dl=1` downloads and is logged.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const documentId = request.nextUrl.searchParams.get("doc");
  const doc = documentId ? await resolveSharedDocument({ token }, documentId, "folder") : null;
  if (!doc) {
    return new NextResponse("This link is invalid or has expired.", { status: 410 });
  }

  const download = request.nextUrl.searchParams.get("dl") === "1";
  if (download && !isPreviewBot(request.headers.get("user-agent"))) {
    await logActivity(createAdminClient(), {
      action: "folder_share.downloaded",
      entityType: "document",
      entityId: doc.documentId,
      actorUserId: null,
      ip: request.headers.get("x-forwarded-for"),
      metadata: { short_code: doc.code, via: "token" },
    });
  }

  return streamDocument({
    storagePath: doc.storagePath,
    canonicalName: doc.canonicalName,
    mimeType: doc.mimeType,
    download,
  });
}
