import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Archive, CloudUpload, FileText, Folder, FolderKanban, FolderOpen, Link2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { canManageContent } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { cn, isUuid } from "@/lib/utils";
import { Pagination } from "@/components/ui/pagination";
import { formatBytes } from "@/lib/format";
import { requestOrigin } from "@/lib/site-url";
import type { DocType, DocumentZone } from "@/lib/db/types";
import {
  canCreateTopFolder,
  canShareDocument,
  folderHref,
  folderLabel,
  folderPathLabel,
  isProjectRoot,
  zoneHref,
  type FolderNode,
} from "@/lib/documents/folders";
import { loadFolderAccess, loadZoneTree } from "@/lib/documents/folders-server";
import { DocumentSearch } from "./document-search";
import { DocumentTable, type DocumentTableRow } from "./document-table";
import { NewFolderButton } from "./folder-actions";
import { FolderShareManager, type FolderShareLinkView } from "./clients/[clientId]/folder-share-manager";
import { ScrollToHighlight } from "./clients/[clientId]/scroll-to-highlight";
import { AddProjectButton } from "./clients/[clientId]/add-project-button";
import { ShareSelectionProvider } from "./share-selection";
import { ShareBundleList } from "./share-bundle-list";
import { bundleScopeKey, defaultBundleName } from "@/lib/documents/share-bundles";
import { shortShareUrl } from "@/lib/documents/share-code";
import { loadShareBundles } from "@/lib/documents/share-bundles-server";

interface ClientRow {
  id: string;
  name: string;
  code: string;
  tax_code: string | null;
}

interface DocRow {
  id: string;
  canonical_name: string;
  mime_type: string;
  doc_type: DocType;
  file_size: number;
  created_at: string;
  folder_id: string;
}

const PAGE_SIZE = 25;

type Tab = "files" | "share";

/**
 * A partner's documents in one zone (C2): its top-level folders (project
 * roots and partner-level folders) and every file it holds in that zone.
 * The customer zone also keeps the folder share links of the partner.
 */
export async function PartnerWorkspace({
  zone,
  clientId,
  searchParams: sp,
}: {
  zone: Exclude<DocumentZone, "admin">;
  clientId: string;
  searchParams: { highlight?: string; page?: string; project?: string; tab?: string };
}) {
  const user = await requireUser();
  // A malformed id can never match a partner: 404 straight away.
  if (!isUuid(clientId)) notFound();
  const highlight = isUuid(sp.highlight ?? "") ? sp.highlight! : "";
  const canManage = canManageContent(user.profile.role);
  // Share tab: everyone (their own multi-file bundles, C6). Folder links expose
  // every customer-zone file of the partner: managers/admins only.
  const tab: Tab = sp.tab === "share" ? "share" : "files";
  const showFolderLinks = canManage && zone === "customer";
  const isAdmin = user.profile.role === "admin";
  const supabase = await createClient();
  const t = await getTranslations("DocWorkspace");
  const tf = await getTranslations("DocFolders");
  const ts = await getTranslations("Shares");
  const tb = await getTranslations("ShareBundles");

  const wantsHighlight = tab === "files" && Boolean(highlight) && !sp.page;
  const [{ data: client }, tree, access, { data: hlDoc }, { data: shareData }] = await Promise.all([
    supabase.from("clients").select("id, name, code, tax_code").eq("id", clientId).single<ClientRow>(),
    loadZoneTree(supabase, zone, clientId),
    loadFolderAccess(supabase, user),
    wantsHighlight
      ? supabase
          .from("documents")
          .select("created_at, document_folders!inner ( zone, client_id )")
          .eq("id", highlight)
          .eq("document_folders.zone", zone)
          .eq("document_folders.client_id", clientId)
          .maybeSingle<{ created_at: string }>()
      : Promise.resolve({ data: null }),
    tab === "share" && showFolderLinks
      ? supabase
          .from("folder_share_links")
          .select("id, short_code, expires_at, revoked_at, created_at")
          .eq("client_id", clientId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: null }),
  ]);
  if (!client) notFound();

  // Links from before C2 filtered by ?project=<id>: open that project's folder.
  if (sp.project) {
    const root = tree.folders.find((f) => f.project_id === sp.project && f.parent_id === null);
    if (root) redirect(folderHref(root));
  }

  // Employees see only folders of projects they belong to; hide assigned but
  // empty archived projects to keep the list short.
  const topFolders = (tree.index.children.get("") ?? []).filter(
    (f) => canManage || !f.projectArchived || (tree.totals.get(f.id)?.docs ?? 0) > 0,
  );
  let totalFiles = 0;
  let totalBytes = 0;
  for (const f of tree.index.children.get("") ?? []) {
    const s = tree.totals.get(f.id);
    totalFiles += s?.docs ?? 0;
    totalBytes += s?.bytes ?? 0;
  }

  // ---- Documents (files tab) -------------------------------------------
  let pageNum = Math.max(1, Number(sp.page) || 1);
  if (hlDoc) {
    const { count: newer } = await supabase
      .from("documents")
      .select("id, document_folders!inner ( zone, client_id )", { count: "exact", head: true })
      .eq("document_folders.zone", zone)
      .eq("document_folders.client_id", clientId)
      .gt("created_at", hlDoc.created_at);
    pageNum = Math.floor((newer ?? 0) / PAGE_SIZE) + 1;
  }

  let documents: DocumentTableRow[] = [];
  let total = 0;
  if (tab === "files") {
    const from = (pageNum - 1) * PAGE_SIZE;
    const { data, count } = await supabase
      .from("documents")
      .select(
        "id, canonical_name, doc_type, file_size, created_at, mime_type, folder_id, document_folders!inner ( zone, client_id )",
        { count: "exact" },
      )
      .eq("document_folders.zone", zone)
      .eq("document_folders.client_id", clientId)
      .order("created_at", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    const scope = bundleScopeKey(zone, clientId);
    documents = ((data ?? []) as unknown as DocRow[]).map((d) => {
      const folder = tree.index.byId.get(d.folder_id);
      return {
        id: d.id,
        canonical_name: d.canonical_name,
        mime_type: d.mime_type,
        doc_type: d.doc_type,
        file_size: d.file_size,
        created_at: d.created_at,
        context: folderPathLabel(tree.index, d.folder_id, " › ") || null,
        // C6: the user may put the file in a share bundle.
        shareScope: folder && canShareDocument(access, folder) ? scope : null,
      };
    });
    total = count ?? 0;
  }
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // ---- Share links (share tab) -----------------------------------------
  const origin = await requestOrigin();
  const bundles = tab === "share" ? await loadShareBundles(supabase, origin, { zone, clientId }) : [];
  const shareLinks: FolderShareLinkView[] = (shareData ?? []).map((l) => ({
    id: l.id,
    url: shortShareUrl(origin, l.short_code),
    expires_at: l.expires_at,
    revoked_at: l.revoked_at,
    created_at: l.created_at,
  }));

  const base = zoneHref(zone, clientId);
  const uploadHref = `/documents/upload?client=${clientId}&zone=${zone}`;
  const canAddFolder = canCreateTopFolder(access, zone);

  const stats = [
    { label: t("statFiles"), value: String(totalFiles) },
    { label: t("statStorage"), value: formatBytes(totalBytes) },
    { label: tf("statFolders"), value: String(topFolders.length) },
  ];

  const addButtons = canManage && (
    <div className="flex shrink-0 items-center gap-2">
      {canAddFolder && <NewFolderButton zone={zone} clientId={clientId} compact />}
      {zone === "customer" && (
        <AddProjectButton client={{ id: client.id, name: client.name }} label={t("addProject")} />
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      {highlight && <ScrollToHighlight targetId={`file-${highlight}`} />}

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
            {zone === "supplier" ? tf("eyebrowSupplier") : t("eyebrow")}
          </p>
          <h1 className="mt-1.5 break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {client.name}
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            {t("customerCode")}: <span className="font-mono text-slate-700">{client.code}</span>
            <span className="mx-2 text-slate-300">·</span>
            {client.tax_code ? (
              <>
                {t("taxCode")}: <span className="font-mono text-slate-700">{client.tax_code}</span>
              </>
            ) : (
              t("noTaxCode")
            )}
          </p>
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
        <nav aria-label={t("tabsLabel")} className="inline-flex w-fit rounded-xl bg-slate-200/60 p-1">
          {(
            [
              { id: "files", href: base, Icon: FolderOpen, label: t("tabFiles") },
              { id: "share", href: `${base}?tab=share`, Icon: Link2, label: t("tabShare") },
            ] as const
          )
            .map((item) => (
              <Link
                key={item.id}
                href={item.href}
                aria-current={tab === item.id ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
                  tab === item.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900",
                )}
              >
                <item.Icon className="h-4 w-4" aria-hidden />
                {item.label}
              </Link>
            ))}
        </nav>
        <DocumentSearch />
      </div>

      {tab === "share" ? (
        <div className="space-y-5">
          {showFolderLinks && (
            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <header className="border-b border-slate-100 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-900">{ts("folderShareTitle")}</h2>
              </header>
              <div className="min-w-0 overflow-hidden px-5 py-4">
                <FolderShareManager clientId={clientId} links={shareLinks} />
              </div>
            </section>
          )}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <header className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">{tb("listTitle")}</h2>
              <p className="mt-0.5 text-sm text-slate-500">{tb("listHint")}</p>
            </header>
            <div className="min-w-0 overflow-hidden px-5 py-2">
              <ShareBundleList bundles={bundles} />
            </div>
          </section>
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[17rem_minmax(0,1fr)]">
          {/* Top-level folders: card on xl, chip row below */}
          <section
            aria-label={tf("folders")}
            className="hidden self-start rounded-2xl border border-slate-200 bg-white shadow-sm xl:block"
          >
            <header className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
              <h2 className="font-semibold text-slate-900">{tf("folders")}</h2>
              {addButtons}
            </header>
            <ul className="space-y-0.5 px-3 pb-3">
              {topFolders.map((f) => (
                <li key={f.id}>
                  <TopFolderLink folder={f} count={tree.totals.get(f.id)?.docs ?? 0} archivedLabel={t("archived")} />
                </li>
              ))}
              {topFolders.length === 0 && <li className="px-3 py-4 text-sm text-slate-500">{tf("noFolders")}</li>}
            </ul>
          </section>

          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 xl:hidden">
            {topFolders.map((f) => (
              <Link
                key={f.id}
                href={folderHref(f)}
                prefetch={false}
                className="shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm text-slate-700 hover:border-slate-300"
              >
                {folderLabel(f)} · {tree.totals.get(f.id)?.docs ?? 0}
              </Link>
            ))}
            {addButtons}
          </div>

          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold text-slate-900">{t("allFiles")}</h2>
                <p className="text-sm text-slate-500">
                  {t("fileCount", { count: total })} · {t("uploadLimit")}
                </p>
              </div>
              <Link
                href={uploadHref}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-primary-hover"
              >
                <CloudUpload className="h-4 w-4" aria-hidden />
                {t("upload")}
              </Link>
            </header>

            <ShareSelectionProvider defaultName={defaultBundleName([client.name])}>
              {documents.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                    <FileText className="h-6 w-6" aria-hidden />
                  </span>
                  <p className="text-sm text-slate-500">{t("noFiles")}</p>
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
      )}
    </div>
  );
}

function TopFolderLink({
  folder,
  count,
  archivedLabel,
}: {
  folder: FolderNode;
  count: number;
  archivedLabel: string;
}) {
  const Icon = folder.projectArchived ? Archive : isProjectRoot(folder) ? FolderKanban : Folder;
  return (
    <Link
      href={folderHref(folder)}
      prefetch={false}
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-700 transition-colors hover:bg-slate-50",
        folder.projectArchived && "text-slate-500",
      )}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{folderLabel(folder)}</span>
      {folder.projectArchived && <span className="sr-only">({archivedLabel})</span>}
      <span className="shrink-0 text-xs tabular-nums text-slate-500">{count}</span>
    </Link>
  );
}
