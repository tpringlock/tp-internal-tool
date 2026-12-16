"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { saveHandPeriod } from "@/app/actions/billing-lots";
import type { FormState } from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFormAction } from "@/components/ui/use-form-action";

interface Range {
  from: string;
  to: string;
  reason: string;
}

let nextKey = 0;
const withKey = (r: Range) => ({ ...r, key: `r${nextKey++}` });

/**
 * Adjustments of one period billed by hand (billing_hand_periods, 0057):
 * days not billed, trips of each vehicle, a note. Saving an empty form
 * removes the row (the period goes back to the plain formula).
 */
export function HandPeriodForm({
  contractId,
  month,
  ranges: initialRanges,
  vehicles,
  note: initialNote,
  suggested,
  readOnly,
}: {
  contractId: string;
  month: string;
  ranges: Range[];
  vehicles: { name: string; unit_price: number; trips: number }[];
  note: string;
  /** Range that would reproduce the invoice (from the gap cases), if any. */
  suggested: { from: string; to: string; reason: string } | null;
  readOnly: boolean;
}) {
  const t = useTranslations("Hstt");
  const [ranges, setRanges] = useState(() => initialRanges.map(withKey));
  const [trips, setTrips] = useState(() => vehicles.map((v) => String(v.trips || "")));
  const [note, setNote] = useState(initialNote);
  const [state, formProps, pending] = useFormAction<FormState>(saveHandPeriod, {});
  const setRange = (key: string, patch: Partial<Range>) =>
    setRanges((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const payload = {
    contract_id: contractId,
    period_month: month,
    note,
    excluded_ranges: ranges.map((r) => ({ from: r.from, to: r.to, reason: r.reason })),
    transport: vehicles.map((v, i) => ({ name: v.name, unit_price: v.unit_price, trips: Number(trips[i] || 0) })),
  };
  const invalid = ranges.some((r) => !r.from || !r.to || r.from > r.to);
  const hasSuggested = suggested && ranges.some((r) => r.from === suggested.from && r.to === suggested.to);

  return (
    <form {...formProps} className="space-y-3">
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      {state.success && <Alert tone="success">{state.success}</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">{t("lots.excluded")}</p>
        {ranges.map((r) => (
          <div key={r.key} className="flex flex-wrap items-end gap-2">
            <Input
              type="date"
              value={r.from}
              onChange={(e) => setRange(r.key, { from: e.target.value })}
              disabled={readOnly}
              aria-label={t("lots.from")}
              className="w-40"
            />
            <Input
              type="date"
              value={r.to}
              onChange={(e) => setRange(r.key, { to: e.target.value })}
              disabled={readOnly}
              aria-label={t("lots.to")}
              className="w-40"
            />
            <Input
              value={r.reason}
              onChange={(e) => setRange(r.key, { reason: e.target.value })}
              disabled={readOnly}
              aria-label={t("lots.reason")}
              placeholder={t("lots.reason")}
              className="min-w-0 flex-1"
              maxLength={200}
            />
            {!readOnly && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-8 px-0"
                aria-label={t("remove")}
                title={t("remove")}
                onClick={() => setRanges((rs) => rs.filter((x) => x.key !== r.key))}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            )}
          </div>
        ))}
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setRanges((rs) => [...rs, withKey({ from: "", to: "", reason: "" })])}
            >
              <Plus className="h-4 w-4" aria-hidden />
              {t("lots.addRange")}
            </Button>
            {suggested && !hasSuggested && (
              <Button type="button" variant="secondary" size="sm" onClick={() => setRanges((rs) => [...rs, withKey(suggested)])}>
                {t("lots.suggest", { from: suggested.from, to: suggested.to })}
              </Button>
            )}
          </div>
        )}
      </div>

      {vehicles.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-700">{t("lots.trips")}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {vehicles.map((v, i) => (
              <label key={v.name} className="text-sm text-slate-600">
                {v.name}
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={trips[i]}
                  onChange={(e) => setTrips((ts) => ts.map((x, j) => (j === i ? e.target.value : x)))}
                  disabled={readOnly}
                  className="mt-1"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        disabled={readOnly}
        aria-label={t("lots.handNote")}
        placeholder={t("lots.handNote")}
        maxLength={500}
      />
      {!readOnly && (
        <Button type="submit" size="sm" loading={pending} disabled={invalid}>
          {t("save")}
        </Button>
      )}
    </form>
  );
}
