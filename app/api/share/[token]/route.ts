import { type NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { streamDocument } from "@/lib/documents/serve";
import { isPreviewBot } from "@/lib/documents/share-bots";
import { resolveSharedDocument } from "@/lib/documents/share-resolve";

/**
 * Public: streams the document of an older one-file link (/share/<token>).
 * No auth required, but the token must exist and be unexpired/unrevoked.
 * `?dl=1` downloads and is logged; inline loads (the viewer) are not, since
 * the page already records the open.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const doc = await resolveSharedDocument({ token }, null, "file");
  if (!doc) {
    return new NextResponse("This link is invalid or has expired.", { status: 410 });
  }

  const download = request.nextUrl.searchParams.get("dl") === "1";
  if (download && !isPreviewBot(request.headers.get("user-agent"))) {
    await logActivity(createAdminClient(), {
      action: "share.downloaded",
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
