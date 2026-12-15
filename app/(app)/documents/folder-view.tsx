import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, CloudUpload, FileText, Settings2 } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { canManageContent } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/utils";
import { formatBytes } from "@/lib/format";
import type { DocType, DocumentZone } from "@/lib/db/types";
import {
  canCreateSubfolder,
  canRenameFolder,
  canShareDocument,
  canUploadToFolder,
  folderHref,
  folderLabel,
  folderPath,
  isProjectRoot,
  zoneHref,
} from "@/lib/documents/folders";
import { loadFolder, loadFolderAccess, loadZoneTree } from "@/lib/documents/folders-server";
import { Pagination } from "@/components/ui/pagination";
import { DocumentSearch } from "./document-search";
import { DocumentTable, type DocumentTableRow } from "./document-table";
import { FolderGrid } from "./folder-grid";
import { DeleteFolderButton, NewFolderButton, RenameFolderButton } from "./folder-actions";
import { ScrollToHighlight } from "./clients/[clientId]/scroll-to-highlight";
import { ShareSelectionProvider } from "./share-selection";
import { bundleScopeKey, defaultBundleName } from "@/lib/documents/share-bundles";

const PAGE_SIZE = 25;

interface DocRow {
  id: string;
  canonical_name: string;
  mime_type: string;
  doc_type: DocType;
  file_size: number;
  created_at: string;
}

export interface Crumb {
  label: string;
  href?: string;
}

/** Breadcrumb: full trail from `sm`, a "‹ parent" link below. */
export async function FolderBreadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  const t = await getTranslations("DocFolders");
  const parent = [...crumbs.slice(0, -1)].reverse().find((c) => c.href);
  return (
    <>
      <nav aria-label={t("breadcrumb")} className="hidden text-sm text-slate-500 sm:block">
        <ol className="flex flex-wrap items-center gap-1">
          {crumbs.map((c, i) => (
            <li key={`${i}-${c.label}`} className="flex min-w-0 items-center gap-1">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden />}
              {c.href && i < crumbs.length - 1 ? (
                <Link href={c.href} className="max-w-[16rem] truncate hover:text-primary hover:underline">
                  {c.label}
                </Link>
              ) : (
                <span
                  className="max-w-[16rem] truncate"
                  aria-current={i === crumbs.length - 1 ? "page" : undefined}
                >
                  {c.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      {parent?.href && (
        <Link
          href={parent.href}
          className="inline-flex max-w-full items-center gap-1 text-sm text-slate-500 hover:text-primary sm:hidden"
        >
          <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{parent.label}</span>
        </Link>
      )}
    </>
  );
}

/**
 * One folder of a zone (C2 + C3): breadcrumb, actions allowed to the user,
 * subfolders and the documents filed directly in it. The route fixes the zone
 * (and partner); a folder of another zone or partner answers 404.
 */
export async function FolderView({
  zone,
  clientId,
  folderId,
  searchParams,
}: {
  zone: DocumentZone;
  clientId?: string;
  folderId: string;
  searchParams: { page?: string; highlight?: string };
}) {
  const user = await requireUser();
  if (!isUuid(folderId) || (clientId !== undefined && !isUuid(clientId))) notFound();
  const supabase = await createClient();
  const t = await getTranslations("DocFolders");
  const tw = await getTranslations("DocWorkspace");

  const folder = await loadFolder(supabase, folderId);
  if (!folder || folder.zone !== zone || (zone !== "admin" && folder.client_id !== clientId)) notFound();

  const highlight = isUuid(searchParams.highlight ?? "") ? searchParams.highlight! : "";
  const [tree, access, hl] = await Promise.all([
    loadZoneTree(supabase, zone, folder.client_id),
    loadFolderAccess(supabase, user),
    highlight && !searchParams.page
      ? supabase
          .from("documents")
          .select("created_at")
          .eq("id", highlight)
          .eq("folder_id", folderId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  // Search results link here with ?highlight=<id>: open the page holding it.
  let pageNum = Math.max(1, Number(searchParams.page) || 1);
  if (hl.data) {
    const { count: newer } = await supabase
      .from("documents")
      .select("id", { count: "exact", head: true })
      .eq("folder_id", folderId)
      .gt("created_at", hl.data.created_at);
    pageNum = Math.floor((newer ?? 0) / PAGE_SIZE) + 1;
  }
  const from = (pageNum - 1) * PAGE_SIZE;
  const { data, count } = await supabase
    .from("documents")
    .select("id, canonical_name, mime_type, doc_type, file_size, created_at", { count: "exact" })
    .eq("folder_id", folderId)
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  // C6: files here may go into a share bundle when the user may share them.
  const shareScope = canShareDocument(access, folder) ? bundleScopeKey(folder.zone, folder.client_id) : null;
  const documents: DocumentTableRow[] = ((data ?? []) as DocRow[]).map((d) => ({ ...d, shareScope }));
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const path = folderPath(tree.index, folder.id);
  const children = tree.index.children.get(folder.id) ?? [];
  const stat = tree.totals.get(folder.id) ?? { docs: 0, bytes: 0 };
  const label = folderLabel(folder);

  const crumbs: Crumb[] =
    zone === "admin"
      ? [{ label: t("zoneAdmin"), href: zoneHref("admin") }]
      : [
          { label: zone === "supplier" ? t("zoneSupplier") : t("zoneCustomer") },
          { label: folder.clientName ?? "", href: zoneHref(zone, folder.client_id) },
        ];
  for (const p of path) crumbs.push({ label: folderLabel(p), href: folderHref(p) });

  const parent = path.length > 1 ? path[path.length - 2] : null;
  const afterDelete = parent ? folderHref(parent) : zoneHref(zone, folder.client_id);
  const isAdmin = user.profile.role === "admin";
  const canUpload = canUploadToFolder(access, folder);
  const canDelete = isAdmin && !isProjectRoot(folder) && children.length === 0 && total === 0;
  const base = folderHref(folder);

  const stats = [
    { label: tw("statFiles"), value: String(stat.docs) },
    { label: tw("statStorage"), value: formatBytes(stat.bytes) },
    { label: t("statSubfolders"), value: String(children.length) },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      {highlight && <ScrollToHighlight targetId={`file-${highlight}`} />}

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 space-y-1.5">
          <FolderBreadcrumb crumbs={crumbs} />
          <h1 className="break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{label}</h1>
          {isProjectRoot(folder) && (
            <p className="text-sm text-slate-500">
              {t("projectFolderHint")}
              {canManageContent(user.profile.role) && folder.project_id && (
                <>
                  {" "}
                  <Link
                    href={`/admin/projects/${folder.project_id}`}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-primary"
                  >
                    <Settings2 className="h-3.5 w-3.5" aria-hidden />
                    {tw("manageProject")}
                  </Link>
                </>
              )}
            </p>
          )}
        </div>
        <dl className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
          {stats.map((s) => (
            <div
              key={s.label}
              className="min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm sm:min-w-28 sm:px-4 sm:py-3"
            >
              <dt className="truncate text-xs text-slate-500 sm:text-sm">{s.label}</dt>
              <dd className="mt-0.5 truncate text-base font-bold text-slate-900 sm:text-xl">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2">
          {canUpload && (
            <Link
              href={`/documents/upload?folder=${folder.id}`}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-primary-hover"
            >
              <CloudUpload className="h-4 w-4" aria-hidden />
              {t("uploadHere")}
            </Link>
          )}
          {canCreateSubfolder(access, folder) && <NewFolderButton parentId={folder.id} />}
          {canRenameFolder(access, folder) && folder.name && <RenameFolderButton id={folder.id} name={folder.name} />}
          {canDelete && <DeleteFolderButton id={folder.id} name={label} afterHref={afterDelete} />}
        </div>
        <DocumentSearch />
      </div>

      {children.length > 0 && (
        <section aria-label={t("subfolders")} className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-slate-500">{t("subfolders")}</h2>
          <FolderGrid folders={children} totals={tree.totals} />
        </section>
      )}

      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-bold text-slate-900">{t("filesHere")}</h2>
          <p className="text-sm text-slate-500">
            {tw("fileCount", { count: total })} · {tw("uploadLimit")}
          </p>
        </header>
        <ShareSelectionProvider defaultName={defaultBundleName([label, folder.clientName])}>
          {documents.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <FileText className="h-6 w-6" aria-hidden />
              </span>
              <p className="text-sm text-slate-500">{children.length > 0 ? t("noFilesHereSub") : tw("noFiles")}</p>
            </div>
          ) : (
            <DocumentTable documents={documents} highlightId={highlight} canDelete={isAdmin} selectable />
          )}
          {totalPages > 1 && (
            <div className="border-t border-slate-100 px-5 py-3">
              <Pagination page={pageNum} totalPages={totalPages} total={total} hrefForPage={(p) => `${base}?page=${p}`} />
            </div>
          )}
        </ShareSelectionProvider>
      </section>
    </div>
  );
}
