import { Suspense } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BillingTour } from "@/components/billing-tour";
import { UserMenu } from "@/components/user-menu";
import { FeedbackButton } from "@/components/feedback/feedback-button";
import { ModuleSwitcher } from "@/components/module-switcher";
import { getModulesForRole, HOME_HREF } from "@/lib/app-modules";
import { canViewBilling } from "@/lib/auth/roles";
import type { UserRole } from "@/lib/db/types";

/**
 * App-wide header shared by every module: brand (logo + project name) and the
 * module switcher on the left, the feedback button (F1) and the account menu
 * on the right. Full width so it lines up with the full-bleed Documents
 * workspace. On /billing pages a "?" button opens the module's guided tours.
 */
export function TopNav({
  userId,
  fullName,
  email,
  role,
  hasFeedbackUpdates,
}: {
  userId: string;
  fullName: string;
  email: string | null;
  role: UserRole;
  /** One of the user's tickets has a comment or status they have not seen. */
  hasFeedbackUpdates: boolean;
}) {
  const tc = useTranslations("Common");
  const tt = useTranslations("BillingTour");
  const modules = getModulesForRole(role);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="flex h-16 items-center gap-2 px-4 sm:gap-3 lg:px-6">
        <Link
          href={HOME_HREF}
          className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {/* Brand logo. next/image is skipped here since it routes SVG/PNG
              logos through the optimizer; a plain img keeps it simple. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-tp.png"
            alt={tc("title")}
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 object-contain"
          />
          <span className="hidden truncate text-[15px] font-bold tracking-tight text-primary sm:inline">
            {tc("title")}
          </span>
        </Link>

        <span aria-hidden className="mx-1 h-6 w-px bg-slate-200 sm:mx-2" />

        <ModuleSwitcher modules={modules} />

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {canViewBilling(role) && (
            <Suspense>
              <BillingTour
                userId={userId}
                role={role}
                labels={{
                  help: tt("help"),
                  pageTour: tt("pageTour"),
                  noPageTour: tt("noPageTour"),
                  workflowTour: tt("workflowTour"),
                  next: tt("next"),
                  prev: tt("prev"),
                  done: tt("done"),
                  gotIt: tt("gotIt"),
                  close: tt("close"),
                  progress: tt.raw("progress") as string,
                }}
              />
            </Suspense>
          )}
          <FeedbackButton hasUpdates={hasFeedbackUpdates} />
          <UserMenu fullName={fullName} email={email} role={role} />
        </div>
      </div>
    </header>
  );
}
