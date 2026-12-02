"use client";

import { useTranslations } from "next-intl";
import { Lock, Plus, Trash2 } from "lucide-react";
import type { HsttTransportRow, OpeningDebtSource, PeriodEditBlock } from "@/lib/billing/hstt-data";
import type { HsttChargeMode } from "@/lib/billing/hstt-totals";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { MoneyInput } from "../../money-input";

/**
 * Pieces shared by the two "Dữ liệu kỳ" forms of a calculation page (flow
 * Xác nhận công nợ and flow Đối chiếu công nợ): transport, deductions, lock
 * notice, opening debt and the totals rows.
 */

export const fmtMonth = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
export const isNum = (v: number | null): v is number => v !== null && !Number.isNaN(v);

let nextKey = 0;
export const newKey = (prefix: string) => `${prefix}${nextKey++}`;

export interface DeductionDraft {
  key: string;
  label: string;
  amount: number | null;
}

export const toDeductionDrafts = (ds: readonly { label: string; amount: number }[]): DeductionDraft[] =>
  ds.map((d) => ({ ...d, key: newKey("d") }));

export const validDeductions = (ds: readonly DeductionDraft[]) =>
  ds.every((d) => d.label.trim() && isNum(d.amount) && d.amount > 0);

export const deductionTotals = (ds: readonly DeductionDraft[]) =>
  ds.filter((d) => isNum(d.amount)).map((d) => ({ label: d.label, amount: d.amount as number }));

const intOrNull = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.trunc(Number(v))) || 0);

export function LockNotice({ block, isAdmin }: { block: PeriodEditBlock | null; isAdmin: boolean }) {
  const t = useTranslations("Hstt");
  if (!block || block === "viewer") return null;
  return (
    <Alert tone="info" className="flex items-start gap-2">
      <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>
        {t(`lock.${block}`)}
        {block === "locked" && ` ${isAdmin ? t("lockedHintAdmin") : t("lockedHint")}`}
      </span>
    </Alert>
  );
}

export function TransportSection({
  transport,
  onChange,
}: {
  transport: HsttTransportRow[];
  onChange: (priceId: string, patch: Partial<HsttTransportRow>) => void;
}) {
  const t = useTranslations("Hstt");
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-900">{t("transportSection")}</h3>
      {transport.length === 0 ? (
        <p className="text-sm text-slate-500">{t("noTransportPrices")}</p>
      ) : (
        <table className="responsive-table w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-slate-500">
              <th className="py-2 pr-3 font-medium">{t("vehicleName")}</th>
              <th className="w-24 py-2 pr-3 text-right font-medium">{t("transportTrips")}</th>
              <th className="w-24 py-2 pr-3 text-right font-medium">{t("transportCumulative")}</th>
              <th className="w-36 py-2 pr-3 font-medium">{t("chargeMode")}</th>
              <th className="py-2 pr-3 font-medium">{t("transportNote")}</th>
              <th className="w-32 py-2 text-right font-medium">{t("amount")}</th>
            </tr>
          </thead>
          <tbody>
            {transport.map((r) => {
              const amount = r.chargeMode === "now" && r.trips ? r.trips * r.unitPrice : null;
              return (
                <tr key={r.priceId} className="border-b border-slate-50 last:border-0">
                  <td data-label={t("vehicleName")} className="py-2 pr-3">
                    <span className="font-medium text-slate-900">{r.name}</span>
                    <span className="block text-xs text-slate-500">
                      {t("pricePerTrip", { price: formatNumber(r.unitPrice), unit: r.unit.toLowerCase() })}
                    </span>
                  </td>
                  <td data-label={t("transportTrips")} className="py-2 pr-3">
                    <Input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={r.trips ?? ""}
                      onChange={(e) => onChange(r.priceId, { trips: intOrNull(e.target.value) })}
                      aria-label={t("transportTrips")}
                      className="text-right tabular-nums"
                    />
                  </td>
                  <td data-label={t("transportCumulative")} className="py-2 pr-3">
                    <Input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={r.cumulativeTrips ?? ""}
                      onChange={(e) => onChange(r.priceId, { cumulativeTrips: intOrNull(e.target.value) })}
                      aria-label={t("transportCumulative")}
                      className="text-right tabular-nums"
                    />
                  </td>
                  <td data-label={t("chargeMode")} className="py-2 pr-3">
                    <Select
                      value={r.chargeMode}
                      onChange={(e) => onChange(r.priceId, { chargeMode: e.target.value as HsttChargeMode })}
                      aria-label={t("chargeMode")}
                    >
                      <option value="now">{t("chargeNow")}</option>
                      <option value="end_of_term">{t("chargeEnd")}</option>
                    </Select>
                  </td>
                  <td data-label={t("transportNote")} className="py-2 pr-3">
                    <Input
                      value={r.note}
                      onChange={(e) => onChange(r.priceId, { note: e.target.value })}
                      aria-label={t("transportNote")}
                    />
                  </td>
                  <td data-label={t("amount")} className="py-2 tabular-nums md:text-right">
                    {amount === null ? "—" : `${formatNumber(amount)}đ`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function DeductionsSection({
  deductions,
  onChange,
  readOnly,
}: {
  deductions: DeductionDraft[];
  onChange: (update: (ds: DeductionDraft[]) => DeductionDraft[]) => void;
  readOnly: boolean;
}) {
  const t = useTranslations("Hstt");
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-900">{t("deductionsTitle")}</h3>
      {deductions.length === 0 && <p className="text-sm text-slate-500">{t("noDeductions")}</p>}
      {deductions.map((d) => (
        <div key={d.key} className="flex flex-wrap items-start gap-2">
          <Input
            value={d.label}
            onChange={(e) => onChange((ds) => ds.map((x) => (x.key === d.key ? { ...x, label: e.target.value } : x)))}
            placeholder={t("deductionLabel")}
            aria-label={t("deductionLabel")}
            className="min-w-0 flex-[2_1_14rem]"
          />
          <div className="min-w-0 flex-[1_1_10rem]">
            <MoneyInput
              defaultValue={d.amount}
              onValue={(v) => onChange((ds) => ds.map((x) => (x.key === d.key ? { ...x, amount: v } : x)))}
              ariaLabel={t("deductionAmount")}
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
              onClick={() => onChange((ds) => ds.filter((x) => x.key !== d.key))}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </Button>
          )}
        </div>
      ))}
      {!readOnly && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onChange((ds) => [...ds, { label: "", amount: null, key: newKey("d") }])}
        >
          <Plus className="h-4 w-4" aria-hidden />
          {t("addDeduction")}
        </Button>
      )}
    </section>
  );
}

/** Opening debt of the chain, with the option to type it over. */
export function OpeningDebtField({
  label,
  chainOpening,
  useOverride,
  onUseOverride,
  override,
  onOverride,
}: {
  label: string;
  chainOpening: { value: number | null; source: OpeningDebtSource };
  useOverride: boolean;
  onUseOverride: (v: boolean) => void;
  override: number | null;
  onOverride: (v: number | null) => void;
}) {
  const t = useTranslations("Hstt");
  const s = chainOpening.source;
  const sourceText =
    s.kind === "previous"
      ? t("openingFrom.previous", { month: fmtMonth(s.month) })
      : s.kind === "initial"
        ? t("openingFrom.initial", { month: fmtMonth(s.month) })
        : s.kind === "missing"
          ? s.month
            ? t("openingFrom.missing", { month: fmtMonth(s.month) })
            : t("openingFrom.none")
          : s.kind === "manual"
            ? t("openingFrom.manual", { month: fmtMonth(s.month) })
            : t("openingFrom.override");
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="text-sm">
        <span className="font-semibold tabular-nums text-slate-900">
          {chainOpening.value === null ? "—" : `${formatNumber(chainOpening.value)}đ`}
        </span>
        <span className="block text-xs text-slate-500">{sourceText}</span>
      </p>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={useOverride} onChange={(e) => onUseOverride(e.target.checked)} />
        {t("overrideOpening")}
      </label>
      {useOverride && (
        <MoneyInput defaultValue={override} onValue={onOverride} allowNegative ariaLabel={t("overrideOpening")} />
      )}
    </div>
  );
}

export function Total({ label, value, strong = false }: { label: string; value: number | null; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-primary/10 py-1">
      <dt className={strong ? "font-semibold text-slate-900" : "text-slate-600"}>{label}</dt>
      <dd className={cn("tabular-nums", strong ? "font-bold text-slate-900" : "text-slate-800")}>
        {value === null ? "—" : `${formatNumber(value)}đ`}
      </dd>
    </div>
  );
}
