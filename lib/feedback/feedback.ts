/**
 * F1 feedback / bug report tickets (0054): constants and pure helpers shared
 * by the send dialog, the ticket pages and the server actions. Client-safe.
 *
 * Who may do what is enforced by RLS + the feedback_tickets_guard trigger;
 * the helpers here only decide which controls to show.
 */
import type { FeedbackKind, FeedbackModule, FeedbackStatus, FeedbackTicket, UserRole } from "@/lib/db/types";

export const FEEDBACK_KINDS = ["bug", "idea", "feature"] as const satisfies readonly FeedbackKind[];
export const FEEDBACK_STATUSES = ["new", "in_progress", "done", "wont_do"] as const satisfies readonly FeedbackStatus[];
export const FEEDBACK_MODULES = [
  "documents",
  "academy",
  "billing",
  "partners",
  "admin",
  "other",
] as const satisfies readonly FeedbackModule[];

/** Statuses of a ticket still being worked on. */
export const OPEN_STATUSES: readonly FeedbackStatus[] = ["new", "in_progress"];

export const TITLE_MAX = 200;
export const TEXT_MAX = 5000;
export const PAGE_URL_MAX = 1000;
/** Screenshots per ticket and per comment. */
export const MAX_IMAGES = 3;
/** Same as the `feedback` bucket's file_size_limit (0054). */
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** Bytes read back from Storage to check the image type. */
export const IMAGE_SIGNATURE_BYTES = 16;
export const FEEDBACK_BUCKET = "feedback";

export function isFeedbackKind(v: unknown): v is FeedbackKind {
  return (FEEDBACK_KINDS as readonly unknown[]).includes(v);
}
export function isFeedbackStatus(v: unknown): v is FeedbackStatus {
  return (FEEDBACK_STATUSES as readonly unknown[]).includes(v);
}
export function isFeedbackModule(v: unknown): v is FeedbackModule {
  return (FEEDBACK_MODULES as readonly unknown[]).includes(v);
}
export function isOpenStatus(s: FeedbackStatus): boolean {
  return OPEN_STATUSES.includes(s);
}

/** Module a portal path belongs to, to preselect it in the send dialog. */
export function moduleForPath(pathname: string): FeedbackModule {
  const first = pathname.split(/[/?#]/).filter(Boolean)[0] ?? "";
  switch (first) {
    case "documents":
    case "academy":
    case "billing":
    case "partners":
    case "admin":
      return first;
    default:
      return "other";
  }
}

/**
 * The page a ticket was sent from, kept only as a path inside the portal
 * (starts with one "/", no scheme, host or control characters), so the
 * "open the page" link can never lead elsewhere. Null otherwise.
 */
export function safePagePath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return null;
  if (/[\u0000-\u001f\u007f\\]/.test(v)) return null;
  if (v.length > PAGE_URL_MAX) return null;
  return v;
}

export type ImageMime = "image/png" | "image/jpeg" | "image/webp";

const EXT_BY_MIME: Record<ImageMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export function isImageMime(v: unknown): v is ImageMime {
  return typeof v === "string" && v in EXT_BY_MIME;
}

export function imageExtension(mime: ImageMime): string {
  return EXT_BY_MIME[mime];
}

export function mimeByExtension(ext: string): ImageMime | null {
  const e = ext.toLowerCase();
  if (e === "png") return "image/png";
  if (e === "jpg" || e === "jpeg") return "image/jpeg";
  if (e === "webp") return "image/webp";
  return null;
}

/** Image type from the first bytes (PNG, JPEG, WebP); null for anything else. */
export function sniffImage(head: Uint8Array): ImageMime | null {
  const at = (i: number) => head[i];
  if (head.length >= 8 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a && at(6) === 0x1a && at(7) === 0x0a) {
    return "image/png";
  }
  if (head.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (head.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

export type ImageCheck = { ok: true; mime: ImageMime } | { ok: false; reason: "type" | "size" | "empty" };

/** Check a picked / pasted file before upload (declared type and size). */
export function checkImage(file: { type: string; size: number }): ImageCheck {
  if (!isImageMime(file.type)) return { ok: false, reason: "type" };
  if (file.size <= 0) return { ok: false, reason: "empty" };
  if (file.size > IMAGE_MAX_BYTES) return { ok: false, reason: "size" };
  return { ok: true, mime: file.type };
}

/** Check an uploaded object: real size and first bytes must match its extension. */
export function checkUploadedImage(ext: string, size: number, head: Uint8Array): ImageCheck {
  const declared = mimeByExtension(ext);
  if (!declared) return { ok: false, reason: "type" };
  if (size <= 0) return { ok: false, reason: "empty" };
  if (size > IMAGE_MAX_BYTES) return { ok: false, reason: "size" };
  if (sniffImage(head) !== declared) return { ok: false, reason: "type" };
  return { ok: true, mime: declared };
}

/** Storage path of a screenshot: <ticket>/<file id>.<ext>. */
export function feedbackStoragePath(ticketId: string, fileId: string, ext: string): string {
  return `${ticketId}/${fileId}.${ext}`;
}

/** File name kept for a screenshot: the picked name, or anh-chup-N for a pasted image. */
export function imageFileName(name: string | null | undefined, mime: ImageMime, index: number): string {
  const clean = (name ?? "").replace(/[\u0000-\u001f\u007f/\\]/g, "").trim();
  // Browsers name every pasted image "image.png"; number those instead.
  if (!clean || /^image\.(png|jpe?g|webp)$/i.test(clean)) return `anh-chup-${index + 1}.${imageExtension(mime)}`;
  return clean.slice(-255);
}

/** The creator has not seen the latest comment or event yet. */
export function hasUpdate(t: Pick<FeedbackTicket, "last_activity_at" | "creator_seen_at">): boolean {
  return Date.parse(t.last_activity_at) > Date.parse(t.creator_seen_at);
}

/** Who may change the status (trigger feedback_tickets_guard): admins and the handler. */
export function canChangeStatus(
  user: { id: string; role: UserRole },
  ticket: Pick<FeedbackTicket, "assignee_id">,
): boolean {
  return user.role === "admin" || ticket.assignee_id === user.id;
}

/** Error key for a failed write, from the Postgres error code. */
export function feedbackErrorKey(code: string | undefined): "errNotAllowed" | "errSaveFailed" {
  return code === "42501" ? "errNotAllowed" : "errSaveFailed";
}

/** Browser details sent with a ticket; only short strings are kept. */
export function cleanContext(input: unknown): Record<string, string> {
  if (!input || typeof input !== "object") return {};
  const out: Record<string, string> = {};
  for (const key of ["userAgent", "viewport", "screen", "language"] as const) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v === "string" && v.trim()) out[key] = v.trim().slice(0, 400);
  }
  return out;
}
