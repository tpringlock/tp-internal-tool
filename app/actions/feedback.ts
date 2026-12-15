"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, requireUser } from "@/lib/auth/dal";
import { logActivity } from "@/lib/activity";
import {
  feedbackCommentSchema,
  feedbackCreateSchema,
  feedbackImagesSchema,
  translateFieldErrors,
} from "@/lib/validation";
import {
  FEEDBACK_BUCKET,
  IMAGE_SIGNATURE_BYTES,
  MAX_IMAGES,
  checkImage,
  checkUploadedImage,
  cleanContext,
  feedbackErrorKey,
  feedbackStoragePath,
  imageExtension,
  imageFileName,
  isFeedbackStatus,
  mimeByExtension,
  safePagePath,
} from "@/lib/feedback/feedback";
import { isUuid } from "@/lib/utils";
import type { FormState } from "@/app/actions/auth";

function revalidateTicket(id: string) {
  revalidatePath(`/feedback/${id}`);
  revalidatePath("/feedback");
  revalidatePath("/admin/feedback");
}

export type CreateFeedbackResult = FormState & { id?: string; number?: number };

/**
 * F1: send a ticket. Any active user, as themselves (RLS 0054). Screenshots
 * follow through prepareFeedbackUploads / finishFeedbackUploads once the
 * ticket exists.
 */
export async function createFeedback(input: {
  kind: string;
  title: string;
  description: string;
  module: string;
  page: string | null;
  context: unknown;
}): Promise<CreateFeedbackResult> {
  const user = await requireUser();
  const parsed = feedbackCreateSchema.safeParse({
    kind: input.kind,
    title: input.title ?? "",
    description: input.description ?? "",
    module: input.module,
  });
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }
  const t = await getTranslations("Feedback");

  // Which build the sender was on, to match the report with the code.
  const context: Record<string, string> = { ...cleanContext(input.context) };
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (sha) context.version = sha.slice(0, 7);
  if (process.env.VERCEL_ENV) context.env = process.env.VERCEL_ENV;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("feedback_tickets")
    .insert({
      ...parsed.data,
      page_url: safePagePath(input.page),
      context,
      created_by: user.id,
    })
    .select("id, number")
    .single();
  if (error || !data) return { error: t(feedbackErrorKey(error?.code)) };

  await logActivity(supabase, {
    action: "feedback.created",
    entityType: "feedback_ticket",
    entityId: data.id,
    metadata: { number: data.number, kind: parsed.data.kind, module: parsed.data.module },
  });
  revalidateTicket(data.id);
  revalidatePath("/admin", "layout");
  return { id: data.id, number: data.number };
}

export type CommentFeedbackResult = FormState & { id?: string };

/** Comment on a ticket: its creator, handler or an admin (RLS). */
export async function commentFeedback(input: { ticketId: string; body: string }): Promise<CommentFeedbackResult> {
  const user = await requireUser();
  const parsed = feedbackCommentSchema.safeParse({ ticket_id: input.ticketId, body: input.body ?? "" });
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }
  const t = await getTranslations("Feedback");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("feedback_comments")
    .insert({ ticket_id: parsed.data.ticket_id, author_id: user.id, body: parsed.data.body })
    .select("id")
    .single();
  if (error || !data) return { error: t(feedbackErrorKey(error?.code)) };

  await logActivity(supabase, {
    action: "feedback.commented",
    entityType: "feedback_ticket",
    entityId: parsed.data.ticket_id,
  });
  revalidateTicket(parsed.data.ticket_id);
  return { id: data.id };
}

export interface FeedbackUploadTicket {
  fileId: string;
  ext: string;
  name: string;
  path: string;
  token: string;
  contentType: string;
}

type Target = { ticketId: string; commentId: string | null };

/**
 * May the user add screenshots here? To the ticket itself: only its creator.
 * To a comment: only its author. Returns how many more fit (MAX_IMAGES each).
 */
async function roomFor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  target: Target,
): Promise<number | null> {
  if (!isUuid(target.ticketId) || (target.commentId !== null && !isUuid(target.commentId))) return null;
  const { data: ticket } = await supabase
    .from("feedback_tickets")
    .select("id, created_by")
    .eq("id", target.ticketId)
    .maybeSingle();
  if (!ticket) return null;
  if (target.commentId === null) {
    if (ticket.created_by !== userId) return null;
  } else {
    const { data: comment } = await supabase
      .from("feedback_comments")
      .select("id")
      .eq("id", target.commentId)
      .eq("ticket_id", target.ticketId)
      .eq("author_id", userId)
      .eq("kind", "comment")
      .maybeSingle();
    if (!comment) return null;
  }
  let q = supabase
    .from("feedback_attachments")
    .select("id", { count: "exact", head: true })
    .eq("ticket_id", target.ticketId);
  q = target.commentId === null ? q.is("comment_id", null) : q.eq("comment_id", target.commentId);
  const { count } = await q;
  return Math.max(0, MAX_IMAGES - (count ?? 0));
}

/**
 * Screenshots, step 1: check access and the announced files, then hand out
 * signed upload URLs of the private `feedback` bucket (service role, only
 * after the check). The browser sends the files straight to Storage.
 */
export async function prepareFeedbackUploads(input: {
  ticketId: string;
  commentId: string | null;
  files: { name: string; size: number; type: string }[];
}): Promise<{ uploads?: FeedbackUploadTicket[]; error?: string }> {
  const user = await requireUser();
  const t = await getTranslations("Feedback");
  const files = feedbackImagesSchema.safeParse(input.files);
  if (!files.success || files.data.length === 0) return { error: t("errImages", { max: MAX_IMAGES }) };

  const supabase = await createClient();
  const room = await roomFor(supabase, user.id, { ticketId: input.ticketId, commentId: input.commentId });
  if (room === null) return { error: t("errNotAllowed") };
  if (files.data.length > room) return { error: t("errImages", { max: MAX_IMAGES }) };

  const admin = createAdminClient();
  const uploads: FeedbackUploadTicket[] = [];
  for (const [i, f] of files.data.entries()) {
    const check = checkImage(f);
    if (!check.ok) return { error: t(check.reason === "size" ? "errImageSize" : "errImageType") };
    const fileId = crypto.randomUUID();
    const ext = imageExtension(check.mime);
    const path = feedbackStoragePath(input.ticketId, fileId, ext);
    const { data, error } = await admin.storage.from(FEEDBACK_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return { error: t("errUploadFailed") };
    uploads.push({
      fileId,
      ext,
      name: imageFileName(f.name, check.mime, i),
      path: data.path,
      token: data.token,
      contentType: check.mime,
    });
  }
  return { uploads };
}

/** First bytes and real size of an uploaded screenshot; null when it is not there. */
async function readHead(
  admin: ReturnType<typeof createAdminClient>,
  ticketId: string,
  objectName: string,
): Promise<{ head: Uint8Array; size: number } | null> {
  const { data: listed } = await admin.storage.from(FEEDBACK_BUCKET).list(ticketId, { search: objectName, limit: 10 });
  const object = listed?.find((o) => o.name === objectName);
  const size = Number((object?.metadata as { size?: number } | null)?.size ?? 0);
  if (!object || !size) return null;
  const { data: signed } = await admin.storage.from(FEEDBACK_BUCKET).createSignedUrl(`${ticketId}/${objectName}`, 60);
  if (!signed) return null;
  const res = await fetch(signed.signedUrl, { headers: { Range: `bytes=0-${IMAGE_SIGNATURE_BYTES - 1}` } });
  if (!res.ok) return null;
  return { head: new Uint8Array(await res.arrayBuffer()).subarray(0, IMAGE_SIGNATURE_BYTES), size };
}

/**
 * Screenshots, step 2: the files are in Storage. Check access again, read
 * back each file's first bytes and size, and record it (RLS). A file that
 * fails, or whose row cannot be saved, is deleted from Storage.
 */
export async function finishFeedbackUploads(input: {
  ticketId: string;
  commentId: string | null;
  files: { fileId: string; ext: string; name: string }[];
}): Promise<{ saved: number; failed: number }> {
  const user = await requireUser();
  const files = Array.isArray(input.files) ? input.files.slice(0, MAX_IMAGES) : [];
  const supabase = await createClient();
  let room = await roomFor(supabase, user.id, { ticketId: input.ticketId, commentId: input.commentId });
  if (room === null) return { saved: 0, failed: files.length };

  const admin = createAdminClient();
  let saved = 0;
  for (const f of files) {
    if (!isUuid(f.fileId) || !mimeByExtension(f.ext)) continue;
    const objectName = `${f.fileId}.${f.ext}`;
    const path = feedbackStoragePath(input.ticketId, f.fileId, f.ext);
    const remove = () => admin.storage.from(FEEDBACK_BUCKET).remove([path]);
    const uploaded = await readHead(admin, input.ticketId, objectName);
    if (!uploaded) continue;
    const check = checkUploadedImage(f.ext, uploaded.size, uploaded.head);
    if (!check.ok || room <= 0) {
      await remove();
      continue;
    }
    const { error } = await supabase.from("feedback_attachments").insert({
      ticket_id: input.ticketId,
      comment_id: input.commentId,
      storage_path: path,
      file_name: imageFileName(f.name, check.mime, saved),
      mime_type: check.mime,
      file_size: uploaded.size,
      uploaded_by: user.id,
    });
    if (error) {
      await remove();
      continue;
    }
    saved += 1;
    room -= 1;
  }
  if (saved) revalidateTicket(input.ticketId);
  return { saved, failed: files.length - saved };
}

/** Change the status: the handler or an admin (trigger feedback_tickets_guard). */
export async function setFeedbackStatus(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  const t = await getTranslations("Feedback");
  if (!isUuid(id) || !isFeedbackStatus(status)) return { error: t("errSaveFailed") };

  const supabase = await createClient();
  const { data: before } = await supabase.from("feedback_tickets").select("status").eq("id", id).maybeSingle();
  if (!before) return { error: t("errNotAllowed") };
  if (before.status === status) return {};
  const { data, error } = await supabase.from("feedback_tickets").update({ status }).eq("id", id).select("id");
  if (error || !data?.length) return { error: t(feedbackErrorKey(error?.code ?? "42501")) };

  await logActivity(supabase, {
    action: "feedback.status_changed",
    entityType: "feedback_ticket",
    entityId: id,
    metadata: { from: before.status, to: status },
  });
  revalidateTicket(id);
  revalidatePath("/admin", "layout");
  return { success: t("statusSaved") };
}

/** Set or clear the handler: admins only (RLS + trigger). Any active account may handle a ticket. */
export async function assignFeedback(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const raw = String(formData.get("assignee_id") ?? "");
  const t = await getTranslations("Feedback");
  if (!isUuid(id) || (raw !== "" && !isUuid(raw))) return { error: t("errSaveFailed") };
  const assignee = raw === "" ? null : raw;

  const supabase = await createClient();
  if (assignee) {
    const { data: person } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", assignee)
      .eq("is_active", true)
      .maybeSingle();
    if (!person) return { error: t("errAssignee") };
  }
  const { data, error } = await supabase
    .from("feedback_tickets")
    .update({ assignee_id: assignee })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return { error: t(feedbackErrorKey(error?.code ?? "42501")) };

  await logActivity(supabase, {
    action: "feedback.assigned",
    entityType: "feedback_ticket",
    entityId: id,
    metadata: { assignee_id: assignee },
  });
  revalidateTicket(id);
  return { success: t("assigneeSaved") };
}

/** Delete a ticket (spam, duplicate): admins only. Its thread and screenshots go with it. */
export async function deleteFeedback(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return;

  const supabase = await createClient();
  const { data: files } = await supabase.from("feedback_attachments").select("storage_path").eq("ticket_id", id);
  const { data: deleted } = await supabase
    .from("feedback_tickets")
    .delete()
    .eq("id", id)
    .select("id, number");
  if (!deleted?.length) return;

  const paths = (files ?? []).map((f) => f.storage_path);
  if (paths.length) await createAdminClient().storage.from(FEEDBACK_BUCKET).remove(paths);

  await logActivity(supabase, {
    action: "feedback.deleted",
    entityType: "feedback_ticket",
    entityId: id,
    metadata: { number: deleted[0].number, files: paths.length },
  });
  revalidatePath("/feedback");
  revalidatePath("/admin/feedback");
  revalidatePath("/admin", "layout");
  redirect("/admin/feedback");
}

/** The creator opened the ticket: clear its "Có cập nhật" dot (trigger sets the time). */
export async function markFeedbackSeen(ticketId: string): Promise<void> {
  const user = await requireUser();
  if (!isUuid(ticketId)) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("feedback_tickets")
    .update({ creator_seen_at: new Date().toISOString() })
    .eq("id", ticketId)
    .eq("created_by", user.id)
    .select("id");
  if (data?.length) {
    revalidatePath("/feedback");
    // The header dot lives in the app layout.
    revalidatePath("/", "layout");
  }
}
