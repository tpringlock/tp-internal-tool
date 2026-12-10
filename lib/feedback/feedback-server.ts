import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Database,
  FeedbackAttachment,
  FeedbackComment,
  FeedbackTicket,
} from "@/lib/db/types";
import { hasUpdate } from "./feedback";

type Client = SupabaseClient<Database>;

export type TicketListRow = FeedbackTicket & {
  creator: { full_name: string } | null;
  assignee: { full_name: string } | null;
};

export const TICKET_LIST_SELECT =
  "*, creator:profiles!feedback_tickets_created_by_fkey ( full_name ), assignee:profiles!feedback_tickets_assignee_id_fkey ( full_name )";

export type ThreadItem = FeedbackComment & {
  author: { full_name: string } | null;
  attachments: FeedbackAttachment[];
};

export interface TicketDetail {
  ticket: TicketListRow;
  /** Screenshots sent with the ticket itself. */
  attachments: FeedbackAttachment[];
  thread: ThreadItem[];
  /** Names of the users in assign events (from / to). */
  names: Record<string, string>;
}

/**
 * One ticket with its screenshots and thread, through RLS: null when the
 * user may not see it (or it does not exist).
 */
export async function loadTicket(supabase: Client, id: string): Promise<TicketDetail | null> {
  const { data: ticket } = await supabase
    .from("feedback_tickets")
    .select(TICKET_LIST_SELECT)
    .eq("id", id)
    .maybeSingle<TicketListRow>();
  if (!ticket) return null;

  const [{ data: comments }, { data: files }] = await Promise.all([
    supabase
      .from("feedback_comments")
      .select("*, author:profiles!feedback_comments_author_id_fkey ( full_name )")
      .eq("ticket_id", id)
      .order("created_at", { ascending: true })
      .returns<(FeedbackComment & { author: { full_name: string } | null })[]>(),
    supabase
      .from("feedback_attachments")
      .select("*")
      .eq("ticket_id", id)
      .order("created_at", { ascending: true }),
  ]);

  const byComment = new Map<string, FeedbackAttachment[]>();
  for (const f of files ?? []) {
    const key = f.comment_id ?? "";
    byComment.set(key, [...(byComment.get(key) ?? []), f]);
  }

  // Names for "giao cho …" events (profiles are readable by every active user).
  const ids = new Set<string>();
  for (const c of comments ?? []) {
    if (c.kind !== "assign") continue;
    for (const k of ["from", "to"] as const) {
      const v = c.meta?.[k];
      if (typeof v === "string") ids.add(v);
    }
  }
  const names: Record<string, string> = {};
  if (ids.size) {
    const { data: people } = await supabase.from("profiles").select("id, full_name").in("id", [...ids]);
    for (const p of people ?? []) names[p.id] = p.full_name;
  }

  return {
    ticket,
    attachments: byComment.get("") ?? [],
    thread: (comments ?? []).map((c) => ({ ...c, attachments: byComment.get(c.id) ?? [] })),
    names,
  };
}

/**
 * Whether the user has a ticket of their own with a comment or event they
 * have not seen (the dot on the header button). Tolerates a database without
 * 0054: no dot.
 */
export async function hasFeedbackUpdates(supabase: Client, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("feedback_tickets")
    .select("last_activity_at, creator_seen_at")
    .eq("created_by", userId)
    .order("last_activity_at", { ascending: false })
    .limit(50);
  if (error) return false;
  return (data ?? []).some(hasUpdate);
}

/** Tickets still marked "Mới" (admin menu count). Null when it cannot be read. */
export async function countNewTickets(supabase: Client): Promise<number | null> {
  const { count, error } = await supabase
    .from("feedback_tickets")
    .select("id", { count: "exact", head: true })
    .eq("status", "new");
  return error ? null : (count ?? 0);
}
