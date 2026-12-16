import { describe, expect, it } from "vitest";
import { groupActivity } from "./activity-groups";

const row = (id: number, action: string, at: string, actor: string | null = null) => ({
  id,
  action,
  created_at: at,
  actor: actor ? { full_name: actor } : null,
});

describe("groupActivity", () => {
  it("merges consecutive identical actions by the same person, newest first", () => {
    const g = groupActivity([
      row(5, "share.viewed", "2026-12-16T05:00:00Z"),
      row(4, "share.viewed", "2026-12-16T04:00:00Z"),
      row(3, "share.viewed", "2026-12-15T04:00:00Z"),
      row(2, "share.created", "2026-12-15T03:00:00Z", "An"),
      row(1, "document.uploaded", "2026-12-15T02:00:00Z", "An"),
    ]);
    expect(g.map((x) => [x.action, x.count, x.latest, x.earliest])).toEqual([
      ["share.viewed", 3, "2026-12-16T05:00:00Z", "2026-12-15T04:00:00Z"],
      ["share.created", 1, "2026-12-15T03:00:00Z", "2026-12-15T03:00:00Z"],
      ["document.uploaded", 1, "2026-12-15T02:00:00Z", "2026-12-15T02:00:00Z"],
    ]);
  });

  it("keeps the same action by different people apart", () => {
    const g = groupActivity([
      row(3, "document.downloaded", "2026-12-16T05:00:00Z", "An"),
      row(2, "document.downloaded", "2026-12-16T04:00:00Z", "Bình"),
      row(1, "document.downloaded", "2026-12-16T03:00:00Z", "An"),
    ]);
    expect(g.map((x) => x.count)).toEqual([1, 1, 1]);
  });
});
