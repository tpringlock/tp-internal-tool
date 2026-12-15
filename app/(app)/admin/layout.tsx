import { Suspense } from "react";
import { requireContentManager } from "@/lib/auth/dal";
import { AdminNav } from "@/components/admin-nav";
import { WorkspaceContent } from "@/components/workspace-content";
import { ClientMessages } from "@/components/client-messages";
import { createClient } from "@/lib/supabase/server";
import { countNewTickets } from "@/lib/feedback/feedback-server";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Guards every /admin/* route: admins and managers get in, everyone else is
  // redirected home. The users + activity sections add their own admin-only
  // guard and are hidden from managers in AdminNav.
  const user = await requireContentManager();
  // Tickets still "Mới", next to the admin-only feedback item (F1).
  const newFeedback = user.profile.role === "admin" ? await countNewTickets(await createClient()) : null;
  return (
    <ClientMessages module="admin">
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <Suspense>
          <AdminNav role={user.profile.role} newFeedback={newFeedback} />
        </Suspense>
        <WorkspaceContent>{children}</WorkspaceContent>
      </div>
    </ClientMessages>
  );
}
