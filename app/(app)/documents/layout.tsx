import { Suspense } from "react";
import { requireUser } from "@/lib/auth/dal";
import { canManageContent } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceContent } from "@/components/workspace-content";
import { canCreateTopFolder, folderHref, folderLabel } from "@/lib/documents/folders";
import { documentCountsByPartnerZone, loadFolderAccess, loadZoneTree } from "@/lib/documents/folders-server";
import { ClientSidebar, type SidebarClient, type SidebarFolder } from "./client-sidebar";
import { ClientMessages } from "@/components/client-messages";

/**
 * Documents workspace shell: the three-zone sidebar (C2) on the left and the
 * page on the right.
 * - Hành chính: its top-level folders, visible to every active account.
 * - Khách hàng / Nhà cung cấp: partners derived from the documents the user can
 *   see (documents RLS applies), so employees only get partners with files they
 *   were given access to and counts match what they can open. Content managers
 *   also see customers / suppliers without documents yet so they can start filing.
 */
export default async function DocumentsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const canManage = canManageContent(user.profile.role);
  const supabase = await createClient();

  const [counts, partnerRes, adminTree, access] = await Promise.all([
    documentCountsByPartnerZone(supabase),
    canManage
      ? supabase.from("clients").select("id, name, is_customer, is_supplier").or("is_customer.eq.true,is_supplier.eq.true")
      : Promise.resolve({ data: [] as { id: string; name: string; is_customer: boolean; is_supplier: boolean }[] }),
    loadZoneTree(supabase, "admin"),
    loadFolderAccess(supabase, user),
  ]);

  const customers = new Map<string, SidebarClient>();
  const suppliers = new Map<string, SidebarClient>();
  // Content managers also see partners without documents yet (count stays 0).
  for (const c of partnerRes.data ?? []) {
    if (c.is_customer) customers.set(c.id, { id: c.id, name: c.name, count: 0 });
    if (c.is_supplier) suppliers.set(c.id, { id: c.id, name: c.name, count: 0 });
  }
  for (const row of counts) {
    const target = row.zone === "supplier" ? suppliers : row.zone === "customer" ? customers : null;
    if (!target) continue;
    const existing = target.get(row.clientId);
    if (existing) existing.count = row.count;
    else target.set(row.clientId, { id: row.clientId, name: row.clientName, count: row.count });
  }
  const byName = (a: SidebarClient, b: SidebarClient) => a.name.localeCompare(b.name, "vi");

  const adminFolders: SidebarFolder[] = (adminTree.index.children.get("") ?? []).map((f) => ({
    id: f.id,
    name: folderLabel(f),
    href: folderHref(f),
    count: adminTree.totals.get(f.id)?.docs ?? 0,
  }));

  return (
    <ClientMessages module="documents">
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <Suspense>
          <ClientSidebar
            customers={[...customers.values()].sort(byName)}
            suppliers={[...suppliers.values()].sort(byName)}
            adminFolders={adminFolders}
            canManage={canManage}
            canAddAdminFolder={canCreateTopFolder(access, "admin")}
          />
        </Suspense>
        <WorkspaceContent>{children}</WorkspaceContent>
      </div>
    </ClientMessages>
  );
}
