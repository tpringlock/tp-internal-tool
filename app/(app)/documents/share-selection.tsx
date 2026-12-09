"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Copy, Link2, X } from "lucide-react";
import { createShareBundle, type ShareBundleState } from "@/app/actions/share-bundles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { useFormAction } from "@/components/ui/use-form-action";
import { FileTypeIcon } from "@/components/file-type-icon";
import { BUNDLE_MAX_FILES, BUNDLE_NAME_MAX, checkBundleSelection } from "@/lib/documents/share-bundles";
import { SHARE_DAYS } from "@/lib/documents/share-code";

/** A file the user ticked, in the order ticked. */
export interface SelectedFile {
  id: string;
  name: string;
  mimeType?: string;
  /** bundleScopeKey(zone, partner): one bundle holds files of one scope. */
  scope: string;
}

interface SelectionContext {
  selected: SelectedFile[];
  isSelected: (id: string) => boolean;
  toggle: (file: SelectedFile) => void;
  setMany: (files: SelectedFile[], on: boolean) => void;
  clear: () => void;
}

const Ctx = createContext<SelectionContext | null>(null);

function useSelection(): SelectionContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("ShareSelection components need a ShareSelectionProvider");
  return ctx;
}

/**
 * C6: tick files in a document table, then share them in one link. Wraps
 * the table; the selection survives paging inside the same list.
 */
export function ShareSelectionProvider({
  defaultName,
  children,
}: {
  /** Suggested bundle name (folder – partner). */
  defaultName: string;
  children: React.ReactNode;
}) {
  const [selected, setSelected] = useState<SelectedFile[]>([]);
  const value = useMemo<SelectionContext>(() => {
    const ids = new Set(selected.map((f) => f.id));
    return {
      selected,
      isSelected: (id) => ids.has(id),
      toggle: (file) =>
        setSelected((prev) => (prev.some((f) => f.id === file.id) ? prev.filter((f) => f.id !== file.id) : [...prev, file])),
      setMany: (files, on) =>
        setSelected((prev) => {
          if (!on) {
            const drop = new Set(files.map((f) => f.id));
            return prev.filter((f) => !drop.has(f.id));
          }
          const have = new Set(prev.map((f) => f.id));
          return [...prev, ...files.filter((f) => !have.has(f.id))];
        }),
      clear: () => setSelected([]),
    };
  }, [selected]);

  return (
    <Ctx.Provider value={value}>
      <ShareSelectionBar defaultName={defaultName} />
      {children}
    </Ctx.Provider>
  );
}

const checkboxClass =
  "h-[18px] w-[18px] cursor-pointer rounded border-slate-300 text-primary accent-[#0b76ba] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** Checkbox of one row. */
export function SelectFileCheckbox({ file }: { file: SelectedFile }) {
  const t = useTranslations("ShareBundles");
  const { isSelected, toggle } = useSelection();
  return (
    <input
      type="checkbox"
      className={checkboxClass}
      checked={isSelected(file.id)}
      onChange={() => toggle(file)}
      aria-label={t("selectFile", { name: file.name })}
    />
  );
}

/** Header checkbox: every shareable file of the page. */
export function SelectPageCheckbox({ files }: { files: SelectedFile[] }) {
  const t = useTranslations("ShareBundles");
  const { isSelected, setMany } = useSelection();
  if (files.length === 0) return null;
  const all = files.every((f) => isSelected(f.id));
  return (
    <input
      type="checkbox"
      className={checkboxClass}
      checked={all}
      onChange={() => setMany(files, !all)}
      aria-label={t("selectPage")}
    />
  );
}

function ShareSelectionBar({ defaultName }: { defaultName: string }) {
  const t = useTranslations("ShareBundles");
  const { selected, clear } = useSelection();
  const [open, setOpen] = useState(false);
  if (selected.length === 0) return null;

  const check = checkBundleSelection(selected);
  const blocked = check === "mixed" ? t("mixedPartner") : check === "too_many" ? t("tooMany", { max: BUNDLE_MAX_FILES }) : null;

  return (
    <div
      role="region"
      aria-label={t("selectedCount", { count: selected.length })}
      className="sticky top-16 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-primary/20 bg-sky-50 px-5 py-3"
    >
      <span className="text-sm font-semibold text-slate-900">{t("selectedCount", { count: selected.length })}</span>
      <button
        type="button"
        onClick={clear}
        className="inline-flex items-center gap-1 text-sm text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
        {t("clear")}
      </button>
      <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
        {blocked && <span className="text-sm text-amber-800">{blocked}</span>}
        <Button size="sm" disabled={Boolean(blocked)} onClick={() => setOpen(true)} className="gap-1.5">
          <Link2 className="h-4 w-4" aria-hidden />
          {t("shareSelected")}
        </Button>
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("dialogTitle", { count: selected.length })}>
        <ShareBundleForm
          files={selected}
          defaultName={defaultName}
          onClose={() => setOpen(false)}
          onCreated={clear}
        />
      </Dialog>
    </div>
  );
}

function ShareBundleForm({
  files,
  defaultName,
  onClose,
  onCreated,
}: {
  files: SelectedFile[];
  defaultName: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const t = useTranslations("ShareBundles");
  const ts = useTranslations("Shares");
  const router = useRouter();
  // Keep the list shown in the dialog after the selection is cleared.
  const [list] = useState(files);
  const [copied, setCopied] = useState(false);
  const [state, formProps, pending] = useFormAction<ShareBundleState>(createShareBundle, {}, {
    onResult: (result) => {
      if (result.url) router.refresh();
    },
  });

  if (state.url) {
    const url = state.url;
    return (
      <div className="space-y-4">
        <Alert tone="success">{t("created")}</Alert>
        <Field label={t("linkLabel")} htmlFor="share-bundle-url">
          <div className="flex gap-2">
            <Input id="share-bundle-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="shrink-0 gap-1.5"
            >
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
              {copied ? t("copied") : t("copy")}
            </Button>
          </div>
        </Field>
        <div className="flex justify-end">
          <Button
            type="button"
            onClick={() => {
              onCreated();
              onClose();
            }}
          >
            {t("done")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form {...formProps} className="space-y-4">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {list.map((f) => (
        <input key={f.id} type="hidden" name="document_ids" value={f.id} />
      ))}
      <Field label={t("name")} htmlFor="share-bundle-name" hint={t("nameHint")} error={state.fieldErrors?.name?.[0]}>
        <Input id="share-bundle-name" name="name" required maxLength={BUNDLE_NAME_MAX} defaultValue={defaultName} />
      </Field>
      <Field label={t("duration")} htmlFor="share-bundle-days" error={state.fieldErrors?.days?.[0]}>
        <Select id="share-bundle-days" name="days" defaultValue="7">
          {SHARE_DAYS.map((d) => (
            <option key={d} value={d}>
              {ts("days", { count: d })}
            </option>
          ))}
        </Select>
      </Field>
      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">{t("files")}</p>
        {state.fieldErrors?.document_ids?.[0] && (
          <p className="mb-1.5 text-sm text-red-600">{state.fieldErrors.document_ids[0]}</p>
        )}
        <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {list.map((f) => (
            <li key={f.id} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700">
              <FileTypeIcon mimeType={f.mimeType} />
              <span className="min-w-0 [overflow-wrap:anywhere]">{f.name}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button type="submit" loading={pending}>
          {pending ? t("creating") : t("create")}
        </Button>
      </div>
    </form>
  );
}
