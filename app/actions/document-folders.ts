"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin, requireUser } from "@/lib/auth/dal";
import { logActivity } from "@/lib/activity";
import { folderCreateSchema, folderRenameSchema, translateFieldErrors } from "@/lib/validation";
import { isUuid } from "@/lib/utils";
import type { FormState } from "@/app/actions/auth";
import type { Database } from "@/lib/db/types";
import { userError } from "@/lib/errors/user-error-server";

/** Postgres error codes the folder writes can hit (0052). */
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";
const INSUFFICIENT_PRIVILEGE = "42501";

export type FolderFormState = FormState & { id?: string };

function revalidateDocuments() {
  // The sidebar and its counts live in the documents layout.
  revalidatePath("/documents", "layout");
}

/** Map a folder write error to a message. */
async function folderWriteError(error: { code?: string; message: string }): Promise<FormState> {
  const t = await getTranslations("DocFolders");
  if (error.code === UNIQUE_VIOLATION) return { fieldErrors: { name: [t("errNameTaken")] } };
  if (error.code === CHECK_VIOLATION) return { error: t("errTooDeep") };
  if (error.code === INSUFFICIENT_PRIVILEGE) return { error: t("errNoAccess") };
  return { error: await userError(error) };
}

/**
 * New folder, under a parent or at the top of a zone. Who may do it is decided
 * by RLS (document_folders_insert, 0052): the trigger copies zone / partner /
 * project from the parent, so the form's zone and partner only matter for a
 * top-level folder.
 */
export async function createDocumentFolder(_prev: FolderFormState, formData: FormData): Promise<FolderFormState> {
  const user = await requireUser();
  const parsed = folderCreateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }
  const { parent_id, zone, client_id, name } = parsed.data;
  const supabase = await createClient();
  const t = await getTranslations("DocFolders");

  // A top-level folder: zone (and partner) from the form. A subfolder: the
  // trigger overwrites zone / partner with the parent's; any value passes the
  // column checks until then.
  const insert: Database["public"]["Tables"]["document_folders"]["Insert"] = parent_id
    ? { parent_id, name, zone: "admin", created_by: user.id }
    : { name, zone: zone!, client_id: zone === "admin" ? null : client_id, created_by: user.id };
  const { data, error } = await supabase
    .from("document_folders")
    .insert(insert)
    .select("id, zone, client_id, project_id, parent_id")
    .single();
  if (error || !data) {
    // RLS refusals on insert come back as a policy violation.
    if (error && /row-level security/i.test(error.message)) return { error: t("errNoAccess") };
    return folderWriteError(error ?? { message: "insert failed" });
  }

  await logActivity(supabase, {
    action: "folder.created",
    entityType: "document_folder",
    entityId: data.id,
    metadata: { name, zone: data.zone, parent_id: data.parent_id, client_id: data.client_id, project_id: data.project_id },
  });
  revalidateDocuments();
  return { success: t("created", { name }), id: data.id };
}

/** Rename a folder (RLS: whoever may upload into it; a project root keeps the project's name). */
export async function renameDocumentFolder(_prev: FolderFormState, formData: FormData): Promise<FolderFormState> {
  await requireUser();
  const parsed = folderRenameSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }
  const { id, name } = parsed.data;
  const supabase = await createClient();
  const t = await getTranslations("DocFolders");

  const { data: before } = await supabase.from("document_folders").select("name").eq("id", id).maybeSingle();
  if (!before) return { error: t("errNotFound") };
  if (before.name === null) return { error: t("errProjectRoot") };

  const { data, error } = await supabase.from("document_folders").update({ name }).eq("id", id).select("id");
  if (error) return folderWriteError(error);
  // RLS filters the update silently when the user may only read the folder.
  if (!data || data.length === 0) return { error: t("errNoAccess") };

  await logActivity(supabase, {
    action: "folder.renamed",
    entityType: "document_folder",
    entityId: id,
    metadata: { from: before.name, to: name },
  });
  revalidateDocuments();
  return { success: t("renamed", { name }), id };
}

/** Delete an empty folder. Admin only (RLS too); refused while it holds folders or documents. */
export async function deleteDocumentFolder(_prev: FolderFormState, formData: FormData): Promise<FolderFormState> {
  await requireAdmin();
  const t = await getTranslations("DocFolders");
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return { error: t("errNotFound") };
  const supabase = await createClient();

  const { data: folder } = await supabase
    .from("document_folders")
    .select("id, name, parent_id, project_id, zone, client_id")
    .eq("id", id)
    .maybeSingle();
  if (!folder) return { error: t("errNotFound") };
  if (folder.project_id && !folder.parent_id) return { error: t("errProjectRoot") };

  const { data, error } = await supabase.from("document_folders").delete().eq("id", id).select("id");
  if (error) {
    if (error.code === FOREIGN_KEY_VIOLATION) return { error: t("errNotEmpty") };
    return { error: await userError(error) };
  }
  if (!data || data.length === 0) return { error: t("errNoAccess") };

  await logActivity(supabase, {
    action: "folder.deleted",
    entityType: "document_folder",
    entityId: id,
    metadata: { name: folder.name, zone: folder.zone, parent_id: folder.parent_id, client_id: folder.client_id },
  });
  revalidateDocuments();
  return { success: t("deleted", { name: folder.name ?? "" }), id: folder.parent_id ?? undefined };
}

/** Grant or withdraw the right to upload / create folders in the Hành chính zone. Admin only. */
export async function setAdminZoneUploader(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const t = await getTranslations("DocAccess");
  const userId = String(formData.get("user_id") ?? "");
  const grant = formData.get("grant") === "on";
  if (!isUuid(userId)) return { error: t("errUser") };
  const supabase = await createClient();

  const { data: profile } = await supabase.from("profiles").select("id, full_name").eq("id", userId).maybeSingle();
  if (!profile) return { error: t("errUser") };

  if (grant) {
    const { error } = await supabase
      .from("document_admin_uploaders")
      .upsert({ user_id: userId, granted_by: admin.id }, { onConflict: "user_id", ignoreDuplicates: true });
    if (error) return { error: await userError(error) };
  } else {
    const { error } = await supabase.from("document_admin_uploaders").delete().eq("user_id", userId);
    if (error) return { error: await userError(error) };
  }

  await logActivity(supabase, {
    action: grant ? "document_access.granted" : "document_access.revoked",
    entityType: "profile",
    entityId: userId,
    metadata: { zone: "admin", name: profile.full_name },
  });
  revalidatePath("/admin/document-access");
  revalidateDocuments();
  return { success: grant ? t("granted", { name: profile.full_name }) : t("revoked", { name: profile.full_name }) };
}
