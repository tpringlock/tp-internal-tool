import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AlertTriangle, CheckCircle2, Download, Trash2, Undo2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireBillingViewer } from "@/lib/auth/dal";
import { canEditBilling } from "@/lib/auth/roles";
import {
  confirmCalculation,
  deleteDraftCalculation,
  voidCalculation,
} from "@/app/actions/billing";
import { formatVnDate } from "@/lib/billing/dates";
import { formatBillingMonth } from "@/lib/billing/periods";
import { describeSourceFiles } from "@/lib/billing/month-files";
import { hasFractionalQuantities, toAmount } from "@/lib/billing/amounts";
import { getProfileNames } from "@/lib/billing/queries";
import { formatDateTime, formatNumber } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { DownloadLink } from "@/components/ui/download-link";
import { ModuleEyebrow, pageTitleClass } from "@/components/page-title";
import { ActionButton } from "../../action-button";
import { StatusBadge } from "../../status-badge";
import { ScopeNotice } from "../../scope-notice";
import { loadHsttContext } from "@/lib/billing/hstt-server";
import { availableDebtForms, contractTemplate } from "@/lib/billing/hstt-templates-server";
import { missingMessage, periodEditBlock } from "@/lib/billing/hstt-data";
import { hsttFileName } from "@/lib/billing/hstt-text";
import { DEFAULT_DEBT_FORM, parseDebtForm } from "@/lib/billing/hstt-placeholders";
import { toLedgerPayments } from "@/lib/billing/hstt-server";
import { PeriodInputsForm } from "./period-inputs-form";
import { XncnPeriodForm } from "./xncn-period-form";
import { DebtFlowMenu } from "./debt-flow-menu";
import { HsttDownload } from "./hstt-download";
import { RentItemCards, RentSummaryTable } from "../../rent-result-tables";
import { dayRulesOf } from "@/lib/billing/day-rules";
import { attentionCount } from "@/lib/billing/alert-list";
import { CalcChecksPanel } from "../../calc-checks-panel";
import { UnpricedNotice } from "../../unpriced-notice";

export default async function CalculationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ bien_ban?: string | string[] }>;
}) {
  const user = await requireBillingViewer();
  const canEdit = canEditBilling(user.profile.role);
  const { id } = await params;
  // HSTT flow: Biên bản xác nhận công nợ unless the header switched to đối chiếu.
  const debtForm = parseDebtForm((await searchParams).bien_ban) ?? DEFAULT_DEBT_FORM;
  const t = await getTranslations("Billing");
  const th = await getTranslations("Hstt");
  const supabase = await createClient();

  const { data: calc } = await supabase
    .from("billing_rent_calculations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!calc) notFound();

  const [{ data: uploads }, { data: monthRows }, names, { data: contractRow }] = await Promise.all([
    supabase
      .from("billing_misa_uploads")
      .select("id, file_name, file_from, file_to")
      .in("id", calc.upload_ids),
    supabase
      .from("billing_misa_month_files")
      .select("upload_id, month, version, status")
      .in("upload_id", calc.upload_ids),
    getProfileNames(supabase, [calc.created_by, calc.confirmed_by, calc.voided_by]),
    supabase
      .from("billing_contracts")
      .select("is_demo")
      .eq("id", calc.contract_id)
      .maybeSingle(),
  ]);

  const { result, contract_snapshot: contract } = calc;
  const sourceFiles = describeSourceFiles(calc.upload_ids, uploads ?? [], monthRows ?? []);
  const monthLabel = calc.period_month ? formatBillingMonth(calc.period_month) : null;
  // The day rule the calculation was made with (A3; before 0048: the default).
  const dayRules = dayRulesOf(calc);
  const periodText = {
    from: formatVnDate(calc.period_from),
    to: formatVnDate(calc.period_to),
  };
  const isAdmin = user.profile.role === "admin";
  const isDemo = contractRow?.is_demo ?? false;
  const fractional = hasFractionalQuantities(result);
  // Only a billing-month draft of a real contract with whole quantities.
  const confirmable = !!monthLabel && !isDemo && !fractional;
  // A5: open checks are mentioned in the confirm dialog, never blocking.
  const attention = attentionCount(result.checks, result.warnings);
  // HSTT block: billing months (with the period data and the debt statement)
  // and custom date ranges (A4: ĐNTT + Giá trị + Khối lượng only).
  const range = !calc.period_month;
  const hstt = await loadHsttContext(supabase, calc.id);
  const hsttTemplate = hstt ? await contractTemplate(supabase, calc.contract_id) : null;
  const tt = await getTranslations("HsttTemplates");
  const savedOverride = hstt?.periodInput?.opening_debt_override;
  const override = savedOverride === null || savedOverride === undefined ? null : Number(savedOverride);
  const block = hstt
    ? periodEditBlock({
        canEdit,
        status: calc.status,
        periodMonth: calc.period_month,
        isDemo,
        confirmedForPeriod: hstt.confirmedForPeriod,
      })
    : null;

  const hsttCard = hstt ? (
    <Card className="h-fit" data-tour="calc-hstt">
      <CardHeader>
        <CardTitle>{th("hsttTitle")}</CardTitle>
      </CardHeader>
      <CardBody className="space-y-3 text-sm">
        {range && <p className="text-xs text-slate-600">{th("rangeHsttNote")}</p>}
        {hstt.missing.length === 0 ? (
          <>
            <HsttDownload
              calcId={calc.id}
              form={range ? null : debtForm}
              available={availableDebtForms(hsttTemplate)}
              blocked={
                !range && debtForm === "xncn" && hstt.debtHistoryMismatch
                  ? th("debtHistory.mismatchExport", {
                      total: formatNumber(hstt.debtHistoryMismatch.total),
                      expected: formatNumber(hstt.debtHistoryMismatch.expected),
                    })
                  : null
              }
            />
            <p className="break-words text-xs text-slate-500">
              {hsttFileName(calc.period_month, hstt.customer?.ten_rut_gon || hstt.customer?.ten_in_hoa || "", {
                from: calc.period_from,
                to: calc.period_to,
              })}
              <span className="block">
                {hsttTemplate
                  ? tt("templateUsed", { name: hsttTemplate.name, version: hsttTemplate.version })
                  : tt("templateStandard")}
              </span>
            </p>
          </>
        ) : (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
            <p className="font-semibold">{th("missingTitle")}</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {hstt.missing.map((m) => (
                <li key={m.key + JSON.stringify(m.values ?? {})}>{missingMessage(th, m)}</li>
              ))}
            </ul>
            {canEdit && !isDemo && (
              <Link
                href={`/billing/contracts/${calc.contract_id}?tab=hstt`}
                className="mt-2 inline-block font-medium text-primary hover:underline"
              >
                {th("openContractHstt")}
              </Link>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  ) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <ModuleEyebrow id="billing" />
          <div className="flex flex-wrap items-center gap-3">
            <h1 className={pageTitleClass}>
              {monthLabel
                ? t("calcTitle", { month: monthLabel })
                : t("calcTitleRange", periodText)}
            </h1>
            <span data-tour="calc-status">
              <StatusBadge status={calc.status} />
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            <Link
              href={`/billing/contracts/${calc.contract_id}`}
              className="font-medium text-slate-900 hover:text-primary hover:underline"
            >
              {contract.customerName} – {contract.projectName}
            </Link>
            {" · "}
            {t("khoLabel", { kho: contract.misaKho })}
            {contract.contractNo && ` · ${t("contractNoLabel", { no: contract.contractNo })}`}
          </p>
          <p className="mt-0.5 text-sm text-slate-500">
            {monthLabel ? t("periodRange", periodText) : t("customRangeNote")}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {t("dayRuleSummary", {
              delivery: dayRules.countDeliveryDay ? "yes" : "no",
              ret: dayRules.countReturnDay ? "yes" : "no",
            })}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {hstt && !range && (
            <span data-tour="calc-debt-flow">
              <DebtFlowMenu calcId={calc.id} current={debtForm} />
            </span>
          )}
          <DownloadLink
            href={`/api/billing/calculations/${calc.id}/xlsx`}
            className="h-8 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:border-primary hover:bg-primary hover:text-white"
          >
            <Download className="h-4 w-4" aria-hidden />
            {t("downloadExcel")}
          </DownloadLink>
          {calc.status === "draft" && canEdit && (
            <>
              <ActionButton
                action={deleteDraftCalculation}
                id={calc.id}
                label={t("deleteDraft")}
                title={t("deleteDraft")}
                body={t("deleteDraftBody")}
                confirmLabel={t("deleteDraft")}
                variant="danger"
                icon={<Trash2 className="h-4 w-4" aria-hidden />}
              />
              {confirmable && (
                <span data-tour="calc-confirm">
                  <ActionButton
                    action={confirmCalculation}
                    id={calc.id}
                    label={t("confirm")}
                    title={t("confirmTitle")}
                    body={
                      attention > 0 ? (
                        <>
                          <span className="mb-2 flex items-start gap-2 font-semibold text-amber-800">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                            {t("confirmWithChecks", { count: attention })}
                          </span>
                          {t("confirmBody", {
                            month: monthLabel,
                            total: formatNumber(toAmount(calc.total_amount)),
                          })}
                        </>
                      ) : (
                        t("confirmBody", {
                          month: monthLabel,
                          total: formatNumber(toAmount(calc.total_amount)),
                        })
                      )
                    }
                    confirmLabel={t("confirm")}
                    variant="primary"
                    icon={<CheckCircle2 className="h-4 w-4" aria-hidden />}
                  />
                </span>
              )}
            </>
          )}
          {calc.status === "confirmed" && isAdmin && (
            <span data-tour="calc-void">
              <ActionButton
                action={voidCalculation}
                id={calc.id}
                label={t("void")}
                title={t("voidTitle")}
                body={t("voidBody")}
                confirmLabel={t("void")}
                variant="danger"
                icon={<Undo2 className="h-4 w-4" aria-hidden />}
              />
            </span>
          )}
        </div>
      </div>

      {isDemo && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border-2 border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <p>{t("demoBanner")}</p>
        </div>
      )}

      <ScopeNotice />

      {!isDemo && fractional && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border-2 border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <p>{t("fractionalBanner")}</p>
        </div>
      )}

      {!monthLabel && !isDemo && calc.status === "draft" && (
        <Alert tone="info">{t("rangeNotConfirmable")}</Alert>
      )}

      {result.unpricedCodes && result.unpricedCodes.length > 0 && (
        <UnpricedNotice
          codes={result.unpricedCodes}
          message={t("calcMissingPrice", { count: result.unpricedCodes.length })}
          contractId={canEdit ? calc.contract_id : undefined}
        />
      )}

      {/* A5: what to look at before confirming (reminders, never blocking). */}
      <CalcChecksPanel checks={result.checks} warnings={result.warnings} />

      {hstt && calc.period_month && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          {debtForm === "xncn" ? (
            <XncnPeriodForm
              key={`xncn-${hstt.periodInput?.updated_at ?? "new"}`}
              calcId={calc.id}
              month={calc.period_month}
              periodTo={calc.period_to}
              block={block}
              isAdmin={isAdmin}
              equipment={result.totalAmount}
              vatPercent={hstt.vatPercent}
              customerShort={hstt.customer?.ten_rut_gon ?? ""}
              advances={hstt.advances.map((a) => ({ date: a.paid_on, amount: a.amount }))}
              transport={hstt.transport}
              deductions={hstt.deductions.map((d) => ({ label: d.label, amount: d.amount }))}
              invoiceNo={hstt.periodInput?.invoice_no ?? ""}
              invoiceDate={hstt.periodInput?.invoice_date ?? null}
              payments={toLedgerPayments(hstt.payments)}
              paid={hstt.periodInput ? Number(hstt.periodInput.paid_in_period) : 0}
              override={override}
              note={hstt.periodInput?.note ?? ""}
              chainOpening={hstt.chainOpening}
              chainHistory={hstt.chainHistory}
            />
          ) : (
            <PeriodInputsForm
              key={`dccn-${hstt.periodInput?.updated_at ?? "new"}`}
              calcId={calc.id}
              month={calc.period_month}
              block={block}
              isAdmin={isAdmin}
              equipment={result.totalAmount}
              vatPercent={hstt.vatPercent}
              advancesTotal={hstt.advances.reduce((sum, a) => sum + a.amount, 0)}
              transport={hstt.transport}
              deductions={hstt.deductions.map((d) => ({ label: d.label, amount: d.amount }))}
              paid={hstt.periodInput ? Number(hstt.periodInput.paid_in_period) : 0}
              paidFromRows={hstt.payments.length > 0}
              override={override}
              note={hstt.periodInput?.note ?? ""}
              chainOpening={hstt.chainOpening}
            />
          )}
          {hsttCard}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>{t("summaryTitle")}</CardTitle>
          </CardHeader>
          <CardBody className="p-0">
            <RentSummaryTable result={result} />
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card className="border-primary/30 bg-primary/5">
            <CardBody>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                {t("rentTotal")}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {formatNumber(result.totalAmount)}đ
              </p>
              <p className="mt-1 text-xs text-slate-500">{t("rentTotalNote")}</p>
            </CardBody>
          </Card>

          {/* Custom date range (A4): its HSTT right under the total. */}
          {range && hsttCard}

          <Card>
            <CardBody className="space-y-3 text-sm">
              <Meta label={t("createdBy")}>
                {names.get(calc.created_by) ?? "—"} · {formatDateTime(calc.created_at)}
              </Meta>
              {calc.confirmed_at && (
                <Meta label={t("confirmedBy")}>
                  {names.get(calc.confirmed_by ?? "") ?? "—"} · {formatDateTime(calc.confirmed_at)}
                </Meta>
              )}
              {calc.voided_at && (
                <Meta label={t("voidedBy")}>
                  {names.get(calc.voided_by ?? "") ?? "—"} · {formatDateTime(calc.voided_at)}
                </Meta>
              )}
              <Meta label={t("sourceFilesUsed")}>
                <ul className="space-y-1.5">
                  {sourceFiles.map((f) => (
                    <li key={f.upload_id} className="break-words">
                      {f.deleted ? (
                        <span className="text-slate-500">{t("fileDeleted")}</span>
                      ) : (
                        <>
                          <span className="font-medium text-slate-900">
                            {f.month
                              ? t("fileMonthLabel", { month: formatBillingMonth(f.month), version: f.version ?? 1 })
                              : t("fileLegacyUsed")}
                          </span>
                          {f.superseded && (
                            <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">
                              {t("fileSuperseded")}
                            </span>
                          )}
                          <span className="block text-xs text-slate-500">
                            <DownloadLink
                              href={`/api/billing/uploads/${f.upload_id}`}
                              className="font-medium text-primary hover:underline"
                            >
                              {f.file_name}
                            </DownloadLink>
                            {f.file_from && f.file_to && (
                              <> ({formatVnDate(f.file_from)} – {formatVnDate(f.file_to)})</>
                            )}
                          </span>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </Meta>
              <Meta label={t("excludedRangesApplied")}>
                {calc.excluded_ranges.length === 0 ? (
                  <span className="text-slate-500">{t("none")}</span>
                ) : (
                  <ul className="space-y-0.5">
                    {calc.excluded_ranges.map((r) => (
                      <li key={`${r.from}-${r.to}`}>
                        {formatVnDate(r.from)} – {formatVnDate(r.to)}: {r.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </Meta>
            </CardBody>
          </Card>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">{t("detailTitle")}</h2>
        {calc.date_basis === "posting" && (
          <Alert tone="info">{t(calc.status === "draft" ? "postingBasisDraft" : "postingBasisNote")}</Alert>
        )}
        <RentItemCards
          result={result}
          voucherEdit={
            canEdit && calc.status === "draft" && calc.date_basis === "document" && !isDemo
              ? { calcId: calc.id, period: { from: calc.period_from, to: calc.period_to } }
              : undefined
          }
        />
      </div>
    </div>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</p>
      <div className="mt-0.5 text-slate-700">{children}</div>
    </div>
  );
}
