"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, FileSpreadsheet, UploadCloud, XCircle } from "lucide-react";
import {
  confirmContractImport,
  previewContractImport,
  type ClientContractPreview,
  type ContractImportState,
} from "@/app/actions/billing-contract-import";
import { formatNumber } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useActionCall } from "@/components/ui/use-form-action";
import { cn } from "@/lib/utils";

/**
 * Excel import of whole contracts: choose a file -> preview (every error and
 * warning, every field old -> new, every list that is replaced) -> confirm.
 * The server checks everything again on confirm and writes in one go.
 */
export function ContractImportForm() {
  const t = useTranslations("ContractImport");
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [last, setLast] = useState<"preview" | "confirm">("preview");
  const [previewState, preview, previewing] = useActionCall<ContractImportState>(previewContractImport, {}, {
    resetOnFailure: true,
  });
  const [confirmState, confirm, confirming] = useActionCall<ContractImportState>(
    async (prev, fd) => {
      const r = await confirmContractImport(prev, fd);
      if (r.imported) {
        setFile(null);
        if (inputRef.current) inputRef.current.value = "";
      }
      return r;
    },
    {},
  );

  const state = last === "confirm" ? confirmState : previewState;
  const p: ClientContractPreview | undefined = file ? (state.preview ?? previewState.preview) : undefined;
  const busy = previewing || confirming;

  return (
    <div className="space-y-5">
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
            const fd = new FormData();
            fd.append("file", f);
            setLast("preview");
            preview(fd);
          }}
        />
      </label>

      {!file && confirmState.imported && last === "confirm" && (
        <Alert tone="success">
          <p className="font-medium">{confirmState.success}</p>
          <p>
            {t("importedCounts", {
              created: confirmState.imported.contracts_created,
              updated: confirmState.imported.contracts_updated,
              lists:
                confirmState.imported.transport_lists + confirmState.imported.advance_lists + confirmState.imported.debt_lists,
            })}
          </p>
          {confirmState.imported.vehicles_deactivated > 0 && (
            <p>{t("vehiclesDeactivated", { count: confirmState.imported.vehicles_deactivated })}</p>
          )}
          {confirmState.imported.prices && (
            <p>
              {t("pricesImported", {
                inserted: confirmState.imported.prices.lines_inserted,
                updated: confirmState.imported.prices.lines_updated,
              })}
            </p>
          )}
          <Link href="/billing/contracts" className="font-medium underline">
            {t("back")}
          </Link>
        </Alert>
      )}
      {file && state.error && <Alert tone="error">{state.error}</Alert>}

      {p && !previewing && (
        <>
          <Summary p={p} t={t} />
          {p.issues.length > 0 && <Issues p={p} t={t} />}
          {p.plans.length > 0 && <Plans p={p} t={t} />}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              loading={confirming}
              disabled={!p.canImport || busy}
              onClick={() => {
                const fd = new FormData();
                fd.append("file", file!);
                fd.append("fingerprint", p.fingerprint);
                setLast("confirm");
                confirm(fd);
              }}
            >
              {t("confirm")}
            </Button>
            {!p.canImport && (
              <span className="text-sm text-red-700">{p.errorCount > 0 ? t("fixErrorsFirst") : t("nothingToDo")}</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

type T = ReturnType<typeof useTranslations<"ContractImport">>;

function Summary({ p, t }: { p: ClientContractPreview; t: T }) {
  const c = p.counts;
  const chip = (label: string, n: number, tone: string) => (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        n > 0 ? tone : "bg-slate-50 text-slate-500 ring-slate-200",
      )}
    >
      {label}: {formatNumber(n)}
    </span>
  );
  const pc = p.priceCounts;
  return (
    <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
      <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
        <FileSpreadsheet className="h-4 w-4 text-slate-500" aria-hidden />
        <span className="font-medium text-slate-900">{p.fileName}</span>
        <span>· {t("sheetsFound", { sheets: p.sheets.join(", ") || "—" })}</span>
        <span>· {t("fileRows", { count: p.rowCount })}</span>
      </p>
      <div className="flex flex-wrap gap-1.5">
        {chip(t("countCreated"), c.contracts_created, "bg-green-50 text-green-800 ring-green-200")}
        {chip(t("countUpdated"), c.contracts_updated, "bg-blue-50 text-blue-800 ring-blue-200")}
        {chip(t("countTransport"), c.transport_lists, "bg-blue-50 text-blue-800 ring-blue-200")}
        {chip(t("countAdvances"), c.advance_lists, "bg-blue-50 text-blue-800 ring-blue-200")}
        {chip(t("countDebt"), c.debt_lists, "bg-blue-50 text-blue-800 ring-blue-200")}
        {pc && chip(t("countPriceInserted"), pc.lines_inserted, "bg-green-50 text-green-800 ring-green-200")}
        {pc && chip(t("countPriceUpdated"), pc.lines_updated, "bg-blue-50 text-blue-800 ring-blue-200")}
        {chip(t("countUnchanged"), p.unchanged, "bg-slate-50 text-slate-600 ring-slate-200")}
        {chip(t("countErrors"), p.errorCount, "bg-red-50 text-red-800 ring-red-200")}
        {chip(t("countWarnings"), p.warningCount, "bg-amber-50 text-amber-800 ring-amber-200")}
      </div>
      {pc && <p className="text-xs text-slate-500">{t("priceNote")}</p>}
    </div>
  );
}

function Issues({ p, t }: { p: ClientContractPreview; t: T }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <p className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-900">{t("issuesTitle")}</p>
      <ul className="max-h-96 divide-y divide-slate-50 overflow-y-auto text-sm">
        {p.issues.map((i, n) => (
          <li key={n} className={cn("flex gap-2 px-4 py-2", i.level === "error" ? "bg-red-50/50" : "")}>
            {i.level === "error" ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            )}
            <span className="min-w-0">
              <span className="font-medium text-slate-700">
                {i.sheet ?? t("wholeFile")}
                {i.row !== null && ` · ${t("rowLabel", { row: i.row })}`}
                {i.column && ` · ${i.column}`}
              </span>
              <span className={cn("block break-words", i.level === "error" ? "text-red-800" : "text-amber-900")}>
                {i.message}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {p.issuesTruncated && <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{t("issuesTruncated")}</p>}
    </div>
  );
}

function Plans({ p, t }: { p: ClientContractPreview; t: T }) {
  return (
    <div className="space-y-4">
      {p.plans.map((c) => (
        <div key={c.misaKho} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-2.5">
            <p className="text-sm font-semibold text-slate-900">
              <span className="font-mono">{c.misaKho}</span>
              {c.isNew && (
                <span className="ml-2 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800 ring-1 ring-inset ring-green-200">
                  {t("newContract", { code: c.code })}
                </span>
              )}
            </p>
            {c.title && <p className="text-xs text-slate-500">{c.title}</p>}
          </div>
          {c.fieldChanges.length > 0 && (
            <ul className="space-y-0.5 px-4 py-2.5">
              {c.fieldChanges.map((f) => (
                <li key={f.field} className="break-words text-xs">
                  <span className="font-medium text-slate-700">{f.label}: </span>
                  <span className="text-slate-500 line-through">{f.old || "∅"}</span>
                  {" → "}
                  <span className={cn("font-medium", f.cleared ? "rounded bg-red-100 px-1 text-red-800" : "text-slate-900")}>
                    {f.new || "∅"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {c.lists.map((l) => (
            <div key={l.sheet} className="border-t border-slate-100 px-4 py-2.5">
              <p className="text-xs font-semibold text-slate-700">
                {t(`list.${l.sheet}`)} · {t("listReplace", { before: l.before.length, after: l.rows.length })}
              </p>
              {l.rows.length > 0 ? (
                <table className="responsive-table mt-1 w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500">
                      {l.header.map((h) => (
                        <th key={h} className="py-1 pr-3 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {l.rows.map((r, i) => (
                      <tr key={i} className="border-t border-slate-50 align-top">
                        {r.map((v, j) => (
                          <td key={j} data-label={l.header[j]} className="py-1 pr-3 text-slate-900">
                            {v || "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-1 text-xs text-red-700">{t("listCleared")}</p>
              )}
            </div>
          ))}
        </div>
      ))}
      {p.plansTruncated && <p className="text-xs text-slate-500">{t("plansTruncated")}</p>}
    </div>
  );
}
