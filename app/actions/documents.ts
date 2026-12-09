"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, requireUser } from "@/lib/auth/dal";
import { canManageContent } from "@/lib/auth/roles";
import { logActivity } from "@/lib/activity";
import { buildCanonicalName, buildStoragePath } from "@/lib/documents/naming";
import { generateProjectCode } from "@/lib/projects/code";
import { DOC_TYPES } from "@/lib/documents/constants";
import {
  DOCUMENT_EXTENSIONS_LABEL,
  SIGNATURE_BYTES,
  checkDocumentFile,
  fileTypeByName,
} from "@/lib/documents/file-types";
import type { DocType } from "@/lib/db/types";
import type { FormState } from "@/app/actions/auth";
import { storageError, userError } from "@/lib/errors/user-error-server";

const STORAGE_BUCKET = "documents";
const DOC_TYPE_VALUES = new Set(DOC_TYPES.map((t) => t.value));
/** Postgres unique-violation error code. */
const UNIQUE_VIOLATION = "23505";
/** Sentinel project_id posted by the upload form's "create new project" option. */
const NEW_PROJECT = "__new__";

interface ProjectForUpload {
  id: string;
  name: string;
  clients: { name: string } | null;
}

/** Where the browser sends the file (signed upload URL of the private bucket). */
export interface DocumentUploadTicket {
  projectId: string;
  fileId: string;
  extension: string;
  path: string;
  token: string;
  contentType: string;
}

export type PrepareUploadResult = FormState & { ticket?: DocumentUploadTicket };

/** Message for a failed file check (extension, size, first bytes). */
async function fileCheckError(reason: "type" | "content" | "size" | "empty"): Promise<string> {
  const t = await getTranslations("Documents");
  switch (reason) {
    case "type":
      return t("errFileType", { types: DOCUMENT_EXTENSIONS_LABEL });
    case "content":
      return t("errFileContent");
    case "size":
      return t("errFileSize");
    case "empty":
      return t("errFileChoose");
  }
}

/**
 * Upload, step 1 (C1): check the form and the file's name and size, create
 * the project when "new project" was chosen, and mint a signed upload URL for
 * `projectId/fileId.<ext>`. The browser then sends the file straight to
 * Storage (no Vercel body limit); finishDocumentUpload checks the bytes and
 * records the document.
 */
export async function prepareDocumentUpload(_prev: FormState, formData: FormData): Promise<PrepareUploadResult> {
  const user = await requireUser();
  const t = await getTranslations("Documents");

  let projectId = String(formData.get("project_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  const newProjectName = String(formData.get("new_project_name") ?? "").trim();
  const docType = String(formData.get("doc_type") ?? "") as DocType;
  const signed = formData.get("signed") === "on" || formData.get("signed") === "true";
  const fileName = String(formData.get("file_name") ?? "");
  const fileSize = Number(formData.get("file_size") ?? 0);

  const creatingProject = projectId === NEW_PROJECT;

  const fieldErrors: Record<string, string[]> = {};
  if (creatingProject) {
    // Only content managers may create a project on the fly during upload.
    if (!canManageContent(user.profile.role) || !clientId) {
      fieldErrors.project_id = [t("errProject")];
    } else if (!newProjectName || newProjectName.length > 120) {
      fieldErrors.new_project_name = [t("errProjectName")];
    }
  } else if (!projectId) {
    fieldErrors.project_id = [t("errProject")];
  }
  if (!DOC_TYPE_VALUES.has(docType)) fieldErrors.doc_type = [t("errDocType")];
  if (!signed) {
    fieldErrors.signed = [t("errSigned")];
  }
  const check = fileName ? checkDocumentFile(fileName, Number.isFinite(fileSize) ? fileSize : 0) : null;
  if (!check) fieldErrors.file = [t("errFileChoose")];
  else if (!check.ok) fieldErrors.file = [await fileCheckError(check.reason)];

  if (Object.keys(fieldErrors).length > 0 || !check?.ok) {
    return { fieldErrors };
  }

  const supabase = await createClient();

  if (creatingProject) {
    // Code is auto-derived from the name; retry with a numeric suffix on
    // collisions. RLS also enforces the content-manager check done above.
    let createdId: string | null = null;
    for (let attempt = 0; attempt < 5 && !createdId; attempt++) {
      const code = generateProjectCode(newProjectName, attempt);
      const { data: created, error: createError } = await supabase
        .from("projects")
        .insert({
          name: newProjectName,
          code,
          client_id: clientId,
          status: "active",
          created_by: user.id,
        })
        .select("id")
        .single();
      if (created) {
        createdId = created.id;
        await logActivity(supabase, {
          action: "project.created",
          entityType: "project",
          entityId: created.id,
          metadata: { code, via: "document_upload" },
        });
      } else if (createError?.code !== UNIQUE_VIOLATION) {
        return { error: createError ? await userError(createError) : t("errSaveFailed") };
      }
    }
    if (!createdId) {
      return { fieldErrors: { new_project_name: [t("errProjectName")] } };
    }
    projectId = createdId;
    revalidatePath("/admin/projects");
    revalidatePath("/documents", "layout");
  }

  // RLS: this returns the project only if the user is an admin or a member,
  // so it doubles as the upload permission check.
  const { data: project } = await supabase.from("projects").select("id").eq("id", projectId).maybeSingle();
  if (!project) {
    return { error: t("errNoProjectAccess") };
  }

  // Signed upload URL with the service role (the bucket is private and has no
  // authenticated policies), only after the access check above.
  const fileId = crypto.randomUUID();
  const path = buildStoragePath(projectId, fileId, check.type.ext);
  const { data, error } = await createAdminClient().storage.from(STORAGE_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    return { error: await storageError(error, t("errUploadFailed")) };
  }
  return {
    ticket: {
      projectId,
      fileId,
      extension: check.type.ext,
      path: data.path,
      token: data.token,
      contentType: check.type.mime,
    },
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** First bytes and real size of an uploaded object; null when it is not there. */
async function readUploadedHead(
  admin: ReturnType<typeof createAdminClient>,
  projectId: string,
  fileName: string,
): Promise<{ head: Uint8Array; size: number } | null> {
  const { data: listed } = await admin.storage.from(STORAGE_BUCKET).list(projectId, { search: fileName, limit: 10 });
  const object = listed?.find((o) => o.name === fileName);
  const size = Number((object?.metadata as { size?: number } | null)?.size ?? 0);
  if (!object || !size) return null;
  const { data: signed } = await admin.storage.from(STORAGE_BUCKET).createSignedUrl(`${projectId}/${fileName}`, 60);
  if (!signed) return null;
  const res = await fetch(signed.signedUrl, { headers: { Range: `bytes=0-${SIGNATURE_BYTES - 1}` } });
  if (!res.ok) return null;
  const head = new Uint8Array(await res.arrayBuffer()).subarray(0, SIGNATURE_BYTES);
  return { head, size };
}

/**
 * Upload, step 2 (C1): the file is in Storage. Check access again, read back
 * its first bytes and real size, and record the document (RLS). A file that
 * fails the checks, or whose row cannot be saved, is deleted from Storage.
 */
export async function finishDocumentUpload(input: {
  projectId: string;
  fileId: string;
  extension: string;
  docType: string;
  signed: boolean;
}): Promise<FormState & { id?: string }> {
  const user = await requireUser();
  const t = await getTranslations("Documents");

  const docType = input.docType as DocType;
  const type = fileTypeByName(`x.${input.extension}`);
  if (!UUID_RE.test(input.projectId) || !UUID_RE.test(input.fileId) || !type || !DOC_TYPE_VALUES.has(docType)) {
    return { error: t("errUploadFailed") };
  }
  if (!input.signed) return { fieldErrors: { signed: [t("errSigned")] } };

  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, name, clients(name)")
    .eq("id", input.projectId)
    .single<ProjectForUpload>();
  if (!project) return { error: t("errNoProjectAccess") };

  const admin = createAdminClient();
  const objectName = `${input.fileId}.${type.ext}`;
  const storagePath = buildStoragePath(input.projectId, input.fileId, type.ext);
  const remove = () => admin.storage.from(STORAGE_BUCKET).remove([storagePath]);

  const uploaded = await readUploadedHead(admin, input.projectId, objectName);
  if (!uploaded) return { error: t("errUploadFailed") };
  const check = checkDocumentFile(objectName, uploaded.size, uploaded.head);
  if (!check.ok) {
    await remove();
    return { fieldErrors: { file: [await fileCheckError(check.reason)] } };
  }

  const canonicalName = buildCanonicalName({
    clientName: project.clients?.name ?? "Client",
    projectName: project.name,
    docType,
    date: new Date(),
    disambiguator: input.fileId.slice(0, 4),
    extension: type.ext,
  });

  const { data: inserted, error: insertError } = await supabase
    .from("documents")
    .insert({
      project_id: input.projectId,
      doc_type: docType,
      canonical_name: canonicalName,
      storage_path: storagePath,
      mime_type: type.mime,
      file_size: uploaded.size,
      signed_attested: true,
      uploaded_by: user.id,
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    // A second finish for the same file hits the unique storage_path: keep the file.
    if (insertError?.code !== UNIQUE_VIOLATION) await remove();
    return { error: insertError ? await userError(insertError) : t("errSaveFailed") };
  }

  await logActivity(supabase, {
    action: "document.uploaded",
    entityType: "document",
    entityId: inserted.id,
    metadata: {
      project_id: input.projectId,
      doc_type: docType,
      canonical_name: canonicalName,
      mime_type: type.mime,
      file_size: uploaded.size,
    },
  });

  revalidatePath("/documents", "layout");
  return { id: inserted.id };
}

/**
 * Delete a document: the row (RLS policy documents_delete_admin, share links
 * cascade away with it) and then the PDF in storage. Admin-only.
 */
export async function deleteDocument(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();

  const id = String(formData.get("id"));
  const supabase = await createClient();
  // select() returns the removed row — both to confirm RLS didn't silently
  // filter the delete and to learn the storage path for cleanup.
  const { data, error } = await supabase
    .from("documents")
    .delete()
    .eq("id", id)
    .select("id, project_id, storage_path, canonical_name");

  const t = await getTranslations("Admin");
  if (error) return { error: await userError(error) };
  const doc = data?.[0];
  if (!doc) return { error: t("documentNotFound") };

  // Row is gone; remove the file with the service role (private bucket). A
  // failure here leaves an orphaned file, which is preferable to a dangling row.
  await createAdminClient().storage.from(STORAGE_BUCKET).remove([doc.storage_path]);

  await logActivity(supabase, {
    action: "document.deleted",
    entityType: "document",
    entityId: id,
    metadata: { project_id: doc.project_id, canonical_name: doc.canonical_name },
  });
  revalidatePath(`/admin/projects/${doc.project_id}`);
  revalidatePath("/documents", "layout");
  return { success: t("documentDeleted", { name: doc.canonical_name }) };
}
