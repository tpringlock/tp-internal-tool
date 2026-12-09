import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { isPreviewBot } from "./share-bots";
import { shareLogTarget, type ResolvedShare } from "./share-resolve";

/**
 * Log an anonymous visitor opening a share page (`<kind>.opened`), unless the
 * visitor is a link-preview crawler (Zalo, Facebook, …) reading the title and
 * picture. Service role: there is no session.
 */
export async function logShareOpened(share: ResolvedShare, via: "short" | "token"): Promise<void> {
  const hdrs = await headers();
  if (isPreviewBot(hdrs.get("user-agent"))) return;
  const target = shareLogTarget(share);
  await logActivity(createAdminClient(), {
    action: `${target.prefix}.opened`,
    entityType: target.entityType,
    entityId: target.entityId,
    actorUserId: null,
    ip: hdrs.get("x-forwarded-for"),
    metadata: { short_code: share.code, via },
  });
}
