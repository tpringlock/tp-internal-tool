import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { contractTemplate } from "@/lib/billing/hstt-templates-server";
import type { BillingContract } from "@/lib/db/types";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { ContractHsttForm } from "./contract-hstt-form";
import { partnerNormalName } from "@/lib/partners/partner-fields";
import { TransportPricesEditor } from "./transport-prices-editor";
import { AdvancesEditor } from "./advances-editor";
import { DebtHistoryEditor } from "./debt-history-editor";
import { ContractTemplateForm } from "./contract-template-form";
import { ContractQuantitiesEditor } from "./contract-quantities-editor";
import { HandPeriodsCard } from "./hand-periods-card";
import { printedName } from "@/lib/billing/price-lines";

/**
 * "HSTT" tab of a contract (0038): Bên A + contract fields, transport price
 * list, advances, the debt kept by hand before the app (0047) and the HSTT template (0041). The page guard already ran (requireBillingViewer); every
 * form is disabled for "Chỉ xem" and the actions refuse them anyway.
 */
export async function ContractHsttTab({
  contract,
  canEdit,
  checkHandPeriods = false,
}: {
  contract: BillingContract;
  canEdit: boolean;
  /** Rebuild the hand-made periods from MISA (reads files: only on request). */
  checkHandPeriods?: boolean;
}) {
  const t = await getTranslations("Hstt");
  const tt = await getTranslations("HsttTemplates");
  const supabase = await createClient();
  const [{ data: hstt }, { data: customers }, { data: company }, { data: prices }, { data: advances }, { data: history }] =
    await Promise.all([
      supabase.from("billing_contract_hstt").select("*").eq("contract_id", contract.id).maybeSingle(),
      supabase.from("clients").select("id, code, name, name_normal, tax_code, is_customer").order("name"),
      supabase.from("company_profile").select("ten_thuong").eq("id", 1).maybeSingle(),
      supabase.from("billing_transport_prices").select("*").eq("contract_id", contract.id).order("sort_order"),
      supabase.from("billing_contract_advances").select("*").eq("contract_id", contract.id).order("sort_order"),
      supabase
        .from("billing_debt_history")
        .select("*")
        .eq("contract_id", contract.id)
        .order("kind")
        .order("sort_order"),
    ]);
  const [current, { data: templates }, { data: quantities }, { data: priceLines }] = await Promise.all([
    contractTemplate(supabase, contract.id),
    supabase.from("billing_hstt_templates").select("id, name").eq("status", "active").order("name"),
    supabase.from("billing_contract_quantities").select("*").eq("contract_id", contract.id).order("sort_order"),
    supabase
      .from("billing_price_lines")
      .select("ma_vt, ten_vt, print_name")
      .eq("contract_id", contract.id)
      .order("sort_order"),
  ]);
  // Remount the list editors when the saved rows change (new ids after a save).
  const stamp = (rows: { id: string; updated_at: string }[] | null) =>
    (rows ?? []).map((r) => `${r.id}@${r.updated_at}`).join("|");

  return (
    <div className="space-y-6">
      {contract.is_demo && <Alert tone="info">{t("demoNoHstt")}</Alert>}

      <Card data-tour="hstt-contract-form">
        <CardHeader>
          <CardTitle>{t("contractHsttTitle")}</CardTitle>
          <p className="mt-1 text-sm text-slate-500">{t("contractHsttSubtitle")}</p>
        </CardHeader>
        <CardBody>
          <ContractHsttForm
            key={hstt?.updated_at ?? "new"}
            contractId={contract.id}
            contractNo={contract.contract_no}
            hstt={hstt}
            customers={(customers ?? [])
              // Customers, plus the current Bên A even if it lost the role.
              .filter((c) => c.is_customer || c.id === hstt?.client_id)
              .map((c) => ({
                id: c.id,
                code: c.code,
                name: c.name,
                normalName: partnerNormalName(c),
                taxCode: c.tax_code,
              }))}
            companyTenThuong={company?.ten_thuong ?? ""}
            readOnly={!canEdit}
          />
        </CardBody>
      </Card>

      <Card data-tour="hstt-template">
        <CardHeader>
          <CardTitle>{tt("contractTitle")}</CardTitle>
          <p className="mt-1 text-sm text-slate-500">{tt("contractSubtitle")}</p>
        </CardHeader>
        <CardBody>
          <ContractTemplateForm
            key={current ? `${current.templateId}@${current.version}` : "standard"}
            contractId={contract.id}
            current={current && { templateId: current.templateId, name: current.name, version: current.version }}
            templates={templates ?? []}
            readOnly={!canEdit}
          />
        </CardBody>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card data-tour="hstt-transport">
          <CardHeader>
            <CardTitle>{t("transportTitle")}</CardTitle>
            <p className="mt-1 text-sm text-slate-500">{t("transportSubtitle")}</p>
          </CardHeader>
          <CardBody>
            <TransportPricesEditor
              key={stamp(prices)}
              contractId={contract.id}
              rows={(prices ?? []).map((p) => ({
                id: p.id,
                name: p.name,
                unit: p.unit,
                unit_price: Number(p.unit_price),
                active: p.active,
              }))}
              readOnly={!canEdit}
            />
          </CardBody>
        </Card>

        <Card data-tour="hstt-advances">
          <CardHeader>
            <CardTitle>{t("advancesTitle")}</CardTitle>
            <p className="mt-1 text-sm text-slate-500">{t("advancesSubtitle")}</p>
          </CardHeader>
          <CardBody>
            <AdvancesEditor
              key={`${stamp(advances)}#${hstt?.advances_note ?? ""}`}
              contractId={contract.id}
              rows={(advances ?? []).map((a) => ({ id: a.id, amount: Number(a.amount), paid_on: a.paid_on }))}
              note={hstt?.advances_note ?? ""}
              readOnly={!canEdit}
            />
          </CardBody>
        </Card>
      </div>

      <Card data-tour="hstt-quantities">
        <CardHeader>
          <CardTitle>{t("lots.quantitiesTitle")}</CardTitle>
          <p className="mt-1 text-sm text-slate-500">{t("lots.quantitiesSubtitle")}</p>
        </CardHeader>
        <CardBody>
          <ContractQuantitiesEditor
            key={`${stamp(quantities)}#${hstt?.contract_rent_days ?? ""}`}
            contractId={contract.id}
            rows={(quantities ?? []).map((q) => ({
              ma_vt: q.ma_vt,
              source: q.source,
              doc_no: q.doc_no,
              doc_date: q.doc_date,
              qty: Number(q.qty),
              note: q.note,
            }))}
            rentDays={hstt?.contract_rent_days ?? null}
            codes={(priceLines ?? []).map((l) => ({ ma_vt: l.ma_vt, label: printedName(l) }))}
            readOnly={!canEdit}
          />
        </CardBody>
      </Card>

      <Card data-tour="hstt-debt-history">
        <CardHeader>
          <CardTitle>{t("debtHistory.title")}</CardTitle>
          <p className="mt-1 text-sm text-slate-500">{t("debtHistory.subtitle")}</p>
        </CardHeader>
        <CardBody>
          <DebtHistoryEditor
            key={`${stamp(history)}#${hstt?.opening_debt ?? ""}#${hstt?.opening_debt_month ?? ""}`}
            contractId={contract.id}
            rows={(history ?? []).map((h) => ({
              kind: h.kind,
              happened_on: h.happened_on,
              doc_no: h.doc_no,
              description: h.description,
              amount: Number(h.amount),
            }))}
            openingDebt={hstt?.opening_debt === null || hstt?.opening_debt === undefined ? null : Number(hstt.opening_debt)}
            openingMonth={hstt?.opening_debt_month ?? null}
            readOnly={!canEdit}
          />
        </CardBody>
      </Card>
      <HandPeriodsCard contract={contract} hstt={hstt} canEdit={canEdit} run={checkHandPeriods} />
    </div>
  );
}
