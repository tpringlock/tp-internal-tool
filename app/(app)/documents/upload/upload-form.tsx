"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { finishDocumentUpload, prepareDocumentUpload } from "@/app/actions/documents";
import type { FormState } from "@/app/actions/auth";
import type { DocType } from "@/lib/db/types";
import { buildCanonicalName } from "@/lib/documents/naming";
import { DOC_TYPES } from "@/lib/documents/constants";
import {
  DOCUMENT_ACCEPT,
  DOCUMENT_EXTENSIONS_LABEL,
  checkDocumentFile,
  fileTypeByName,
} from "@/lib/documents/file-types";
import { createClient } from "@/lib/supabase/client";
import type { DocumentZone } from "@/lib/db/types";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { classifyStorageError } from "@/lib/errors/user-error";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { useFormStateToast } from "@/components/ui/toast";
import { useActionFailureMessage } from "@/components/ui/use-form-action";

/** A folder the user may upload into (C2), with what the picker and the name preview need. */
export interface UploadFolder {
  id: string;
  zone: DocumentZone;
  clientId: string | null;
  /** "Dự án › Nghiệm thu" */
  path: string;
  /** "Khách hàng · Việt Panel", "Hành chính" */
  place: string;
  /** Canonical name segments (namingSegments). */
  clientName: string;
  projectName: string;
}

const NEW_PROJECT = "__new__";
const STORAGE_BUCKET = "documents";

export function UploadForm({
  folders,
  defaultFolderId = "",
  customers,
  defaultClientId = "",
}: {
  folders: UploadFolder[];
  defaultFolderId?: string;
  /** Customers for "create a new project" (content managers only). */
  customers?: { id: string; name: string }[];
  defaultClientId?: string;
}) {
  const t = useTranslations("Documents");
  const dt = useTranslations("DocTypes");
  const router = useRouter();
  const failureMessage = useActionFailureMessage();
  const [state, setState] = useState<FormState>({});
  const [pending, setPending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  useFormStateToast(state);

  const canCreateProject = Boolean(customers);
  const options = useMemo<ComboboxOption[]>(
    () => [
      ...(canCreateProject ? [{ value: NEW_PROJECT, label: t("createNewProject") }] : []),
      ...folders.map((f) => ({ value: f.id, label: f.path, description: f.place, keywords: [f.place] })),
    ],
    [folders, canCreateProject, t],
  );

  const [folderId, setFolderId] = useState(defaultFolderId);
  const [clientId, setClientId] = useState(defaultClientId);
  const [docType, setDocType] = useState<DocType | "">("");
  const [newProjectName, setNewProjectName] = useState("");
  // Checked on selection (extension and size); the server checks the bytes
  // again once the file is in Storage.
  const [fileError, setFileError] = useState<string | null>(null);

  const selectedFolder = folders.find((f) => f.id === folderId);
  const creatingProject = folderId === NEW_PROJECT;

  const previewProjectName = creatingProject ? newProjectName.trim() : selectedFolder?.projectName;
  const previewClientName = creatingProject
    ? customers?.find((c) => c.id === clientId)?.name
    : selectedFolder?.clientName;

  const preview =
    previewClientName && previewProjectName && docType
      ? buildCanonicalName({
          clientName: previewClientName,
          projectName: previewProjectName,
          docType,
          date: new Date(),
          disambiguator: "xxxx",
          extension: file ? fileTypeByName(file.name)?.ext : undefined,
        })
      : null;

  /**
   * C1: prepare (checks, signed URL) -> the browser sends the file straight
   * to Storage -> finish (bytes checked, document recorded) -> open it.
   */
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    fd.delete("file");
    fd.set("file_name", file?.name ?? "");
    fd.set("file_size", String(file?.size ?? 0));
    setState({});
    setPending(true);
    let done = false;
    try {
      const prepared = await prepareDocumentUpload({}, fd);
      const ticket = prepared.ticket;
      if (!ticket || !file) {
        setState(prepared);
        return;
      }
      if (ticket.folderId !== folderId) {
        // A new project (and its folder) was created: the page reloads the
        // folder list so it stays selected if the upload fails.
        setFolderId(ticket.folderId);
        router.refresh();
      }
      const { error: uploadError } = await createClient()
        .storage.from(STORAGE_BUCKET)
        .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: ticket.contentType });
      if (uploadError) {
        console.error("[document-upload]", uploadError);
        const tooLarge =
          classifyStorageError(uploadError) === "too_large" || /exceed|too large|413|payload/i.test(uploadError.message);
        setState({ fieldErrors: { file: [tooLarge ? t("errFileSize") : t("errUploadFailed")] } });
        return;
      }
      const finished = await finishDocumentUpload({
        folderId: ticket.folderId,
        fileId: ticket.fileId,
        extension: ticket.extension,
        docType,
        signed: fd.get("signed") === "on",
      });
      if (!finished.id) {
        setState(finished);
        return;
      }
      done = true;
      router.push(`/documents/${finished.id}`);
    } catch (error) {
      setState({ error: failureMessage(error) });
    } finally {
      // Stay busy while navigating to the new document.
      if (!done) setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {state.error && <Alert tone="error">{state.error}</Alert>}

      <Field
        label={t("folder")}
        htmlFor="folder"
        error={state.fieldErrors?.folder_id?.[0]}
        hint={t("folderHint")}
      >
        <Combobox
          id="folder"
          name="folder_id"
          options={options}
          value={folderId}
          onChange={setFolderId}
          placeholder={t("selectFolder")}
          emptyText={t("noFolderMatch")}
        />
      </Field>

      {creatingProject && (
        <Field label={t("client")} htmlFor="client">
          <Select id="client" name="client_id" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="" disabled>
              {t("selectClient")}
            </option>
            {customers?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {creatingProject && (
        <Field
          label={t("newProjectName")}
          htmlFor="new_project_name"
          error={state.fieldErrors?.new_project_name?.[0]}
          hint={t("newProjectHint")}
        >
          <Input
            id="new_project_name"
            name="new_project_name"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            required
            maxLength={120}
          />
        </Field>
      )}

      <Field
        label={t("documentType")}
        htmlFor="doc_type"
        error={state.fieldErrors?.doc_type?.[0]}
      >
        <Select
          id="doc_type"
          name="doc_type"
          value={docType}
          onChange={(e) => setDocType(e.target.value as DocType)}
        >
          <option value="" disabled>
            {t("selectType")}
          </option>
          {DOC_TYPES.map((option) => (
            <option key={option.value} value={option.value}>
              {dt(option.value)}
            </option>
          ))}
        </Select>
      </Field>

      <Field
        label={t("fileLabel")}
        htmlFor="file"
        error={fileError ?? state.fieldErrors?.file?.[0]}
        hint={t("fileHint", { types: DOCUMENT_EXTENSIONS_LABEL })}
      >
        <Input
          id="file"
          name="file"
          type="file"
          accept={DOCUMENT_ACCEPT}
          onChange={(e) => {
            const picked = e.target.files?.[0] ?? null;
            setFile(picked);
            const check = picked ? checkDocumentFile(picked.name, picked.size) : null;
            if (!check || check.ok) setFileError(null);
            else if (check.reason === "type") setFileError(t("errFileType", { types: DOCUMENT_EXTENSIONS_LABEL }));
            else if (check.reason === "size") setFileError(t("errFileSize"));
            else setFileError(t("errFileChoose"));
          }}
        />
      </Field>

      {preview && (
        <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {t("willBeSavedAs")}{" "}
          <span className="font-mono text-slate-800">{preview}</span>
        </div>
      )}

      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          name="signed"
          aria-invalid={state.fieldErrors?.signed ? true : undefined}
          aria-describedby={state.fieldErrors?.signed ? "signed-error" : undefined}
          className="mt-0.5 h-4 w-4 rounded border-slate-300"
        />
        <span>{t("officialConfirm")}</span>
      </label>
      {state.fieldErrors?.signed?.[0] && (
        <p id="signed-error" className="text-xs text-red-600">
          {state.fieldErrors.signed[0]}
        </p>
      )}

      <Button type="submit" loading={pending} disabled={!!fileError}>
        {pending ? t("uploading") : t("uploadDocument")}
      </Button>
    </form>
  );
}
