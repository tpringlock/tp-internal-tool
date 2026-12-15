"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FolderPlus, Pencil, Trash2 } from "lucide-react";
import {
  createDocumentFolder,
  deleteDocumentFolder,
  renameDocumentFolder,
  type FolderFormState,
} from "@/app/actions/document-folders";
import type { DocumentZone } from "@/lib/db/types";
import { MAX_FOLDER_NAME } from "@/lib/documents/folders";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { useFormAction } from "@/components/ui/use-form-action";
import { cn } from "@/lib/utils";

const actionButton =
  "inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:border-primary hover:text-primary";

/**
 * "Thêm folder": a subfolder of `parentId`, or a top-level folder of a zone
 * (and partner). The server and RLS decide whether it is allowed.
 */
export function NewFolderButton({
  parentId,
  zone,
  clientId,
  compact = false,
}: {
  parentId?: string;
  zone?: DocumentZone;
  clientId?: string;
  /** Round icon button (sidebar, folder card list). */
  compact?: boolean;
}) {
  const t = useTranslations("DocFolders");
  const { toast } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formProps, pending] = useFormAction<FolderFormState>(createDocumentFolder, {}, {
    onResult: (result) => {
      if (result.success) {
        setOpen(false);
        toast(result.success, { tone: "success" });
        router.refresh();
      }
    },
  });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("newFolder")}
        title={t("newFolder")}
        className={
          compact
            ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition-colors hover:border-primary hover:text-primary"
            : actionButton
        }
      >
        <FolderPlus className="h-4 w-4" aria-hidden />
        {!compact && t("newFolder")}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("newFolder")}>
        <form {...formProps} className="space-y-4">
          {state.error && <Alert tone="error">{state.error}</Alert>}
          {parentId && <input type="hidden" name="parent_id" value={parentId} />}
          {!parentId && zone && <input type="hidden" name="zone" value={zone} />}
          {!parentId && clientId && <input type="hidden" name="client_id" value={clientId} />}
          <Field label={t("folderName")} htmlFor="folder-name" error={state.fieldErrors?.name?.[0]} hint={t("folderNameHint")}>
            <Input id="folder-name" name="name" required maxLength={MAX_FOLDER_NAME} autoFocus />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" loading={pending}>
              {t("create")}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** "Đổi tên" for a folder (not a project root: it carries the project's name). */
export function RenameFolderButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("DocFolders");
  const { toast } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formProps, pending] = useFormAction<FolderFormState>(renameDocumentFolder, {}, {
    onResult: (result) => {
      if (result.success) {
        setOpen(false);
        toast(result.success, { tone: "success" });
        router.refresh();
      }
    },
  });

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={actionButton}>
        <Pencil className="h-4 w-4" aria-hidden />
        {t("rename")}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("rename")}>
        <form {...formProps} className="space-y-4">
          {state.error && <Alert tone="error">{state.error}</Alert>}
          <input type="hidden" name="id" value={id} />
          <Field label={t("folderName")} htmlFor="folder-rename" error={state.fieldErrors?.name?.[0]}>
            <Input id="folder-rename" name="name" defaultValue={name} required maxLength={MAX_FOLDER_NAME} autoFocus />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" loading={pending}>
              {t("save")}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** "Xóa folder" (admin, empty folder only). Goes to `afterHref` once deleted. */
export function DeleteFolderButton({ id, name, afterHref }: { id: string; name: string; afterHref: string }) {
  const t = useTranslations("DocFolders");
  const { toast } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [, formProps, pending] = useFormAction<FolderFormState>(deleteDocumentFolder, {}, {
    onResult: (result) => {
      if (result.success || result.error) setOpen(false);
      if (result.error) toast(result.error, { tone: "error" });
      if (result.success) {
        toast(result.success, { tone: "success" });
        router.push(afterHref);
      }
    },
  });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(actionButton, "hover:border-red-300 hover:bg-red-50 hover:text-red-600")}
      >
        <Trash2 className="h-4 w-4" aria-hidden />
        {t("delete")}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("delete")}>
        <p className="text-sm text-slate-600">{t("confirmDelete", { name })}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
            {t("cancel")}
          </Button>
          <form {...formProps}>
            <input type="hidden" name="id" value={id} />
            <Button variant="danger" size="sm" type="submit" loading={pending}>
              {t("delete")}
            </Button>
          </form>
        </div>
      </Dialog>
    </>
  );
}
