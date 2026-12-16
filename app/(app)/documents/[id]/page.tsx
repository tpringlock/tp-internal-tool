import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { DocumentPreview } from "@/components/document-preview";
import { formatBytes, formatDateTime } from "@/lib/format";
import { requestOrigin } from "@/lib/site-url";
import { labelForAction } from "@/lib/activity-labels";
import { ACTIVITY_VISIBLE, groupActivity, type ActivityGroup } from "@/lib/documents/activity-groups";
import { ShareManager, type ShareLinkView } from "./share-manager";
import { ShareBundleList } from "../share-bundle-list";
import { shortShareUrl } from "@/lib/documents/share-code";
import { loadShareBundles } from "@/lib/documents/share-bundles-server";
import type { DocType } from "@/lib/db/types";
import { ModuleEyebrow } from "@/components/page-title";
import { canShareDocument, folderHref, folderLabel } from "@/lib/documents/folders";
import { loadFolder, loadFolderAccess, loadFolderPath } from "@/lib/documents/folders-server";

interface DocDetail {
  id: string;
  canonical_name: string;
  doc_type: DocType;
  created_at: string;
  file_size: number;
  mime_type: string;
  folder_id: string;
  uploader: { full_name: string } | null;
}

interface ActivityRow {
  id: number;
  action: string;
  created_at: string;
  actor: { full_name: string } | null;
}

export default async function DocumentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser();
  const supabase = await createClient();
  const t = await getTranslations("Documents");
  const dt = await getTranslations("DocTypes");
  const ts = await getTranslations("Shares");
  const ta = await getTranslations("Activity");

  // All three queries are keyed by the document id — fetch in parallel.
  const [{ data: doc }, { data: activityData }, { data: shareData }] =
    await Promise.all([
      supabase
        .from("documents")
        .select(
          `id, canonical_name, doc_type, created_at, file_size, mime_type, folder_id,
           uploader:profiles!documents_uploaded_by_fkey ( full_name )`,
        )
        .eq("id", id)
        .single<DocDetail>(),
      supabase
        .from("activity_log")
        .select(
          `id, action, created_at,
           actor:profiles!activity_log_actor_user_id_fkey ( full_name )`,
        )
        .eq("entity_type", "document")
        .eq("entity_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("share_links")
        .select("id, short_code, expires_at, revoked_at, created_at")
        .eq("document_id", id)
        .order("created_at", { ascending: false }),
    ]);

  if (!doc) notFound();

  // Where it is filed (C2): zone, partner, folder path.
  const tf = await getTranslations("DocFolders");
  const [folder, access] = await Promise.all([loadFolder(supabase, doc.folder_id), loadFolderAccess(supabase, user)]);
  const path = folder ? await loadFolderPath(supabase, folder) : [];
  const zoneName = folder
    ? folder.zone === "admin"
      ? tf("zoneAdmin")
      : folder.zone === "supplier"
        ? tf("zoneSupplier")
        : tf("zoneCustomer")
    : "—";
  const canShare = folder ? canShareDocument(access, folder) : false;

  const activity = groupActivity((activityData ?? []) as unknown as ActivityRow[]);

  const origin = await requestOrigin();
  const bundles = await loadShareBundles(supabase, origin, { documentId: doc.id });
  const tb = await getTranslations("ShareBundles");
  const shareLinks: ShareLinkView[] = (shareData ?? []).map((l) => ({
    id: l.id,
    url: shortShareUrl(origin, l.short_code),
    expires_at: l.expires_at,
    revoked_at: l.revoked_at,
    created_at: l.created_at,
  }));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href={folder ? folderHref(folder) : "/documents"}
            className="text-sm text-slate-500 underline hover:text-slate-900"
          >
            ← {folder ? folderLabel(folder) : t("title")}
          </Link>
          <ModuleEyebrow id="documents" className="mt-3" />
          <h1 className="break-all text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {doc.canonical_name}
          </h1>
        </div>
        <div className="flex gap-2">
          <a href={`/api/documents/${doc.id}?dl=1`}>
            <Button>{t("download")}</Button>
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("preview")}</CardTitle>
            </CardHeader>
            <CardBody className="p-0">
              <DocumentPreview
                mimeType={doc.mime_type}
                title={doc.canonical_name}
                src={`/api/documents/${doc.id}`}
                downloadHref={`/api/documents/${doc.id}?dl=1`}
                noPreviewText={t("noPreview")}
                downloadLabel={t("download")}
                className="h-[60vh] w-full rounded-b-lg md:h-[640px]"
              />
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("details")}</CardTitle>
            </CardHeader>
            <CardBody className="space-y-2 text-sm">
              <Detail label={t("type")} value={dt(doc.doc_type)} />
              <Detail label={tf("zone")} value={zoneName} />
              {folder?.clientName && <Detail label={tf("partner")} value={folder.clientName} />}
              <Detail label={tf("folder")} value={path.map(folderLabel).join(" › ") || "—"} />
              <Detail
                label={t("colUploadedBy")}
                value={doc.uploader?.full_name ?? "—"}
              />
              <Detail label={t("uploaded")} value={formatDateTime(doc.created_at)} />
              <Detail label={t("size")} value={formatBytes(doc.file_size)} />
              <Detail label={t("signed")} value={t("signedValue")} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ts("title")}</CardTitle>
            </CardHeader>
            <CardBody>
              {canShare || shareLinks.length > 0 ? (
                <ShareManager documentId={doc.id} links={shareLinks} />
              ) : (
                <p className="text-sm text-slate-500">{tf("shareAdminOnly")}</p>
              )}
              {bundles.length > 0 && (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900">{tb("inBundles", { count: bundles.length })}</h3>
                  <ShareBundleList bundles={bundles} />
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("activity")}</CardTitle>
            </CardHeader>
            <CardBody className="p-0">
              {activity.length === 0 ? (
                <p className="px-5 py-4 text-sm text-slate-500">
                  {t("noActivity")}
                </p>
              ) : (
                <>
                  <ActivityList groups={activity.slice(0, ACTIVITY_VISIBLE)} label={(a) => labelForAction(ta, a)} t={t} />
                  {activity.length > ACTIVITY_VISIBLE && (
                    <details className="group border-t border-slate-100">
                      <summary className="cursor-pointer list-none px-5 py-2.5 text-sm font-medium text-primary hover:underline group-open:hidden">
                        {t("activityMore", { count: activity.length - ACTIVITY_VISIBLE })}
                      </summary>
                      <ActivityList groups={activity.slice(ACTIVITY_VISIBLE)} label={(a) => labelForAction(ta, a)} t={t} />
                    </details>
                  )}
                </>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function ActivityList({
  groups,
  label,
  t,
}: {
  groups: ActivityGroup[];
  label: (action: string) => string;
  t: Awaited<ReturnType<typeof getTranslations<"Documents">>>;
}) {
  return (
    <ul className="divide-y divide-slate-100">
      {groups.map((a) => (
        <li key={a.key} className="px-5 py-2.5 text-sm">
          <span className="text-slate-800">{label(a.action)}</span>
          {a.count > 1 && (
            <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
              {t("activityTimes", { count: a.count })}
            </span>
          )}
          <div className="text-xs text-slate-500">
            {a.actor ?? t("aClient")} ·{" "}
            {a.count > 1
              ? t("activityRange", { from: formatDateTime(a.earliest), to: formatDateTime(a.latest) })
              : formatDateTime(a.latest)}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-800">{value}</span>
    </div>
  );
}
