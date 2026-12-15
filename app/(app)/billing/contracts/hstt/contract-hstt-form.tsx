"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { saveContractHstt } from "@/app/actions/billing-hstt";
import type { FormState } from "@/app/actions/auth";
import type { BillingContractHstt } from "@/lib/db/types";
import { canCuText } from "@/lib/billing/hstt-text";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { MoneyInput } from "../../money-input";
import { useFormAction } from "@/components/ui/use-form-action";

/** A partner that can be Bên A (clients, 0050). */
export interface CustomerOption {
  id: string;
  code: string;
  name: string;
  /** "Căn cứ" name: normal-case name, else the printed name. */
  normalName: string;
  taxCode: string | null;
}

/**
 * HSTT fields of a contract: Bên A, contract type/date, project, the
 * "Căn cứ" sentence (live preview, optional manual override), VAT and the
 * opening debt balance.
 */
export function ContractHsttForm({
  contractId,
  contractNo,
  hstt,
  customers,
  companyTenThuong,
  readOnly,
}: {
  contractId: string;
  contractNo: string;
  hstt: BillingContractHstt | null;
  customers: CustomerOption[];
  companyTenThuong: string;
  readOnly: boolean;
}) {
  const t = useTranslations("Hstt");
  const [state, formProps, pending] = useFormAction<FormState>(saveContractHstt, {});
  const err = (f: string) => state.fieldErrors?.[f]?.[0];

  const [customerId, setCustomerId] = useState(hstt?.client_id ?? "");
  const [type, setType] = useState(hstt?.contract_type ?? "Hợp đồng kinh tế");
  const [date, setDate] = useState(hstt?.contract_date ?? "");
  const [override, setOverride] = useState(hstt?.can_cu_override ?? "");
  const customer = customers.find((c) => c.id === customerId);
  const preview = canCuText({
    contract: { type, no: contractNo || "…", date: date || null, canCuOverride: override.trim() || null },
    customer: { ten_thuong: customer?.normalName || "…" },
    company: { ten_thuong: companyTenThuong || "…" },
  });

  return (
    <form {...formProps} className="space-y-4">
      <input type="hidden" name="contract_id" value={contractId} />
      {state.success && <Alert tone="success">{state.success}</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}

      <fieldset disabled={readOnly} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label={t("customer")} htmlFor="client_id" error={err("client_id")} hint={t("customerHint")}>
            <div className="flex flex-wrap gap-2">
              <Combobox
                id="client_id"
                name="client_id"
                value={customerId}
                onChange={setCustomerId}
                options={customers.map((c) => ({
                  value: c.id,
                  label: c.name,
                  description: c.taxCode ? `${c.code} · MST ${c.taxCode}` : c.code,
                  keywords: [c.code, c.taxCode, c.normalName],
                }))}
                placeholder={t("chooseCustomer")}
                emptyText={t("noCustomerMatch")}
                disabled={readOnly}
                className="min-w-0 flex-1"
              />
              {!readOnly && (
                <Link
                  href={`/partners/new?return_to=${encodeURIComponent(`/billing/contracts/${contractId}?tab=hstt`)}`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:border-primary hover:text-primary"
                >
                  <Plus className="h-4 w-4" aria-hidden />
                  {t("addCustomer")}
                </Link>
              )}
            </div>
          </Field>
        </div>
        <Field label={t("contractType")} htmlFor="contract_type" error={err("contract_type")}>
          <Input
            id="contract_type"
            name="contract_type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            required
          />
        </Field>
        <Field label={t("contractNo")} htmlFor="contract_no_view" hint={t("contractNoHint")}>
          <Input id="contract_no_view" value={contractNo} readOnly disabled className="font-mono" />
        </Field>
        <Field label={t("contractDate")} htmlFor="contract_date" error={err("contract_date")}>
          <Input id="contract_date" name="contract_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("vatPercent")} htmlFor="vat_percent" error={err("vat_percent")}>
          <Input
            id="vat_percent"
            name="vat_percent"
            type="number"
            min={0}
            max={100}
            step="0.01"
            defaultValue={hstt ? Number(hstt.vat_percent) : 8}
            required
          />
        </Field>
        <Field label={t("duAnTen")} htmlFor="du_an_ten" error={err("du_an_ten")}>
          <Input id="du_an_ten" name="du_an_ten" defaultValue={hstt?.du_an_ten ?? ""} />
        </Field>
        <Field label={t("duAnDiaChi")} htmlFor="du_an_dia_chi" error={err("du_an_dia_chi")}>
          <Input id="du_an_dia_chi" name="du_an_dia_chi" defaultValue={hstt?.du_an_dia_chi ?? ""} />
        </Field>

        <div className="space-y-2 sm:col-span-2">
          <p className="text-sm font-medium text-slate-700">{t("canCuPreview")}</p>
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800">{preview}</p>
          <Field label={t("canCuOverride")} htmlFor="can_cu_override" error={err("can_cu_override")} hint={t("canCuOverrideHint")}>
            <Textarea
              id="can_cu_override"
              name="can_cu_override"
              rows={2}
              value={override}
              onChange={(e) => setOverride(e.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2" data-tour="hstt-opening-debt">
          <Field label={t("openingDebt")} htmlFor="opening_debt" error={err("opening_debt")} hint={t("openingDebtHint")}>
            <MoneyInput
              id="opening_debt"
              name="opening_debt"
              defaultValue={hstt?.opening_debt === null || hstt?.opening_debt === undefined ? null : Number(hstt.opening_debt)}
              allowNegative
              disabled={readOnly}
            />
          </Field>
          <Field label={t("openingDebtMonth")} htmlFor="opening_debt_month" error={err("opening_debt_month")}>
            <Input id="opening_debt_month" name="opening_debt_month" type="month" defaultValue={hstt?.opening_debt_month ?? ""} />
          </Field>
        </div>
      </fieldset>

      {!readOnly && (
        <Button type="submit" loading={pending}>
          {t("save")}
        </Button>
      )}
    </form>
  );
}
