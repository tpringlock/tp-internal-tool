import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requirePartnerViewer } from "@/lib/auth/dal";
import { canEditPartners } from "@/lib/auth/roles";
import { Card, CardBody } from "@/components/ui/card";
import { pageTitleClass } from "@/components/page-title";
import { PartnerImportForm } from "./import-form";

/** Excel import of the partner catalogue (admins, managers, accountants; viewers are sent back). */
export default async function PartnerImportPage() {
  const user = await requirePartnerViewer();
  if (!canEditPartners(user.profile.role)) redirect("/partners");
  const t = await getTranslations("Partners");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/partners" className="text-sm text-slate-500 underline hover:text-slate-900">
          ← {t("backToList")}
        </Link>
        <h1 className={`${pageTitleClass} mt-2`}>{t("importTitle")}</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          {t("importSubtitle")}{" "}
          <a href="/api/partners/template" className="font-medium text-primary hover:underline">
            {t("template")}
          </a>
          {" · "}
          <a href="/api/partners/export" className="font-medium text-primary hover:underline">
            {t("export")}
          </a>
        </p>
      </div>
      <Card>
        <CardBody>
          <PartnerImportForm />
        </CardBody>
      </Card>
    </div>
  );
}
