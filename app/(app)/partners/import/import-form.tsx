"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, UploadCloud, XCircle } from "lucide-react";
import {
  confirmPartnerImport,
  previewPartnerImport,
  type ClientPartnerPreview,
  type ImportPreviewRow,
  type ImportSheetName,
  type PartnerImportState,
} from "@/app/actions/partners";
import type { PartnerFieldValue } from "@/lib/partners/partner-match";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { CUSTOMER_SHEET, SITE_SHEET, SUPPLIER_SHEET } from "@/lib/partners/partner-sheet";
import { useActionCall } from "@/components/ui/use-form-action";
import { cn } from "@/lib/utils";

type T = ReturnType<typeof useTranslations<"Partners">>;

const SHEETS = [
  { sheet: CUSTOMER_SHEET, label: "sheetCustomers", hint: "sheetCustomersHint" },
  { sheet: SUPPLIER_SHEET, label: "sheetSuppliers", hint: "sheetSuppliersHint" },
  { sheet: SITE_SHEET, label: "sheetSites", hint: "sheetSitesHint" },
] as const;

/**
 * Excel import of the partner catalogue, one sheet at a time (KHACH_HANG,
 * NHA_CUNG_CAP, or CONG_TRINH for construction sites + contract links): choose a file ->
 * preview (errors and warnings per row, every changed cell old -> new, code
 * changes, same-name rows to merge or add) -> confirm. The server reads and
 * matches the file again on confirm and refuses when the result changed.
 */
export function PartnerImportForm() {
  const t = useTranslations("Partners");
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [merges, setMerges] = useState<Record<number, string>>({});
  const [sheet, setSheet] = useState<ImportSheetName>(CUSTOMER_SHEET);
  const [last, setLast] = useState<"preview" | "confirm">("preview");
  const [previewState, preview, previewing] = useActionCall<PartnerImportState>(previewPartnerImport, {}, {
    resetOnFailure: true,
  });
  const [confirmState, confirm, confirming] = useActionCall<PartnerImportState>(
    async (prev, fd) => {
      const r = await confirmPartnerImport(prev, fd);
      if (r.imported) {
        setFile(null);
        setMerges({});
        if (inputRef.current) inputRef.current.value = "";
      }
      return r;
    },
    {},
  );

  const formData = (f: File, m: Record<number, string>, s: ImportSheetName = sheet) => {
    const fd = new FormData();
    fd.append("file", f);
    fd.append("sheet", s);
    for (const [row, id] of Object.entries(m)) if (id) fd.append(`merge_${row}`, id);
    return fd;
  };
  const runPreview = (f: File, m: Record<number, string>, s: ImportSheetName = sheet) => {
    setLast("preview");
    preview(formData(f, m, s));
  };

  const state = last === "confirm" ? confirmState : previewState;
  const p: ClientPartnerPreview | undefined = file ? (state.preview ?? previewState.preview) : undefined;
  const busy = previewing || confirming;

  return (
    <div className="space-y-5">
      <fieldset className="space-y-2 rounded-2xl border border-slate-200 p-4 text-sm">
        <legend className="px-1 font-medium text-slate-700">{t("sheetLabel")}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {SHEETS.map(({ sheet: s, label, hint }) => (
            <label key={s} className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name="sheet"
                value={s}
                checked={sheet === s}
                disabled={busy}
                onChange={() => {
                  setSheet(s);
                  setMerges({});
                  if (file) runPreview(file, {}, s);
                }}
                className="mt-0.5"
              />
              <span>
                <span className="block font-medium text-slate-900">{t(label)}</span>
                <span className="block text-xs text-slate-500">{t(hint)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center hover:border-primary/60 hover:bg-primary/5",
          busy && "pointer-events-none opacity-70",
        )}
      >
        {busy ? <Spinner className="h-7 w-7 text-primary" /> : <UploadCloud className="h-7 w-7 text-primary" aria-hidden />}
        <span className="text-sm font-medium text-slate-900">{file ? file.name : t("chooseFile")}</span>
        <span className="text-xs text-slate-500">{t("chooseFileHint")}</span>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setFile(f);
            setMerges({});
            runPreview(f, {});
          }}
        />
      </label>

      {!file && confirmState.imported && last === "confirm" && (
        <Alert tone={confirmState.error ? "error" : "success"}>
          <p className="font-medium">{confirmState.error ?? confirmState.success}</p>
          <p>
            {confirmState.imported.linked !== undefined
              ? t("importedSiteCounts", { ...confirmState.imported, linked: confirmState.imported.linked })
              : t("importedCounts", { ...confirmState.imported, recoded: confirmState.imported.recoded ?? 0 })}
          </p>
          <Link href="/partners" className="font-medium underline">
            {t("backToList")}
          </Link>
        </Alert>
      )}
      {file && state.error && <Alert tone="error">{state.error}</Alert>}

      {p && !previewing && (
        <>
          <Summary p={p} t={t} />
          {p.issues.length > 0 && <Issues p={p} t={t} />}
          {p.rows.length > 0 && (
            <Rows
              p={p}
              t={t}
              merges={merges}
              disabled={busy}
              onMerge={(row, id) => {
                const next = { ...merges, [row]: id };
                setMerges(next);
                if (file) runPreview(file, next);
              }}
            />
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              disabled={!p.canImport || busy}
              loading={confirming}
              onClick={() => {
                if (!file) return;
                const fd = formData(file, merges);
                fd.append("expected", JSON.stringify(p.counts));
                setLast("confirm");
                confirm(fd);
              }}
            >
              {p.sheet === SITE_SHEET
                ? t("confirmSiteImport", { inserted: p.counts.inserted, updated: p.counts.updated, linked: p.counts.linked ?? 0 })
                : t("confirmImport", { inserted: p.counts.inserted, updated: p.counts.updated })}
            </Button>
            {!p.canImport && (
              <span className="text-sm text-slate-500">{p.counts.errors > 0 ? t("fixErrorsFirst") : t("nothingToImport")}</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Summary({ p, t }: { p: ClientPartnerPreview; t: T }) {
  const items = [
    { label: t("countInserted"), value: p.counts.inserted, tone: "text-emerald-700" },
    { label: t("countUpdated"), value: p.counts.updated, tone: "text-sky-700" },
    p.sheet === SITE_SHEET
      ? { label: t("countLinked"), value: p.counts.linked ?? 0, tone: "text-violet-700" }
      : { label: t("countRecoded"), value: p.counts.recoded ?? 0, tone: "text-violet-700" },
    { label: t("countUnchanged"), value: p.counts.unchanged, tone: "text-slate-600" },
    { label: t("countErrors"), value: p.counts.errors, tone: "text-red-700" },
    { label: t("countWarnings"), value: p.warningCount, tone: "text-amber-700" },
  ];
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-600">{t("previewOf", { file: p.fileName, sheet: p.sheet, rows: p.rowCount })}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((i) => (
          <div key={i.label} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <p className="text-xs text-slate-500">{i.label}</p>
            <p className={cn("text-lg font-semibold", i.tone)}>{i.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Issues({ p, t }: { p: ClientPartnerPreview; t: T }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <p className="border-b border-slate-100 px-4 py-2 text-sm font-medium text-slate-900">{t("issuesTitle")}</p>
      <ul className="max-h-72 divide-y divide-slate-50 overflow-y-auto text-sm">
        {p.issues.map((i, k) => (
          <li key={k} className="flex items-start gap-2 px-4 py-2">
            {i.level === "error" ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            )}
            <span className="min-w-0 break-words">
              {i.row !== null && <span className="font-medium">{t("rowLabel", { row: i.row })}: </span>}
              {i.message}
            </span>
          </li>
        ))}
      </ul>
      {p.issuesTruncated && <p className="px-4 py-2 text-xs text-slate-500">{t("truncated")}</p>}
    </div>
  );
}

function show(v: PartnerFieldValue, t: T): string {
  if (v === true) return t("yes");
  if (v === false) return t("no");
  return v === null || v === "" ? "—" : v;
}

function Rows({
  p,
  t,
  merges,
  disabled,
  onMerge,
}: {
  p: ClientPartnerPreview;
  t: T;
  merges: Record<number, string>;
  disabled: boolean;
  onMerge: (row: number, id: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <p className="border-b border-slate-100 px-4 py-2 text-sm font-medium text-slate-900">{t("changesTitle")}</p>
      <ul className="divide-y divide-slate-100">
        {p.rows.map((r) => (
          <li key={r.row} className="space-y-2 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-xs text-slate-500">{t("rowLabel", { row: r.row })}</span>
              <OpBadge r={r} t={t} />
              <span className="font-mono text-slate-700">
                {r.recodeFrom ? `${r.recodeFrom} → ${r.code}` : r.code}
              </span>
              <span className="min-w-0 break-words font-medium text-slate-900">{r.name}</span>
            </div>
            {(r.partner || r.link || r.linkedAlready) && (
              <p className="min-w-0 break-words text-xs text-slate-600">
                {r.partner && t("sitePartner", { partner: r.partner })}
                {r.link && (
                  <span className="ml-2 font-medium text-violet-700">{t("siteLink", { contract: r.link })}</span>
                )}
                {r.linkedAlready && <span className="ml-2">{t("siteLinkedAlready", { contract: r.linkedAlready })}</span>}
              </p>
            )}
            {r.candidates.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                <span className="text-xs">{t("sameNameFound")}</span>
                <Select
                  aria-label={t("sameNameFound")}
                  value={merges[r.row] ?? ""}
                  disabled={disabled}
                  onChange={(e) => onMerge(r.row, e.target.value)}
                  className="h-8 w-auto min-w-0 max-w-full text-sm"
                >
                  <option value="">{t("addAsNew")}</option>
                  {r.candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {t("mergeInto", { code: c.code, name: c.name })}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {r.op === "update" && r.changes.length > 0 && (
              <ul className="grid gap-1 sm:grid-cols-2">
                {r.changes.map((c) => (
                  <li key={c.label} className="min-w-0 break-words text-xs text-slate-600">
                    <span className="font-medium text-slate-800">{c.label}:</span>{" "}
                    <span className="text-slate-400 line-through">{show(c.before, t)}</span>{" "}
                    <span className={c.after === null ? "text-red-700" : "text-slate-900"}>→ {show(c.after, t)}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {p.rowsTruncated && <p className="px-4 py-2 text-xs text-slate-500">{t("truncated")}</p>}
    </div>
  );
}

function OpBadge({ r, t }: { r: ImportPreviewRow; t: T }) {
  const map = {
    insert: ["bg-emerald-50 text-emerald-800", t("opInsert")],
    update: ["bg-sky-50 text-sky-800", r.merged ? t("opMerge") : t("opUpdate")],
    unchanged: ["bg-slate-100 text-slate-600", t("opUnchanged")],
    error: ["bg-red-50 text-red-800", t("opError")],
  } as const;
  const [cls, label] = map[r.op];
  return <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", cls)}>{label}</span>;
}
