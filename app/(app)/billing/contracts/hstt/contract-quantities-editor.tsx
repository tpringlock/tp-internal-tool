"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { saveContractQuantities } from "@/app/actions/billing-lots";
import type { FormState } from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { useFormAction } from "@/components/ui/use-form-action";

export interface QuantityRow {
  ma_vt: string;
  source: "contract" | "appendix";
  doc_no: string;
  doc_date: string | null;
  qty: number | null;
  note: string;
}

let nextKey = 0;
const withKey = (r: QuantityRow) => ({ ...r, key: `q${nextKey++}` });

/**
 * A6 P4 (0057): quantity of each MISA code in the contract and each appendix,
 * and the rent days of the contract value ({{hd.*}} of the lot tables).
 */
export function ContractQuantitiesEditor({
  contractId,
  rows: initial,
  rentDays: initialDays,
  codes,
  readOnly,
}: {
  contractId: string;
  rows: QuantityRow[];
  rentDays: number | null;
  /** The contract's price rows: code and printed name. */
  codes: { ma_vt: string; label: string }[];
  readOnly: boolean;
}) {
  const t = useTranslations("Hstt");
  const [rows, setRows] = useState(() => initial.map(withKey));
  const [days, setDays] = useState(initialDays === null ? "" : String(initialDays));
  const [state, formProps, pending] = useFormAction<FormState>(saveContractQuantities, {});
  const set = (key: string, patch: Partial<QuantityRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const invalid = rows.some((r) => !r.ma_vt || r.qty === null || Number.isNaN(r.qty) || r.qty === 0);
  const payload = {
    rent_days: days.trim() === "" ? null : Number(days),
    items: rows.map((r) => ({
      ma_vt: r.ma_vt,
      source: r.source,
      doc_no: r.doc_no,
      doc_date: r.doc_date ?? "",
      qty: r.qty ?? 0,
      note: r.note,
    })),
  };
  const known = new Set(codes.map((c) => c.ma_vt));

  return (
    <form {...formProps} className="space-y-4">
      <input type="hidden" name="contract_id" value={contractId} />
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      {state.success && <Alert tone="success">{state.success}</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}

      <label className="block max-w-xs text-sm">
        <span className="font-medium text-slate-700">{t("lots.rentDays")}</span>
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={3650}
          value={days}
          onChange={(e) => setDays(e.target.value)}
          disabled={readOnly}
          className="mt-1"
        />
        <span className="mt-1 block text-xs text-slate-500">{t("lots.rentDaysHint")}</span>
      </label>

      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{t("lots.noQuantities")}</p>
      ) : (
        <table className="responsive-table w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-slate-500">
              <th className="py-2 pr-3 font-medium">{t("lots.maVt")}</th>
              <th className="w-32 py-2 pr-3 font-medium">{t("lots.source")}</th>
              <th className="w-40 py-2 pr-3 font-medium">{t("lots.docNo")}</th>
              <th className="w-40 py-2 pr-3 font-medium">{t("lots.docDate")}</th>
              <th className="w-32 py-2 pr-3 text-right font-medium">{t("lots.qty")}</th>
              <th className="py-2 pr-3 font-medium">{t("lots.note")}</th>
              {!readOnly && <th className="w-10 py-2" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-slate-50 last:border-0">
                <td data-label={t("lots.maVt")} className="py-2 pr-3">
                  <Select
                    value={r.ma_vt}
                    onChange={(e) => set(r.key, { ma_vt: e.target.value })}
                    disabled={readOnly}
                    aria-label={t("lots.maVt")}
                  >
                    <option value="">{t("lots.pickCode")}</option>
                    {!known.has(r.ma_vt) && r.ma_vt && <option value={r.ma_vt}>{r.ma_vt}</option>}
                    {codes.map((c) => (
                      <option key={c.ma_vt} value={c.ma_vt}>
                        {c.ma_vt} – {c.label}
                      </option>
                    ))}
                  </Select>
                </td>
                <td data-label={t("lots.source")} className="py-2 pr-3">
                  <Select
                    value={r.source}
                    onChange={(e) => set(r.key, { source: e.target.value === "appendix" ? "appendix" : "contract" })}
                    disabled={readOnly}
                    aria-label={t("lots.source")}
                  >
                    <option value="contract">{t("lots.sourceContract")}</option>
                    <option value="appendix">{t("lots.sourceAppendix")}</option>
                  </Select>
                </td>
                <td data-label={t("lots.docNo")} className="py-2 pr-3">
                  <Input
                    value={r.doc_no}
                    onChange={(e) => set(r.key, { doc_no: e.target.value })}
                    disabled={readOnly}
                    aria-label={t("lots.docNo")}
                    maxLength={50}
                  />
                </td>
                <td data-label={t("lots.docDate")} className="py-2 pr-3">
                  <Input
                    type="date"
                    value={r.doc_date ?? ""}
                    onChange={(e) => set(r.key, { doc_date: e.target.value || null })}
                    disabled={readOnly}
                    aria-label={t("lots.docDate")}
                  />
                </td>
                <td data-label={t("lots.qty")} className="py-2 pr-3">
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    className="text-right"
                    value={r.qty ?? ""}
                    onChange={(e) => set(r.key, { qty: e.target.value === "" ? null : Number(e.target.value) })}
                    disabled={readOnly}
                    aria-label={t("lots.qty")}
                    required
                  />
                </td>
                <td data-label={t("lots.note")} className="py-2 pr-3">
                  <Input
                    value={r.note}
                    onChange={(e) => set(r.key, { note: e.target.value })}
                    disabled={readOnly}
                    aria-label={t("lots.note")}
                    maxLength={300}
                  />
                </td>
                {!readOnly && (
                  <td className="py-2 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-8 px-0"
                      aria-label={t("remove")}
                      title={t("remove")}
                      onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setRows((rs) => [
                ...rs,
                withKey({ ma_vt: "", source: "contract", doc_no: rs.at(-1)?.doc_no ?? "", doc_date: rs.at(-1)?.doc_date ?? null, qty: null, note: "" }),
              ])
            }
          >
            <Plus className="h-4 w-4" aria-hidden />
            {t("lots.addQuantity")}
          </Button>
          <Button type="submit" size="sm" loading={pending} disabled={invalid}>
            {t("save")}
          </Button>
        </div>
      )}
    </form>
  );
}
