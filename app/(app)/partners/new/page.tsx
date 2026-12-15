import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requirePartnerViewer } from "@/lib/auth/dal";
import { canEditPartners } from "@/lib/auth/roles";
import { Card, CardBody } from "@/components/ui/card";
import { pageTitleClass } from "@/components/page-title";
import { PartnerForm } from "../partner-form";

/** New partner. `return_to` (the HSTT tab of a contract) gets the user back there. */
export default async function NewPartnerPage({ searchParams }: { searchParams: Promise<{ return_to?: string }> }) {
  const user = await requirePartnerViewer();
  if (!canEditPartners(user.profile.role)) redirect("/partners");
  const t = await getTranslations("Partners");
  const { return_to } = await searchParams;
  const returnTo = return_to && /^\/billing\/contracts\/[0-9a-f-]{36}\?tab=hstt$/.test(return_to) ? return_to : undefined;

  return (
    <div className="space-y-6">
      <div>
        <Link href={returnTo ?? "/partners"} className="text-sm text-slate-500 underline hover:text-slate-900">
          ← {returnTo ? t("backToContract") : t("backToList")}
        </Link>
        <h1 className={`${pageTitleClass} mt-2`}>{t("newTitle")}</h1>
      </div>
      <Card>
        <CardBody>
          <PartnerForm returnTo={returnTo} />
        </CardBody>
      </Card>
    </div>
  );
}
