"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardPaste, Plus, Trash2 } from "lucide-react";
import { saveDebtHistory } from "@/app/actions/billing-hstt";
import type { FormState } from "@/app/actions/auth";
import { parseDebtHistoryPaste } from "@/lib/billing/debt-history-paste";
import { debtHistoryTotal } from "@/lib/billing/hstt-ledger";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { MoneyInput } from "../../money-input";
import { useFormAction } from "@/components/ui/use-form-action";

export type DebtHistoryKind = "invoice" | "payment";

export interface DebtHistoryRow {
  kind: DebtHistoryKind;
  happened_on: string | null;
  doc_no: string;
  description: string;
  amount: number | null;
}

type Draft = DebtHistoryRow & { key: string };

let nextKey = 0;
const withKey = (r: DebtHistoryRow): Draft => ({ ...r, key: `h${nextKey++}` });
const fmtMonth = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
const isNum = (v: number | null): v is number => v !== null && !Number.isNaN(v);

/**
 * The debt kept by hand before the app (0047): every invoice and payment up to
 * the opening-debt month, which the Biên bản xác nhận công nợ prints line by
 * line instead of "Công nợ đến hết tháng …". Rows can be pasted from the
 * hand-made statement (Ngày tháng | Nội dung | Số tiền). Saving needs
 * Σ invoices - Σ payments = the opening debt; the action checks it again.
 */
export function DebtHistoryEditor({
  contractId,
  rows: initial,
  openingDebt,
  openingMonth,
  readOnly,
}: {
  contractId: string;
  rows: DebtHistoryRow[];
  openingDebt: number | null;
  openingMonth: string | null;
  readOnly: boolean;
}) {
  const t = useTranslations("Hstt");
  const [rows, setRows] = useState(() => initial.map(withKey));
  const [paste, setPaste] = useState<{ kind: DebtHistoryKind; text: string; skipped: number[] } | null>(null);
  const [state, formProps, pending] = useFormAction<FormState>(saveDebtHistory, {});

  const set = (key: string, patch: Partial<DebtHistoryRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const invalid = rows.some((r) => !isNum(r.amount) || r.amount === 0);
  const sum = (kind: DebtHistoryKind) =>
    rows.reduce((s, r) => s + (r.kind === kind && isNum(r.amount) ? r.amount : 0), 0);
  const total = debtHistoryTotal(rows.map((r) => ({ kind: r.kind, amount: isNum(r.amount) ? r.amount : 0 })));
  const matches = openingDebt !== null && total === openingDebt;
  const canSave = !invalid && (rows.length === 0 || matches);

  const payload = {
    items: rows.map((r) => ({
      kind: r.kind,
      happened_on: r.happened_on,
      doc_no: r.kind === "invoice" ? r.doc_no : "",
      description: r.description,
      amount: r.amount ?? 0,
    })),
  };

  const applyPaste = () => {
    if (!paste) return;
    const { lines, skipped } = parseDebtHistoryPaste(paste.text);
    const kind = paste.kind;
    setRows((rs) => [
      ...rs,
      ...lines.map((l) =>
        withKey({
          kind,
          happened_on: l.happened_on,
          doc_no: kind === "invoice" ? l.doc_no : "",
          description: kind === "invoice" && l.doc_no ? "" : l.description,
          amount: l.amount,
        }),
      ),
    ]);
    setPaste(skipped.length ? { kind, text: "", skipped } : null);
  };

  if (openingDebt === null || !openingMonth) {
    return <p className="text-sm text-slate-500">{t("debtHistory.needOpening")}</p>;
  }

  const section = (kind: DebtHistoryKind) => {
    const list = rows.filter((r) => r.kind === kind);
    const textLabel = kind === "invoice" ? t("debtHistory.invoiceNo") : t("debtHistory.paymentText");
    return (
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">
          {kind === "invoice" ? t("debtHistory.invoices") : t("debtHistory.payments")}
        </h3>
        {list.length === 0 ? (
          <p className="text-sm text-slate-500">{t("debtHistory.empty")}</p>
        ) : (
          <table className="responsive-table w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-slate-500">
                <th className="w-44 py-2 pr-3 font-medium">{t("debtHistory.date")}</th>
                <th className="py-2 pr-3 font-medium">{textLabel}</th>
                <th className="w-44 py-2 pr-3 text-right font-medium">{t("debtHistory.amount")}</th>
                {!readOnly && <th className="w-10 py-2" />}
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.key} className="border-b border-slate-50 last:border-0">
                  <td data-label={t("debtHistory.date")} className="py-2 pr-3">
                    <Input
                      type="date"
                      value={r.happened_on ?? ""}
                      onChange={(e) => set(r.key, { happened_on: e.target.value || null })}
                      disabled={readOnly}
                      aria-label={t("debtHistory.date")}
                    />
                  </td>
                  <td data-label={textLabel} className="py-2 pr-3">
                    {kind === "invoice" ? (
                      <Input
                        value={r.doc_no}
                        onChange={(e) => set(r.key, { doc_no: e.target.value })}
                        disabled={readOnly}
                        maxLength={50}
                        placeholder="00000360"
                        aria-label={textLabel}
                      />
                    ) : (
                      <Input
                        value={r.description}
                        onChange={(e) => set(r.key, { description: e.target.value })}
                        disabled={readOnly}
                        maxLength={300}
                        placeholder={t("debtHistory.paymentPlaceholder")}
                        aria-label={textLabel}
                      />
                    )}
                  </td>
                  <td data-label={t("debtHistory.amount")} className="py-2 pr-3">
                    <MoneyInput
                      defaultValue={r.amount}
                      onValue={(v) => set(r.key, { amount: v })}
                      disabled={readOnly}
                      allowNegative
                      ariaLabel={t("debtHistory.amount")}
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
        <p className="text-sm text-slate-600">
          {t("debtHistory.sectionTotal")}:{" "}
          <span className="font-semibold tabular-nums text-slate-900">{formatNumber(sum(kind))}đ</span>
        </p>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                setRows((rs) => [...rs, withKey({ kind, happened_on: null, doc_no: "", description: "", amount: null })])
              }
            >
              <Plus className="h-4 w-4" aria-hidden />
              {kind === "invoice" ? t("debtHistory.addInvoice") : t("debtHistory.addPayment")}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setPaste({ kind, text: "", skipped: [] })}>
              <ClipboardPaste className="h-4 w-4" aria-hidden />
              {t("debtHistory.paste")}
            </Button>
          </div>
        )}
        {paste?.kind === kind && (
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs text-slate-600">{t("debtHistory.pasteHint")}</p>
            {paste.skipped.length > 0 && (
              <Alert tone="info">{t("debtHistory.pasteSkipped", { lines: paste.skipped.join(", ") })}</Alert>
            )}
            <Textarea
              rows={5}
              value={paste.text}
              onChange={(e) => setPaste({ ...paste, text: e.target.value })}
              aria-label={t("debtHistory.paste")}
              className="font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={applyPaste} disabled={!paste.text.trim()}>
                {t("debtHistory.pasteApply")}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setPaste(null)}>
                {t("debtHistory.pasteCancel")}
              </Button>
            </div>
          </div>
        )}
      </section>
    );
  };

  return (
    <form {...formProps} className="space-y-6">
      <input type="hidden" name="contract_id" value={contractId} />
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      {state.success && <Alert tone="success">{state.success}</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}

      <div className="grid gap-6 xl:grid-cols-2">
        {section("invoice")}
        {section("payment")}
      </div>

      <dl
        className={cn(
          "grid gap-x-6 gap-y-1 rounded-xl border p-4 text-sm sm:grid-cols-3",
          rows.length === 0 ? "border-slate-200" : matches ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50",
        )}
      >
        <div>
          <dt className="text-slate-600">{t("debtHistory.total")}</dt>
          <dd className="font-semibold tabular-nums text-slate-900">{formatNumber(total)}đ</dd>
        </div>
        <div>
          <dt className="text-slate-600">{t("debtHistory.openingDebt", { month: fmtMonth(openingMonth) })}</dt>
          <dd className="font-semibold tabular-nums text-slate-900">{formatNumber(openingDebt)}đ</dd>
        </div>
        <div>
          <dt className="text-slate-600">{t("debtHistory.difference")}</dt>
          <dd className={cn("font-semibold tabular-nums", matches ? "text-emerald-700" : "text-amber-800")}>
            {formatNumber(total - openingDebt)}đ
          </dd>
        </div>
        <p className="text-xs text-slate-600 sm:col-span-3">
          {rows.length === 0 ? t("debtHistory.emptyHint") : matches ? t("debtHistory.matches") : t("debtHistory.mustMatch")}
        </p>
      </dl>

      {!readOnly && (
        <Button type="submit" size="sm" loading={pending} disabled={!canSave}>
          {t("save")}
        </Button>
      )}
    </form>
  );
}
