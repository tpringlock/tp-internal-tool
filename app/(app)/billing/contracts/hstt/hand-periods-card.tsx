import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import type { BillingContract, BillingContractHstt } from "@/lib/db/types";
import type { GapCase } from "@/lib/billing/bill-gaps";
import { addDays } from "@/lib/billing/dates";
import { dmy } from "@/lib/billing/hstt-text";
import { handTransport, loadHandPeriods } from "@/lib/billing/lots-server";
import { formatNumber } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { HandPeriodForm } from "./hand-period-form";

/** The date range that reproduces a "fewer days" case, if the case has one. */
function suggestedRange(c: GapCase, from: string): { from: string; to: string } | null {
  if ((c.kind === "opening-days" || c.kind === "period-days") && c.days > 0) {
    return { from, to: addDays(from, c.days - 1) };
  }
  return null;
}

/**
 * The periods billed by hand before the web, rebuilt by the formula and
 * compared with their invoices (docs/billing-rules.md 7c). Rebuilding reads
 * the MISA files, so it only runs on request (?ky_lam_tay=1).
 */
export async function HandPeriodsCard({
  contract,
  hstt,
  canEdit,
  run,
}: {
  contract: BillingContract;
  hstt: BillingContractHstt | null;
  canEdit: boolean;
  run: boolean;
}) {
  const t = await getTranslations("Hstt");
  const header = (
    <CardHeader>
      <CardTitle>{t("lots.handTitle")}</CardTitle>
      <p className="mt-1 text-sm text-slate-500">{t("lots.handSubtitle")}</p>
    </CardHeader>
  );
  if (!hstt?.opening_debt_month) {
    return (
      <Card id="ky-lam-tay">
        {header}
        <CardBody>
          <p className="text-sm text-slate-500">{t("lots.handNone")}</p>
        </CardBody>
      </Card>
    );
  }
  if (!run) {
    return (
      <Card id="ky-lam-tay">
        {header}
        <CardBody className="space-y-2">
          <Link
            href={`/billing/contracts/${contract.id}?tab=hstt&ky_lam_tay=1#ky-lam-tay`}
            className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-primary hover:bg-slate-50"
          >
            {t("lots.handRun")}
          </Link>
          <p className="text-xs text-slate-500">{t("lots.handRunHint")}</p>
        </CardBody>
      </Card>
    );
  }

  const supabase = await createClient();
  const [loaded, { data: vehicles }] = await Promise.all([
    loadHandPeriods(supabase, {
      contractId: contract.id,
      handMadeUntil: hstt.opening_debt_month,
      vatPercent: Number(hstt.vat_percent),
    }),
    supabase.from("billing_transport_prices").select("name, unit_price, sort_order").eq("contract_id", contract.id).order("sort_order"),
  ]);

  return (
    <Card id="ky-lam-tay">
      {header}
      <CardBody className="space-y-6">
        {!loaded.ok ? (
          <Alert tone="error">{t("lots.handError", { error: loaded.error })}</Alert>
        ) : loaded.periods.length === 0 ? (
          <p className="text-sm text-slate-500">{t("lots.handNone")}</p>
        ) : (
          loaded.periods.map((p) => {
            const gap = p.gap;
            const suggested = gap.cases.map((c) => suggestedRange(c, p.period.from)).find((x) => x !== null) ?? null;
            return (
              <section key={p.month} className="space-y-3 border-b border-slate-100 pb-6 last:border-0 last:pb-0">
                <h3 className="font-medium text-slate-800">
                  {t("lots.handPeriod", {
                    month: `${p.month.slice(5)}/${p.month.slice(0, 4)}`,
                    from: dmy(p.period.from),
                    to: dmy(p.period.to),
                  })}
                </h3>
                <p className="text-sm text-slate-600">
                  {t("lots.handInvoice", { no: p.invoiceNo || "—", amount: formatNumber(p.invoiceAfterTax) })}
                  {" · "}
                  {t("lots.handFormula", { amount: formatNumber(gap.formulaAfterTax) })}
                </p>
                {gap.cases.length === 0 ? (
                  <Alert tone="success">{t("lots.handMatch")}</Alert>
                ) : (
                  <Alert tone="info">
                    <p>
                      {t("lots.handGap", {
                        direction: gap.gapAfterTax > 0 ? t("lots.handLower") : t("lots.handHigher"),
                        amount: formatNumber(Math.abs(gap.gapAfterTax)),
                        before: formatNumber(Math.abs(gap.gapBeforeTax)),
                      })}
                    </p>
                    <ul className="mt-1 list-disc pl-5">
                      {gap.cases.map((c, i) => (
                        <li key={i}>
                          {c.kind === "unknown"
                            ? t("lots.case.unknown")
                            : c.kind === "transport-trips"
                              ? t("lots.case.transport-trips", { more: String(c.trips < 0), trips: Math.abs(c.trips), name: c.name })
                              : t(`lots.case.${c.kind}`, {
                                  more: String(c.days < 0),
                                  days: Math.abs(c.days),
                                  perDay: formatNumber(c.perDay),
                                  ref: c.kind === "voucher-days" ? c.ref : "",
                                  date: c.kind === "voucher-days" ? dmy(c.date) : "",
                                })}
                        </li>
                      ))}
                    </ul>
                  </Alert>
                )}
                <HandPeriodForm
                  key={p.saved?.updated_at ?? "new"}
                  contractId={contract.id}
                  month={p.month}
                  ranges={p.saved?.excluded_ranges ?? []}
                  vehicles={handTransport(vehicles ?? [], p.saved).map((v) => ({
                    name: v.name,
                    unit_price: v.unitPrice,
                    trips: v.trips,
                  }))}
                  note={p.saved?.note ?? ""}
                  suggested={suggested && { ...suggested, reason: p.invoiceNo ? `Theo hóa đơn ${p.invoiceNo}` : "" }}
                  readOnly={!canEdit}
                />
              </section>
            );
          })
        )}
      </CardBody>
    </Card>
  );
}
