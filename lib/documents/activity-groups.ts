/**
 * Compact a document's activity log for the detail page: consecutive entries
 * with the same action by the same person (e.g. a customer opening a share
 * link 30 times) become one row with a count and a time range.
 */
export interface ActivityEntry {
  id: number | string;
  action: string;
  created_at: string;
  actor: { full_name: string } | null;
}

export interface ActivityGroup {
  key: string;
  action: string;
  actor: string | null;
  count: number;
  /** Newest entry of the group (the list is newest first). */
  latest: string;
  /** Oldest entry of the group; equals `latest` when count is 1. */
  earliest: string;
}

/** Rows shown before "Xem thêm". */
export const ACTIVITY_VISIBLE = 5;

export function groupActivity(entries: ActivityEntry[]): ActivityGroup[] {
  const groups: ActivityGroup[] = [];
  for (const e of entries) {
    const actor = e.actor?.full_name ?? null;
    const last = groups.at(-1);
    if (last && last.action === e.action && last.actor === actor) {
      last.count += 1;
      last.earliest = e.created_at;
      continue;
    }
    groups.push({ key: String(e.id), action: e.action, actor, count: 1, latest: e.created_at, earliest: e.created_at });
  }
  return groups;
}
