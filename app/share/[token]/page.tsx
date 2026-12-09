import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { resolveShareToken } from "@/lib/documents/share";
import { Button } from "@/components/ui/button";
import { DocumentPreview } from "@/components/document-preview";

export default async function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const t = await getTranslations("SharePage");
  const share = await resolveShareToken(token);

  if (!share) {
    return (
      <div className="flex min-h-full items-center justify-center bg-slate-50 px-4 py-16">
        <div className="max-w-sm text-center">
          <h1 className="text-lg font-semibold text-primary">
            {t("unavailableTitle")}
          </h1>
          <p className="mt-2 text-sm text-slate-500">{t("unavailableBody")}</p>
        </div>
      </div>
    );
  }

  // Record the anonymous open (service role bypasses RLS).
  const admin = createAdminClient();
  const hdrs = await headers();
  await logActivity(admin, {
    action: "share.opened",
    entityType: "document",
    entityId: share.documentId,
    actorUserId: null,
    ip: hdrs.get("x-forwarded-for"),
    metadata: { token },
  });

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">{t("sharedDocument")}</p>
            <h1 className="truncate text-sm font-semibold text-primary">
              {share.canonicalName}
            </h1>
          </div>
          <a href={`/api/share/${token}?dl=1`}>
            <Button size="sm">{t("download")}</Button>
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 p-4">
        <DocumentPreview
          mimeType={share.mimeType}
          title={share.canonicalName}
          src={`/api/share/${token}`}
          downloadHref={`/api/share/${token}?dl=1`}
          noPreviewText={t("noPreview")}
          downloadLabel={t("download")}
          className="h-[80vh] w-full rounded-lg border border-slate-200 bg-white"
        />
      </main>
    </div>
  );
}
