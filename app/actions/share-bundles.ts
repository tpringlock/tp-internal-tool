"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/dal";
import { logActivity } from "@/lib/activity";
import { shareBundleCreateSchema, translateFieldErrors } from "@/lib/validation";
import { bundleErrorKey } from "@/lib/documents/share-bundles";
import { shortShareUrl } from "@/lib/documents/share-code";
import { requestOrigin } from "@/lib/site-url";
import { isUuid } from "@/lib/utils";
import type { FormState } from "@/app/actions/auth";

export type ShareBundleState = FormState & { url?: string };

/**
 * C6: share the selected files in one short link. Who may share which file,
 * and that every file is of one zone + partner, is checked by
 * share_bundle_create (0053, security definer) for each file; this action
 * only validates the form.
 */
export async function createShareBundle(_prev: ShareBundleState, formData: FormData): Promise<ShareBundleState> {
  await requireUser();
  const parsed = shareBundleCreateSchema.safeParse({
    name: formData.get("name") ?? "",
    days: formData.get("days"),
    document_ids: formData.getAll("document_ids").map(String),
  });
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }
  const { name, days, document_ids } = parsed.data;
  const t = await getTranslations("ShareBundles");

  const supabase = await createClient();
  const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  const { data, error } = await supabase.rpc("share_bundle_create", {
    p_name: name,
    p_expires_at: expiresAt,
    p_document_ids: document_ids,
  });
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) return { error: t(bundleErrorKey(error?.code)) };

  await logActivity(supabase, {
    action: "share_bundle.created",
    entityType: "share_bundle",
    entityId: row.id,
    metadata: { short_code: row.short_code, days, files: document_ids.length },
  });

  revalidatePath("/documents", "layout");
  revalidatePath("/admin/shares");
  return { success: t("created"), url: shortShareUrl(await requestOrigin(), row.short_code) };
}

/** Revoke a bundle. RLS (0053) lets only an admin or its creator do it; the trigger keeps it revoked. */
export async function revokeShareBundle(formData: FormData): Promise<void> {
  await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return;

  const supabase = await createClient();
  const { data } = await supabase
    .from("share_bundles")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .is("revoked_at", null)
    .select("id");
  if (!data?.length) return;

  await logActivity(supabase, {
    action: "share_bundle.revoked",
    entityType: "share_bundle",
    entityId: id,
  });

  revalidatePath("/documents", "layout");
  revalidatePath("/admin/shares");
}
