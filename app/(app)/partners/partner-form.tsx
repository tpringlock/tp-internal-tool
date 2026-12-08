"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createPartner, updatePartner } from "@/app/actions/partners";
import type { FormState } from "@/app/actions/auth";
import type { Client } from "@/lib/db/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { useFormAction } from "@/components/ui/use-form-action";
import type { PartnerTextField, RelationField } from "@/lib/partners/partner-fields";

type TextFieldName = "code" | PartnerTextField;

interface FieldDef {
  name: TextFieldName;
  required?: boolean;
  wide?: boolean;
  mono?: boolean;
  multiline?: boolean;
  /** Key of a hint in Partners.hints. */
  hint?: string;
  type?: string;
}

const GROUPS: { title: string; fields: FieldDef[] }[] = [
  {
    title: "groupIdentity",
    fields: [
      { name: "code", required: true, mono: true, hint: "code" },
      { name: "tax_code", mono: true },
      { name: "name", required: true, wide: true, hint: "name" },
      { name: "name_normal", wide: true, hint: "nameNormal" },
      { name: "short_name", hint: "shortName" },
      { name: "misa_code", mono: true, hint: "misaCode" },
    ],
  },
  {
    title: "groupContact",
    fields: [
      { name: "address", wide: true },
      { name: "phone" },
      { name: "email", type: "email" },
      { name: "contact_name" },
      { name: "contact_phone" },
    ],
  },
  {
    title: "groupBank",
    fields: [
      { name: "bank_account", mono: true },
      { name: "bank_name", hint: "bankName" },
      { name: "representative" },
      { name: "representative_title" },
    ],
  },
];

const RELATIONS: RelationField[] = ["rents_to_tp", "rents_from_tp", "trades_with_tp"];

function Check({
  name,
  label,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-slate-300"
      />
      <span>{label}</span>
    </label>
  );
}

/**
 * A partner (clients, 0050): create (no `partner`) or edit. `returnTo` sends
 * a new partner back to the contract that asked for one. `readOnly`
 * ("Chỉ xem") disables every field; the actions refuse anyway.
 */
export function PartnerForm({
  partner,
  returnTo,
  readOnly = false,
}: {
  partner?: Client;
  returnTo?: string;
  readOnly?: boolean;
}) {
  const t = useTranslations("Partners");
  const [state, formProps, pending] = useFormAction<FormState>(partner ? updatePartner : createPartner, {});
  const err = (f: string) => state.fieldErrors?.[f]?.[0];

  const [isCustomer, setIsCustomer] = useState(partner?.is_customer ?? true);
  const [isSupplier, setIsSupplier] = useState(partner?.is_supplier ?? false);
  const [relations, setRelations] = useState<Record<RelationField, boolean>>({
    rents_to_tp: partner?.rents_to_tp ?? false,
    rents_from_tp: partner?.rents_from_tp ?? false,
    trades_with_tp: partner?.trades_with_tp ?? false,
  });

  return (
    <form {...formProps} className="space-y-6">
      {partner && <input type="hidden" name="id" value={partner.id} />}
      {returnTo && <input type="hidden" name="return_to" value={returnTo} />}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}

      <fieldset disabled={readOnly} className="min-w-0 space-y-6">
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-900">{t("groupRole")}</h2>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Check name="is_customer" label={t("fields.is_customer")} checked={isCustomer} onChange={setIsCustomer} />
            <Check name="is_supplier" label={t("fields.is_supplier")} checked={isSupplier} onChange={setIsSupplier} />
          </div>
          {err("is_customer") && <p className="text-sm text-red-600">{err("is_customer")}</p>}
          {isSupplier && (
            <div className="space-y-2 rounded-md border border-slate-200 p-3">
              <p className="text-xs text-slate-500">{t("relationsHint")}</p>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {RELATIONS.map((r) => (
                  <Check
                    key={r}
                    name={r}
                    label={t(`fields.${r}`)}
                    checked={relations[r]}
                    onChange={(v) => setRelations((prev) => ({ ...prev, [r]: v }))}
                  />
                ))}
              </div>
            </div>
          )}
        </section>

        {GROUPS.map((g) => (
          <section key={g.title} className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">{t(g.title)}</h2>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              {g.fields.map((f) => (
                <div key={f.name} className={f.wide ? "sm:col-span-2" : undefined}>
                  <Field
                    label={t(`fields.${f.name}`)}
                    htmlFor={`partner-${f.name}`}
                    error={err(f.name)}
                    hint={f.hint ? t(`hints.${f.hint}`) : undefined}
                  >
                    <Input
                      id={`partner-${f.name}`}
                      name={f.name}
                      type={f.type ?? "text"}
                      defaultValue={partner?.[f.name] ?? ""}
                      required={f.required}
                      className={f.mono ? "font-mono" : undefined}
                    />
                  </Field>
                </div>
              ))}
            </div>
          </section>
        ))}

        <Field label={t("fields.note")} htmlFor="partner-note" error={err("note")}>
          <Textarea id="partner-note" name="note" rows={2} defaultValue={partner?.note ?? ""} />
        </Field>
      </fieldset>

      {!readOnly && (
        <Button type="submit" loading={pending}>
          {partner ? t("save") : t("create")}
        </Button>
      )}
    </form>
  );
}
