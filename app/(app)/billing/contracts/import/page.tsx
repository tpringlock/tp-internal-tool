import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireBillingViewer } from "@/lib/auth/dal";
import { canEditBilling } from "@/lib/auth/roles";
import { Card, CardBody } from "@/components/ui/card";
import { ModuleEyebrow, pageTitleClass } from "@/components/page-title";
import { ContractImportForm } from "./import-form";

/** Excel import of whole contracts (accountants and admins; viewers are sent back). */
export default async function BillingContractImportPage() {
  const user = await requireBillingViewer();
  if (!canEditBilling(user.profile.role)) redirect("/billing/contracts");
  const t = await getTranslations("ContractImport");

  return (
    <div className="space-y-6">
      <div>
        <ModuleEyebrow id="billing" />
        <h1 className={pageTitleClass}>{t("title")}</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          {t("subtitle")}{" "}
          <a href="/api/billing/contracts/template" className="font-medium text-primary hover:underline">
            {t("template")}
          </a>
          {" · "}
          <a href="/api/billing/contracts/export" className="font-medium text-primary hover:underline">
            {t("exportAll")}
          </a>
          {" · "}
          <Link href="/billing/contracts" className="font-medium text-primary hover:underline">
            {t("back")}
          </Link>
        </p>
      </div>
      <Card>
        <CardBody>
          <ContractImportForm />
        </CardBody>
      </Card>
    </div>
  );
}
