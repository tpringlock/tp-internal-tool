import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardBody } from "@/components/ui/card";
import { ModuleEyebrow, pageTitleClass } from "@/components/page-title";
import { AccessToggle } from "./access-toggle";

/**
 * Who may upload files and create folders in the Hành chính zone (C2, 0052),
 * besides admins. Everyone active can already view the zone. Admin only.
 */
export default async function DocumentAccessPage() {
  await requireAdmin();
  const t = await getTranslations("DocAccess");
  const ta = await getTranslations("Admin");
  const roleLabel = {
    admin: ta("adminRole"),
    manager: ta("managerRole"),
    accountant: ta("accountantRole"),
    billing_viewer: ta("billingViewerRole"),
    employee: ta("employee"),
  } as const;
  const supabase = await createClient();
  const [{ data: profiles }, { data: grants }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role, is_active").order("full_name"),
    supabase.from("document_admin_uploaders").select("user_id, granted_at"),
  ]);
  const granted = new Map((grants ?? []).map((g) => [g.user_id, g.granted_at]));
  const users = (profiles ?? []).filter((p) => p.is_active);

  return (
    <div className="space-y-6">
      <div>
        <ModuleEyebrow id="admin" />
        <h1 className={pageTitleClass}>{t("title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-500">{t("subtitle")}</p>
      </div>
      <Card>
        <CardBody className="p-0">
          <table className="responsive-table w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-600">
                <th className="px-5 py-3 font-medium">{t("colUser")}</th>
                <th className="px-5 py-3 font-medium">{t("colRole")}</th>
                <th className="px-5 py-3 font-medium">{t("colAccess")}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-slate-100 last:border-0">
                  <td data-label={t("colUser")} className="px-5 py-3 font-medium text-slate-900">
                    {u.full_name || "—"}
                  </td>
                  <td data-label={t("colRole")} className="px-5 py-3 text-slate-600">
                    {roleLabel[u.role]}
                  </td>
                  <td data-label={t("colAccess")} className="px-5 py-3">
                    {u.role === "admin" ? (
                      <span className="text-slate-500">{t("adminAlways")}</span>
                    ) : (
                      <AccessToggle userId={u.id} name={u.full_name} granted={granted.has(u.id)} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
}
