import { requireUser } from "@/lib/auth/dal";
import { TopNav } from "@/components/top-nav";
import { AppMain } from "@/components/app-main";
import { createClient } from "@/lib/supabase/server";
import { hasFeedbackUpdates } from "@/lib/feedback/feedback-server";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const feedbackUpdates = await hasFeedbackUpdates(await createClient(), user.id);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <TopNav
        userId={user.id}
        fullName={user.profile.full_name}
        email={user.email}
        role={user.profile.role}
        hasFeedbackUpdates={feedbackUpdates}
      />
      <AppMain>{children}</AppMain>
    </div>
  );
}
