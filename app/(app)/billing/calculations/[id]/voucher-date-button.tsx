"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarClock } from "lucide-react";
import { deleteVoucherDate, saveVoucherDate } from "@/app/actions/billing";
import type { FormState } from "@/app/actions/auth";
import { formatVnDate } from "@/lib/billing/dates";
import { chargeDateFor, type VoucherDirection } from "@/lib/billing/voucher-overrides";
import type { IsoDate, Period } from "@/lib/billing/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { useFormAction } from "@/components/ui/use-form-action";

/**
 * "Sửa ngày" on one voucher line of a draft calculation (A2): the date the
 * customer is billed from (delivery) or through (return), with a required
 * note. Saving recalculates into a new draft and opens it.
 */
export function VoucherDateButton({
  calcId,
  soCt,
  originalDate,
  engineDate,
  direction,
  period,
  current,
}: {
  calcId: string;
  soCt: string;
  /** Voucher date before any manual change (Ngày chứng từ). */
  originalDate: IsoDate;
  /** Date the line is billed on now (manual date, or the contract's day rule, A3). */
  engineDate: IsoDate;
  direction: VoucherDirection;
  period: Period;
  /** The manual date already set (its note). */
  current: { note: string } | null;
}) {
  const t = useTranslations("Billing");
  const [open, setOpen] = useState(false);
  const [state, formProps, pending] = useFormAction<FormState>(saveVoucherDate, {});
  const [removeState, removeProps, removing] = useFormAction<FormState>(deleteVoucherDate, {});
  const defaultCharge = chargeDateFor(direction, engineDate);
  const label = direction === "giao" ? t("voucherDateFrom") : t("voucherDateThrough");

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 h-7 gap-1 px-2 text-xs text-primary"
        onClick={() => setOpen(true)}
      >
        <CalendarClock className="h-3.5 w-3.5" aria-hidden />
        {current ? t("voucherDateEdit") : t("voucherDateSet")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("voucherDateTitle", { ref: soCt })}>
        <form {...formProps} className="space-y-4">
          <input type="hidden" name="calc_id" value={calcId} />
          <input type="hidden" name="so_ct" value={soCt} />
          <input type="hidden" name="original_date" value={originalDate} />
          <input type="hidden" name="direction" value={direction} />
          <p className="text-sm text-slate-600">
            {t(direction === "giao" ? "voucherDateIntroGiao" : "voucherDateIntroTra", { date: formatVnDate(originalDate) })}
          </p>
          <Field
            label={label}
            error={state.fieldErrors?.charge_date?.[0]}
            hint={t("voucherDatePeriodHint", { from: formatVnDate(period.from), to: formatVnDate(period.to) })}
          >
            <Input
              type="date"
              name="charge_date"
              required
              min={period.from}
              max={period.to}
              defaultValue={defaultCharge}
            />
          </Field>
          <Field label={t("voucherDateNote")} error={state.fieldErrors?.note?.[0]} hint={t("voucherDateNoteHint")}>
            <Textarea name="note" required maxLength={500} rows={3} defaultValue={current?.note ?? ""} />
          </Field>
          <p className="text-xs text-slate-500">{t("voucherDateRecompute")}</p>
          {state.error && <Alert tone="error">{state.error}</Alert>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={pending || removing}>
              {t("voucherDateSave")}
            </Button>
          </div>
        </form>
        {current && (
          <form {...removeProps} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
            <input type="hidden" name="calc_id" value={calcId} />
            <input type="hidden" name="so_ct" value={soCt} />
            <input type="hidden" name="original_date" value={originalDate} />
            {removeState.error && <Alert tone="error">{removeState.error}</Alert>}
            <Button type="submit" variant="ghost" size="sm" className="text-red-600" disabled={pending || removing}>
              {t("voucherDateRemove", { date: formatVnDate(originalDate) })}
            </Button>
          </form>
        )}
      </Dialog>
    </>
  );
}
