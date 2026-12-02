"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { savePeriodInputs } from "@/app/actions/billing-hstt";
import type { FormState } from "@/app/actions/auth";
import type { HsttTransportRow, OpeningDebtSource, PeriodEditBlock } from "@/lib/billing/hstt-data";
import { closingDebt, computeHsttTotals } from "@/lib/billing/hstt-totals";
import { amountInWords } from "@/lib/billing/number-to-words";
import { formatNumber } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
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
  toDeductionDrafts,
  validDeductions,
} from "./period-sections";

/**
 * "Dữ liệu kỳ" of the Đối chiếu công nợ flow (chosen in the page header):
 * transport trips per vehicle, after-VAT deductions, Bên A's payment of the
 * period as one total and the opening debt (computed from the confirmed
 * periods, or typed over), with the HSTT totals previewed live. When the
 * period has payment rows (entered in the Xác nhận công nợ flow) the payment
 * is their sum and is read-only here. Read-only when `block` is set; the
 * server action enforces the same rule.
 */
export function PeriodInputsForm({
  calcId,
  month,
  block,
  isAdmin,
  equipment,
  vatPercent,
  advancesTotal,
  transport: initialTransport,
  deductions: initialDeductions,
  paid: initialPaid,
  paidFromRows,
  override: initialOverride,
  note: initialNote,
  chainOpening,
}: {
  calcId: string;
  month: string;
  block: PeriodEditBlock | null;
  isAdmin: boolean;
  equipment: number;
  vatPercent: number;
  advancesTotal: number;
  transport: HsttTransportRow[];
  deductions: { label: string; amount: number }[];
  paid: number;
  /** The payment is the sum of the period's payment rows (not editable here). */
  paidFromRows: boolean;
  override: number | null;
  note: string;
  chainOpening: { value: number | null; source: OpeningDebtSource };
}) {
  const t = useTranslations("Hstt");
  const readOnly = block !== null;
  const [state, formProps, pending] = useFormAction<FormState>(savePeriodInputs, {});

  const [transport, setTransport] = useState(() => initialTransport.map((r) => ({ ...r })));
  const [deductions, setDeductions] = useState(() => toDeductionDrafts(initialDeductions));
  const [paid, setPaid] = useState<number | null>(initialPaid);
  const [useOverride, setUseOverride] = useState(initialOverride !== null);
  const [override, setOverride] = useState<number | null>(initialOverride);
  const [note, setNote] = useState(initialNote);

  const setRow = (priceId: string, patch: Partial<HsttTransportRow>) =>
    setTransport((rs) => rs.map((r) => (r.priceId === priceId ? { ...r, ...patch } : r)));

  const valid =
    isNum(paid) &&
    validDeductions(deductions) &&
    (!useOverride || isNum(override)) &&
    transport.every((r) => r.trips === null || r.trips >= 0);

  const totals = computeHsttTotals({ equipment, transport, vatPercent, deductions: deductionTotals(deductions) });
  const opening = useOverride ? (isNum(override) ? override : null) : chainOpening.value;
  const closing = opening === null || !isNum(paid) ? null : closingDebt({ opening, incurred: totals.afterTax, paid });

  const payload = {
    calc_id: calcId,
    paid_in_period: isNum(paid) ? paid : 0,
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
  };

  return (
    <Card data-tour="calc-period-inputs">
      <CardHeader>
        <CardTitle>{t("periodTitle", { month: fmtMonth(month) })}</CardTitle>
        <p className="mt-1 text-sm text-slate-500">{t("periodSubtitle")}</p>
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

            <section className="grid gap-4 sm:grid-cols-2">
              <Field label={t("paidInPeriod")} htmlFor="paid_in_period">
                {paidFromRows ? (
                  <p className="text-sm">
                    <span className="font-semibold tabular-nums text-slate-900">{formatNumber(initialPaid)}đ</span>
                    <span className="block text-xs text-slate-500">{t("paidFromRows")}</span>
                  </p>
                ) : (
                  <MoneyInput id="paid_in_period" defaultValue={initialPaid} onValue={setPaid} allowNegative />
                )}
              </Field>
              <OpeningDebtField
                label={t("openingDebtLabel")}
                chainOpening={chainOpening}
                useOverride={useOverride}
                onUseOverride={setUseOverride}
                override={override}
                onOverride={setOverride}
              />
              <div className="sm:col-span-2">
                <Field label={t("periodNote")} htmlFor="period_note">
                  <Textarea id="period_note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
                </Field>
              </div>
            </section>
          </fieldset>

          <section className="rounded-xl border border-primary/30 bg-primary/5 p-4" data-tour="calc-totals">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">{t("totalsTitle")}</h3>
            <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
              <Total label={t("equipmentTotal")} value={totals.equipment} />
              <Total label={t("transportTotal")} value={totals.transport} />
              <Total label={t("beforeTax")} value={totals.beforeTax} strong />
              <Total label={t("vat", { rate: String(vatPercent).replace(".", ",") })} value={totals.vat} />
              {totals.deductions > 0 && <Total label={t("deductionsTotal")} value={-totals.deductions} />}
              <Total label={t("afterTax")} value={totals.afterTax} strong />
              <Total label={t("advancesShown")} value={advancesTotal} />
              <Total label={t("openingDebtLabel")} value={opening} />
              <Total label={t("paidInPeriod")} value={isNum(paid) ? paid : null} />
              <Total label={t("closingDebt")} value={closing} strong />
            </dl>
            <p className="mt-3 text-sm italic text-slate-700">
              {t("inWords")}: {amountInWords(totals.afterTax)}
            </p>
          </section>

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
