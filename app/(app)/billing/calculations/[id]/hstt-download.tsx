"use client";

import { useTranslations } from "next-intl";
import { FileCheck2 } from "lucide-react";
import { DownloadLink } from "@/components/ui/download-link";
import type { DebtForm } from "@/lib/billing/hstt-placeholders";

/**
 * "Tải HSTT" with the debt statement of the flow chosen in the page header.
 * When the contract's template lacks that statement, says so instead (the
 * route would refuse it too). `form` null: a custom date range (A4), no
 * debt statement.
 */
export function HsttDownload({
  calcId,
  form,
  available,
  blocked = null,
}: {
  calcId: string;
  form: DebtForm | null;
  available: DebtForm[];
  /** Why this statement cannot be generated now (the route refuses it too). */
  blocked?: string | null;
}) {
  const t = useTranslations("Hstt");
  if (blocked) {
    return <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">{blocked}</p>;
  }
  if (form === null) {
    return (
      <DownloadLink
        href={`/api/billing/calculations/${calcId}/hstt`}
        className="h-10 w-full justify-center rounded-lg bg-primary px-4 font-medium text-white hover:bg-primary-hover"
      >
        <FileCheck2 className="h-4 w-4" aria-hidden />
        {t("downloadHsttRange")}
      </DownloadLink>
    );
  }
  if (!available.includes(form)) {
    return (
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
        {t("debtFormUnavailable", { form: t(`debtForm.${form}`) })}
      </p>
    );
  }
  return (
    <div className="space-y-1.5">
      <DownloadLink
        href={`/api/billing/calculations/${calcId}/hstt?bien_ban=${form}`}
        className="h-10 w-full justify-center rounded-lg bg-primary px-4 font-medium text-white hover:bg-primary-hover"
      >
        <FileCheck2 className="h-4 w-4" aria-hidden />
        {t("downloadHstt")}
      </DownloadLink>
      <p className="text-xs text-slate-500">{t("downloadWith", { form: t(`debtForm.${form}`) })}</p>
    </div>
  );
}
