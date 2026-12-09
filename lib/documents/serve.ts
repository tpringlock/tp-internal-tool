import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispositionFor, fileTypeByMime } from "./file-types";

const STORAGE_BUCKET = "documents";

/** Content-Disposition with an ASCII fallback and the UTF-8 name (RFC 6266 / 5987). */
export function contentDisposition(kind: "inline" | "attachment", name: string): string {
  const encoded = encodeURIComponent(name);
  return `${kind}; filename="${encoded}"; filename*=UTF-8''${encoded}`;
}

/**
 * Stream a stored document to the browser (C1). Called only after the caller
 * checked access. The file is read through a short-lived signed URL and passed
 * on as a stream, so files over Vercel's 4.5 MB response limit still work.
 * The type comes from documents.mime_type (0051 list): PDF and browser images
 * may open inline, everything else (and anything unknown) is a download, and
 * `nosniff` stops the browser from guessing another type.
 */
export async function streamDocument(input: {
  storagePath: string;
  canonicalName: string;
  mimeType: string;
  download: boolean;
}): Promise<NextResponse> {
  const admin = createAdminClient();
  const { data: signed, error } = await admin.storage.from(STORAGE_BUCKET).createSignedUrl(input.storagePath, 60);
  if (error || !signed) return new NextResponse("File unavailable", { status: 502 });

  const upstream = await fetch(signed.signedUrl, { cache: "no-store" });
  if (!upstream.ok || !upstream.body) return new NextResponse("File unavailable", { status: 502 });

  const type = fileTypeByMime(input.mimeType);
  const headers: Record<string, string> = {
    "Content-Type": type?.mime ?? "application/octet-stream",
    "Content-Disposition": contentDisposition(dispositionFor(input.mimeType, input.download), input.canonicalName),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  const length = upstream.headers.get("content-length");
  if (length) headers["Content-Length"] = length;
  return new NextResponse(upstream.body, { status: 200, headers });
}
