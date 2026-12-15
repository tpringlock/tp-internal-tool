"use client";

import * as React from "react";
import Link from "next/link";
import { MessageSquarePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog } from "@/components/ui/dialog";
import { FeedbackForm } from "./feedback-form";

/**
 * Header "Góp ý" button (F1): opens the send dialog from any page. A dot
 * shows when one of the user's tickets has a comment or status they have not
 * seen; the dialog links to "Góp ý của tôi".
 */
export function FeedbackButton({ hasUpdates }: { hasUpdates: boolean }) {
  const t = useTranslations("Feedback");
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t("buttonLabel")}
        aria-label={hasUpdates ? `${t("buttonLabel")}. ${t("hasUpdates")}` : t("buttonLabel")}
        className="relative inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-2.5"
      >
        <MessageSquarePlus className="h-5 w-5" aria-hidden />
        <span className="hidden sm:inline">{t("button")}</span>
        {hasUpdates && (
          <span aria-hidden className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-white" />
        )}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("dialogTitle")} className="max-w-xl">
        <div className="mb-4 flex items-center justify-between gap-3 text-sm">
          <p className="text-slate-500">{t("dialogIntro")}</p>
          <Link
            href="/feedback"
            onClick={() => setOpen(false)}
            className="relative shrink-0 font-medium text-primary hover:underline"
          >
            {t("myFeedback")}
            {hasUpdates && (
              <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-primary align-middle" aria-label={t("hasUpdates")} />
            )}
          </Link>
        </div>
        <FeedbackForm onClose={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
