import { createClient } from "@/lib/supabase/client";
import { finishFeedbackUploads, prepareFeedbackUploads } from "@/app/actions/feedback";
import { FEEDBACK_BUCKET } from "@/lib/feedback/feedback";

/**
 * Send screenshots of a ticket (commentId null) or of a comment: prepare
 * (access + signed URLs) -> the browser uploads straight to Storage, so
 * Vercel's 4.5 MB body limit does not apply -> finish (bytes checked, rows
 * recorded). Returns how many did not make it.
 */
export async function uploadFeedbackImages(
  ticketId: string,
  commentId: string | null,
  images: File[],
): Promise<{ failed: number }> {
  if (images.length === 0) return { failed: 0 };
  const prepared = await prepareFeedbackUploads({
    ticketId,
    commentId,
    files: images.map((f) => ({ name: f.name, size: f.size, type: f.type })),
  });
  if (!prepared.uploads) return { failed: images.length };

  const storage = createClient().storage.from(FEEDBACK_BUCKET);
  const results = await Promise.all(
    prepared.uploads.map(async (u, i) => {
      const { error } = await storage.uploadToSignedUrl(u.path, u.token, images[i], { contentType: u.contentType });
      if (error) console.error("[feedback-upload]", error);
      return error ? null : u;
    }),
  );
  const uploaded = results.filter((u) => u !== null);
  if (uploaded.length === 0) return { failed: images.length };
  const { saved } = await finishFeedbackUploads({
    ticketId,
    commentId,
    files: uploaded.map((u) => ({ fileId: u.fileId, ext: u.ext, name: u.name })),
  });
  return { failed: images.length - saved };
}
