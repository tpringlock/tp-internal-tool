"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import {
  createBillingContract,
  updateBillingContract,
} from "@/app/actions/billing";
import type { FormState } from "@/app/actions/auth";
import type { BillingContract } from "@/lib/db/types";
import { DEFAULT_DAY_RULES, dayRulesOf } from "@/lib/billing/day-rules";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import type { SiteOption } from "@/lib/partners/site-match";
import { useFormAction } from "@/components/ui/use-form-action";

/**
 * Contract header form: create (no `contract`) or edit. The price lines are
 * edited separately (ContractConfigEditor). `readOnly` ("Chỉ xem") shows the
 * same fields disabled, without the save button. `hasConfirmed`: the contract
 * has a confirmed calculation, so changing the day rule (A3) gets a warning
 * before saving (only new calculations use it). `sites`: construction sites
 * to link the contract to (B4); the picker is shown when given (edit page).
 */
export function ContractForm({
  contract,
  readOnly = false,
  hasConfirmed = false,
  sites,
}: {
  contract?: BillingContract;
  readOnly?: boolean;
  hasConfirmed?: boolean;
  sites?: SiteOption[];
}) {
  const t = useTranslations("Billing");
  const [state, formProps, pending] = useFormAction<FormState>(
    contract ? updateBillingContract : createBillingContract,
    {},
  );
  const err = (f: string) => state.fieldErrors?.[f]?.[0];
  const saved = contract ? dayRulesOf(contract) : DEFAULT_DAY_RULES;
  const [delivery, setDelivery] = useState(saved.countDeliveryDay);
  const [ret, setRet] = useState(saved.countReturnDay);
  const ruleChanged = delivery !== saved.countDeliveryDay || ret !== saved.countReturnDay;

  return (
    <form {...formProps} className="space-y-4">
      {contract && <input type="hidden" name="id" value={contract.id} />}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}

      <fieldset disabled={readOnly} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <Field label={t("customerName")} htmlFor="customer_name" error={err("customer_name")}>
          <Input id="customer_name" name="customer_name" defaultValue={contract?.customer_name} required />
        </Field>
        <Field label={t("projectName")} htmlFor="project_name" error={err("project_name")}>
          <Input id="project_name" name="project_name" defaultValue={contract?.project_name} required />
        </Field>
        <Field
          label={t("misaKho")}
          htmlFor="misa_kho"
          error={err("misa_kho")}
          hint={t("misaKhoHint")}
        >
          <Input id="misa_kho" name="misa_kho" defaultValue={contract?.misa_kho} required className="font-mono" />
        </Field>
        <Field label={t("misaKhoName")} htmlFor="misa_kho_name" error={err("misa_kho_name")} hint={t("misaKhoNameHint")}>
          <Input id="misa_kho_name" name="misa_kho_name" defaultValue={contract?.misa_kho_name} />
        </Field>
        {sites && (
          <div className="sm:col-span-2">
            <Field label={t("site")} htmlFor="project_id" error={err("project_id")} hint={t("siteHint")}>
              <Combobox
                id="project_id"
                name="project_id"
                defaultValue={contract?.project_id ?? ""}
                options={sites.map((s) => ({
                  value: s.id,
                  label: s.name,
                  description: `${s.code} · ${s.partnerCode} ${s.partnerName}`,
                  keywords: [s.code, s.partnerCode, s.partnerName],
                }))}
                allLabel={t("noSite")}
                placeholder={t("noSite")}
                emptyText={t("noSiteMatch")}
                disabled={readOnly}
              />
            </Field>
          </div>
        )}
        <Field label={t("contractNo")} htmlFor="contract_no" error={err("contract_no")}>
          <Input id="contract_no" name="contract_no" defaultValue={contract?.contract_no} />
        </Field>
        <Field label={t("contractCode")} htmlFor="code" error={err("code")} hint={t("contractCodeHint")}>
          <Input id="code" name="code" defaultValue={contract?.code} required className="font-mono" />
        </Field>
        <Field
          label={t("periodStartDay")}
          htmlFor="period_start_day"
          error={err("period_start_day")}
          hint={t("periodStartDayHint")}
        >
          <Input
            id="period_start_day"
            name="period_start_day"
            type="number"
            min={2}
            max={28}
            defaultValue={contract?.period_start_day ?? 26}
            required
          />
        </Field>
        <Field
          label={t("contractStart")}
          htmlFor="contract_start"
          error={err("contract_start")}
          hint={t("contractStartHint")}
        >
          <Input
            id="contract_start"
            name="contract_start"
            type="date"
            defaultValue={contract?.contract_start ?? ""}
          />
        </Field>
        <fieldset className="min-w-0 space-y-2 sm:col-span-2">
          <legend className="text-sm font-medium text-slate-700">{t("dayRuleLegend")}</legend>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="count_delivery_day"
              checked={delivery}
              onChange={(e) => setDelivery(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            <span>{t("countDeliveryDay")}</span>
          </label>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="count_return_day"
              checked={ret}
              onChange={(e) => setRet(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            <span>{t("countReturnDay")}</span>
          </label>
          <p className="text-xs text-slate-500">{t("dayRuleHint")}</p>
          {contract && hasConfirmed && ruleChanged && !readOnly && (
            <p role="status" className="flex items-start gap-1.5 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
              {t("dayRuleChangedConfirmed")}
            </p>
          )}
        </fieldset>
        {contract && (
          <Field label={t("statusLabel")} htmlFor="active">
            <Select id="active" name="active" defaultValue={contract.active ? "on" : "off"}>
              <option value="on">{t("contractActive")}</option>
              <option value="off">{t("contractInactive")}</option>
            </Select>
          </Field>
        )}
      </fieldset>

      {!readOnly && (
        <Button type="submit" loading={pending}>
          {contract ? t("save") : t("createContract")}
        </Button>
      )}
    </form>
  );
}
