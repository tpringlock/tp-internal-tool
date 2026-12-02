"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { savePeriodInputs } from "@/app/actions/billing-hstt";
import type { FormState } from "@/app/actions/auth";
import type { HsttTransportRow, OpeningDebtSource, PeriodEditBlock } from "@/lib/billing/hstt-data";
import { ledgerTotal, xncnLedger, type DebtHistory, type LedgerLine, type LedgerPayment } from "@/lib/billing/hstt-ledger";
import { dmy } from "@/lib/billing/hstt-text";
import { computeHsttTotals } from "@/lib/billing/hstt-totals";
import { amountInWords } from "@/lib/billing/number-to-words";
import { formatNumber } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { MoneyInput } from "../../money-input";
import { useFormAction } from "@/components/ui/use-form-action";
import {
  DeductionsSection,
  LockNotice,
  OpeningDebtField,
  Total,
  TransportSection,
  deductionTotals,
  fmtMonth,
  isNum,
  newKey,
  toDeductionDrafts,
  validDeductions,
} from "./period-sections";

interface PaymentDraft {
  key: string;
  date: string;
  text: string;
  amount: number | null;
}

/**
 * "Dữ liệu kỳ" of the Xác nhận công nợ flow (the default): transport,
 * deductions, the period's VAT invoice and EACH payment of Bên A, with the
 * Biên bản xác nhận công nợ previewed live (deposits, increases since the
 * start of the debt chain, payments, remaining debt). The payment of the
 * period is the sum of the rows. Read-only when `block` is set; the server
 * action enforces the same rule.
 */
export function XncnPeriodForm({
  calcId,
  month,
  periodTo,
  block,
  isAdmin,
  equipment,
  vatPercent,
  customerShort,
  advances,
  transport: initialTransport,
  deductions: initialDeductions,
  invoiceNo: initialInvoiceNo,
  invoiceDate: initialInvoiceDate,
  payments: initialPayments,
  paid: initialPaid,
  override: initialOverride,
  note: initialNote,
  chainOpening,
  chainHistory,
}: {
  calcId: string;
  month: string;
  periodTo: string;
  block: PeriodEditBlock | null;
  isAdmin: boolean;
  equipment: number;
  vatPercent: number;
  /** Bên A's short name, for the default text of a new payment. */
  customerShort: string;
  advances: { date: string | null; amount: number }[];
  transport: HsttTransportRow[];
  deductions: { label: string; amount: number }[];
  invoiceNo: string;
  invoiceDate: string | null;
  payments: LedgerPayment[];
  /** paid_in_period; a period saved before payment rows existed shows it as one row. */
  paid: number;
  override: number | null;
  note: string;
  chainOpening: { value: number | null; source: OpeningDebtSource };
  chainHistory: DebtHistory | null;
}) {
  const t = useTranslations("Hstt");
  const readOnly = block !== null;
  const [state, formProps, pending] = useFormAction<FormState>(savePeriodInputs, {});

  const [transport, setTransport] = useState(() => initialTransport.map((r) => ({ ...r })));
  const [deductions, setDeductions] = useState(() => toDeductionDrafts(initialDeductions));
  const [invoiceNo, setInvoiceNo] = useState(initialInvoiceNo);
  const [invoiceDate, setInvoiceDate] = useState(initialInvoiceDate ?? "");
  const [payments, setPayments] = useState<PaymentDraft[]>(() => {
    const rows: LedgerPayment[] =
      initialPayments.length || initialPaid === 0 ? initialPayments : [{ date: null, text: "", amount: initialPaid }];
    return rows.map((p) => ({ key: newKey("p"), date: p.date ?? "", text: p.text, amount: p.amount }));
  });
  const [useOverride, setUseOverride] = useState(initialOverride !== null);
  const [override, setOverride] = useState<number | null>(initialOverride);
  const [note, setNote] = useState(initialNote);

  const setRow = (priceId: string, patch: Partial<HsttTransportRow>) =>
    setTransport((rs) => rs.map((r) => (r.priceId === priceId ? { ...r, ...patch } : r)));
  const setPayment = (key: string, patch: Partial<PaymentDraft>) =>
    setPayments((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  const validPayments = payments.every((p) => isNum(p.amount) && p.amount !== 0);
  const valid =
    validPayments &&
    validDeductions(deductions) &&
    (!useOverride || isNum(override)) &&
    transport.every((r) => r.trips === null || r.trips >= 0);

  const totals = computeHsttTotals({ equipment, transport, vatPercent, deductions: deductionTotals(deductions) });
  const rows: LedgerPayment[] = payments
    .filter((p) => isNum(p.amount))
    .map((p) => ({ date: p.date || null, text: p.text, amount: p.amount as number }));
  const paid = rows.reduce((s, p) => s + p.amount, 0);
  const history: DebtHistory | null = useOverride
    ? isNum(override)
      ? { base: { kind: "override", month, amount: override }, periods: [] }
      : null
    : chainHistory;
  const ledger = history
    ? xncnLedger({
        month,
        advances,
        history,
        current: { afterTax: totals.afterTax, paid, invoiceNo, invoiceDate: invoiceDate || null, payments: rows },
      })
    : null;

  const payload = {
    calc_id: calcId,
    paid_in_period: paid,
    opening_debt_override: useOverride && isNum(override) ? override : null,
    note,
    transport: transport.map((r) => ({
      transport_price_id: r.priceId,
      trips: r.trips,
      cumulative_trips: r.cumulativeTrips,
      charge_mode: r.chargeMode,
      note: r.note,
    })),
    deductions: deductions.map((d) => ({ label: d.label, amount: d.amount ?? 0 })),
    invoice_no: invoiceNo,
    invoice_date: invoiceDate,
    payments: payments.map((p) => ({ paid_on: p.date, description: p.text, amount: p.amount ?? 0 })),
  };
  const defaultPaymentText = customerShort.trim() ? t("paymentDefaultText", { customer: customerShort.trim() }) : "";

  return (
    <Card data-tour="calc-period-inputs">
      <CardHeader>
        <CardTitle>{t("xncnPeriodTitle", { month: fmtMonth(month) })}</CardTitle>
        <p className="mt-1 text-sm text-slate-500">{t("xncnPeriodSubtitle")}</p>
      </CardHeader>
      <CardBody>
        <form {...formProps} className="space-y-6">
          <input type="hidden" name="payload" value={JSON.stringify(payload)} />
          <LockNotice block={block} isAdmin={isAdmin} />
          {state.success && <Alert tone="success">{state.success}</Alert>}
          {state.error && <Alert tone="error">{state.error}</Alert>}

          <fieldset disabled={readOnly} className="min-w-0 space-y-6">
            <TransportSection transport={transport} onChange={setRow} />
            <DeductionsSection deductions={deductions} onChange={setDeductions} readOnly={readOnly} />

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">{t("invoiceSection")}</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("invoiceNo")} htmlFor="invoice_no">
                  <Input id="invoice_no" value={invoiceNo} maxLength={50} onChange={(e) => setInvoiceNo(e.target.value)} />
                </Field>
                <Field label={t("invoiceDate")} htmlFor="invoice_date">
                  <Input id="invoice_date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
                </Field>
              </div>
              <p className="text-xs text-slate-500">{t("invoiceHint", { month: fmtMonth(month) })}</p>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">{t("paymentsSection")}</h3>
              {payments.length === 0 && <p className="text-sm text-slate-500">{t("noPayments")}</p>}
              {payments.map((p) => (
                <div key={p.key} className="flex flex-wrap items-start gap-2">
                  <Input
                    type="date"
                    value={p.date}
                    onChange={(e) => setPayment(p.key, { date: e.target.value })}
                    aria-label={t("paymentDate")}
                    className="min-w-0 flex-[1_1_9rem]"
                  />
                  <Input
                    value={p.text}
                    maxLength={300}
                    onChange={(e) => setPayment(p.key, { text: e.target.value })}
                    placeholder={t("paymentTextPlaceholder", { month: fmtMonth(month) })}
                    aria-label={t("paymentText")}
                    className="min-w-0 flex-[3_1_14rem]"
                  />
                  <div className="min-w-0 flex-[1_1_10rem]">
                    <MoneyInput
                      defaultValue={p.amount}
                      onValue={(v) => setPayment(p.key, { amount: v })}
                      allowNegative
                      ariaLabel={t("paymentAmount")}
                    />
                  </div>
                  {!readOnly && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-1 w-8 px-0"
                      aria-label={t("remove")}
                      title={t("remove")}
                      onClick={() => setPayments((ps) => ps.filter((x) => x.key !== p.key))}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {!readOnly && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setPayments((ps) => [...ps, { key: newKey("p"), date: "", text: defaultPaymentText, amount: null }])
                    }
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                    {t("addPayment")}
                  </Button>
                )}
                <p className="ml-auto text-sm text-slate-600">
                  {t("paymentsTotal")}: <span className="font-semibold tabular-nums text-slate-900">{formatNumber(paid)}đ</span>
                </p>
              </div>
            </section>

            <section className="grid gap-4 sm:grid-cols-2">
              <OpeningDebtField
                label={t("carriedDebtLabel")}
                chainOpening={chainOpening}
                useOverride={useOverride}
                onUseOverride={setUseOverride}
                override={override}
                onOverride={setOverride}
              />
              <Field label={t("periodNote")} htmlFor="period_note">
                <Textarea id="period_note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </section>
          </fieldset>

          <section className="rounded-xl border border-primary/30 bg-primary/5 p-4" data-tour="calc-totals">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">{t("totalsTitle")}</h3>
            <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
              <Total label={t("equipmentTotal")} value={totals.equipment} />
              <Total label={t("transportTotal")} value={totals.transport} />
              <Total label={t("beforeTax")} value={totals.beforeTax} />
              <Total label={t("vat", { rate: String(vatPercent).replace(".", ",") })} value={totals.vat} />
              {totals.deductions > 0 && <Total label={t("deductionsTotal")} value={-totals.deductions} />}
              <Total label={t("afterTax")} value={totals.afterTax} strong />
            </dl>
            <p className="mt-3 text-sm italic text-slate-700">
              {t("inWords")}: {amountInWords(totals.afterTax)}
            </p>
          </section>

          <LedgerPreview ledger={ledger} asOf={dmy(periodTo)} />

          {!readOnly && (
            <Button type="submit" loading={pending} disabled={!valid}>
              {t("savePeriod")}
            </Button>
          )}
        </form>
      </CardBody>
    </Card>
  );
}

/** The Biên bản xác nhận công nợ as it will be printed (sections 1–4). */
function LedgerPreview({ ledger, asOf }: { ledger: ReturnType<typeof xncnLedger> | null; asOf: string }) {
  const t = useTranslations("Hstt");
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4" data-tour="calc-xncn-preview">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-900">{t("ledgerTitle")}</h3>
      <p className="text-xs text-slate-500">{t("ledgerAsOf", { date: asOf })}</p>
      {!ledger ? (
        <p className="mt-3 text-sm text-amber-800">{t("ledgerUnknown")}</p>
      ) : (
        <div className="mt-3 divide-y divide-slate-200 border-y border-slate-200 text-sm">
          <LedgerSection n={1} title={t("ledgerAdvances")} lines={ledger.advances} note="(1)" />
          <LedgerSection n={2} title={t("ledgerIncreases")} lines={ledger.increases} note="(2)" />
          <LedgerSection n={3} title={t("ledgerDecreases")} lines={ledger.decreases} note="(3)" />
          <div className="flex items-baseline gap-3 py-2 font-bold text-slate-900">
            <span className="w-6 shrink-0 text-center">4</span>
            <span className="min-w-0 flex-1 uppercase">{t("ledgerRemaining")}</span>
            <span className="tabular-nums">{formatNumber(ledger.closing)}đ</span>
          </div>
        </div>
      )}
      {ledger && (
        <div className="mt-2 space-y-0.5 text-sm italic text-slate-700">
          <p>
            {t("inWords")}: {amountInWords(ledger.closing)}
          </p>
          <p>{t("ledgerNotDeducted", { amount: formatNumber(ledgerTotal(ledger.advances)) })}</p>
        </div>
      )}
    </section>
  );
}

function LedgerSection({ n, title, lines, note }: { n: number; title: string; lines: LedgerLine[]; note: string }) {
  const t = useTranslations("Hstt");
  return (
    <div className="py-2">
      <div className="flex items-baseline gap-3 font-semibold text-slate-900">
        <span className="w-6 shrink-0 text-center">{n}</span>
        <span className="min-w-0 flex-1">
          {title} <span className="font-normal text-slate-400">{note}</span>
        </span>
        <span className="tabular-nums">{formatNumber(ledgerTotal(lines))}đ</span>
      </div>
      <ul className="mt-1 space-y-0.5">
        {lines.map((l, i) => (
          <li key={i} className="flex items-baseline gap-3 italic text-slate-700">
            <span className="w-6 shrink-0" />
            <span className="w-20 shrink-0 text-xs tabular-nums text-slate-500">{l.date ? dmy(l.date) : "—"}</span>
            <span className="min-w-0 flex-1 break-words">
              {l.text}
              {l.current && <span className="ml-1 not-italic text-xs font-medium text-primary">{t("ledgerThisPeriod")}</span>}
            </span>
            <span className="tabular-nums">{formatNumber(l.amount)}đ</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
