import { type NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { streamDocument } from "@/lib/documents/serve";
import { isPreviewBot } from "@/lib/documents/share-bots";
import { resolveSharedDocument, sharePrefix } from "@/lib/documents/share-resolve";

/**
 * Public: streams a file of a short share link (C4 + C6). No sign-in; the
 * code must be live, and `?doc=<id>` (folder and bundle links) must be a file
 * of that link. `?dl=1` downloads and is logged; inline loads (the viewer)
 * are not, the page already logged the open.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const doc = await resolveSharedDocument({ code }, request.nextUrl.searchParams.get("doc"));
  if (!doc) {
    return new NextResponse("This link is invalid or has expired.", { status: 410 });
  }

  const download = request.nextUrl.searchParams.get("dl") === "1";
  if (download && !isPreviewBot(request.headers.get("user-agent"))) {
    await logActivity(createAdminClient(), {
      action: `${sharePrefix(doc.kind)}.downloaded`,
      entityType: "document",
      entityId: doc.documentId,
      actorUserId: null,
      ip: request.headers.get("x-forwarded-for"),
      metadata: { short_code: doc.code, via: "short" },
    });
  }

  return streamDocument({
    storagePath: doc.storagePath,
    canonicalName: doc.canonicalName,
    mimeType: doc.mimeType,
    download,
  });
}
