import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requirePartnerViewer } from "@/lib/auth/dal";
import { canEditPartners, canManageContent, canViewBilling } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import type { Client } from "@/lib/db/types";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { pageTitleClass } from "@/components/page-title";
import { DeleteClientButton } from "@/app/(app)/admin/clients/client-forms";
import { PartnerForm } from "../partner-form";
import { PartnerSites, type PartnerSite, type PartnerSiteContract } from "./partner-sites";

/**
 * One partner: details (editable by admins, managers, accountants), the
 * projects / construction sites under it with their billing contracts (B4),
 * and the billing contracts that print it as Bên A.
 */
export default async function PartnerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePartnerViewer();
  const role = user.profile.role;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: partner }, { data: projectRows }, { data: hsttRows }] = await Promise.all([
    supabase.from("clients").select("*").eq("id", id).maybeSingle<Client>(),
    supabase.from("projects").select("id, name, code, status, address").eq("client_id", id).order("name"),
    canViewBilling(role)
      ? supabase
          .from("billing_contract_hstt")
          .select("contract_id, billing_contracts(code, project_name, contract_no, active)")
          .eq("client_id", id)
      : Promise.resolve({ data: [] }),
  ]);
  if (!partner) notFound();
  const projectList = (projectRows ?? []) as Omit<PartnerSite, "contracts">[];
  // Billing contracts linked to these sites (B4); demo contracts are left out.
  const siteContracts =
    canViewBilling(role) && projectList.length > 0
      ? ((
          await supabase
            .from("billing_contracts")
            .select("id, code, contract_no, active, project_id")
            .in(
              "project_id",
              projectList.map((p) => p.id),
            )
            .eq("is_demo", false)
            .order("code")
        ).data ?? [])
      : [];
  const contractsBySite = Map.groupBy(siteContracts, (c) => c.project_id ?? "");
  const projects: PartnerSite[] = projectList.map((p) => ({
    ...p,
    contracts: (contractsBySite.get(p.id) ?? []).map(
      ({ id, code, contract_no, active }): PartnerSiteContract => ({ id, code, contract_no, active }),
    ),
  }));
  const contracts = (hsttRows ?? []).flatMap((h) => {
    const c = Array.isArray(h.billing_contracts) ? h.billing_contracts[0] : h.billing_contracts;
    return c ? [{ id: h.contract_id, ...c }] : [];
  });
  const t = await getTranslations("Partners");
  const isAdmin = role === "admin";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href="/partners" className="text-sm text-slate-500 underline hover:text-slate-900">
            ← {t("backToList")}
          </Link>
          <p className="mt-2 font-mono text-sm text-slate-500">{partner.code}</p>
          <h1 className={pageTitleClass}>{partner.name}</h1>
        </div>
        {isAdmin && <DeleteClientButton client={partner} redirectTo="/partners" />}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("details")}</CardTitle>
        </CardHeader>
        <CardBody>
          <PartnerForm key={partner.updated_at} partner={partner} readOnly={!canEditPartners(role)} />
        </CardBody>
      </Card>

      {canViewBilling(role) && (
        <Card>
          <CardHeader>
            <CardTitle>{t("contracts", { count: contracts.length })}</CardTitle>
            <p className="mt-1 text-sm text-slate-500">{t("contractsHint")}</p>
          </CardHeader>
          <CardBody className="p-0">
            {contracts.length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-500">{t("noContracts")}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {contracts.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3 text-sm">
                    <Link href={`/billing/contracts/${c.id}?tab=hstt`} className="font-medium text-slate-900 hover:text-primary">
                      {c.project_name}
                    </Link>
                    <span className="font-mono text-xs text-slate-500">
                      {c.code}
                      {c.contract_no ? ` · ${c.contract_no}` : ""}
                      {c.active ? "" : ` · ${t("inactive")}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t("projects", { count: projects.length })}</CardTitle>
        </CardHeader>
        <CardBody className="p-0">
          <PartnerSites
            partnerId={partner.id}
            sites={projects}
            canEdit={canEditPartners(role)}
            canManage={canManageContent(role)}
            canDelete={isAdmin}
            showContracts={canViewBilling(role)}
          />
        </CardBody>
      </Card>
    </div>
  );
}
