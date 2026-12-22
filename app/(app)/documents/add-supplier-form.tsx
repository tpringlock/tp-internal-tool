"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { quickAddSupplier } from "@/app/actions/partners";
import type { FormState } from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useFormAction } from "@/components/ui/use-form-action";
import { cn } from "@/lib/utils";

const RELATIONS = ["rents_to_tp", "rents_from_tp", "trades_with_tp"] as const;

/**
 * "Thêm nhà cung cấp" from the Documents sidebar. Two ways, one form:
 * - the company is already a partner (usually a customer that also sells to
 *   TP): pick it, it is flagged as supplier, no duplicate tax code;
 * - otherwise create it with the basic fields (the rest on /partners).
 * Both open the supplier's documents afterwards.
 */
export function AddSupplierForm({ partners }: { partners: { id: string; name: string }[] }) {
  const t = useTranslations("DocFolders");
  const [state, formProps, pending] = useFormAction<FormState>(quickAddSupplier, {});
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [picked, setPicked] = useState("");
  const err = (f: string) => state.fieldErrors?.[f]?.[0];
  const options: ComboboxOption[] = partners.map((p) => ({ value: p.id, label: p.name }));

  return (
    <form {...formProps} className="space-y-4">
      {state.error && <Alert tone="error">{state.error}</Alert>}

      {partners.length > 0 && (
        <div role="radiogroup" aria-label={t("addSupplier")} className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          {(["new", "existing"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "rounded-lg px-2 py-1.5 text-sm font-medium",
                mode === m ? "bg-white text-primary shadow-sm" : "text-slate-600 hover:text-slate-900",
              )}
            >
              {m === "new" ? t("supplierModeNew") : t("supplierModeExisting")}
            </button>
          ))}
        </div>
      )}

      {mode === "existing" ? (
        <Field label={t("supplierPick")} hint={t("supplierPickHint")}>
          <Combobox
            options={options}
            value={picked}
            onChange={setPicked}
            name="client_id"
            placeholder={t("supplierPickPlaceholder")}
            emptyText={t("supplierPickEmpty")}
            aria-label={t("supplierPick")}
          />
        </Field>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("supplierName")} htmlFor="supplier-name" error={err("name")}>
            <Input id="supplier-name" name="name" required />
          </Field>
          <Field label={t("supplierCode")} htmlFor="supplier-code" error={err("code")} hint={t("supplierCodeHint")}>
            <Input id="supplier-code" name="code" required />
          </Field>
          <Field label={t("supplierTaxCode")} htmlFor="supplier-tax" error={err("tax_code")}>
            <Input id="supplier-tax" name="tax_code" inputMode="numeric" />
          </Field>
          <Field label={t("supplierAddress")} htmlFor="supplier-address" error={err("address")}>
            <Input id="supplier-address" name="address" />
          </Field>
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-900">{t("supplierRelations")}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {RELATIONS.map((r) => (
            <label key={r} className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" name={r} className="h-4 w-4 rounded border-slate-300" />
              {t(`relation.${r}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/partners/new" className="text-sm text-slate-500 underline hover:text-slate-900">
          {t("supplierFullForm")}
        </Link>
        <Button type="submit" loading={pending} disabled={mode === "existing" && !picked}>
          {mode === "existing" ? t("supplierMarkSubmit") : t("supplierCreateSubmit")}
        </Button>
      </div>
    </form>
  );
}
