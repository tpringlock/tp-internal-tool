import { getTranslations } from "next-intl/server";
import { FileText } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { formatBytes } from "@/lib/format";
import type { DocType } from "@/lib/db/types";
import { ADMIN_ZONE_NAME, canCreateTopFolder, canUploadAdminZone, folderPathLabel } from "@/lib/documents/folders";
import { bundleScopeKey, defaultBundleName } from "@/lib/documents/share-bundles";
import { loadFolderAccess, loadZoneTree } from "@/lib/documents/folders-server";
import { Pagination } from "@/components/ui/pagination";
import { DocumentSearch } from "../document-search";
import { DocumentTable, type DocumentTableRow } from "../document-table";
import { FolderGrid } from "../folder-grid";
import { NewFolderButton } from "../folder-actions";
import { ShareSelectionProvider } from "../share-selection";

const PAGE_SIZE = 25;
const BASE = "/documents/hanh-chinh";

interface DocRow {
  id: string;
  canonical_name: string;
  mime_type: string;
  doc_type: DocType;
  file_size: number;
  created_at: string;
  folder_id: string;
}

/**
 * Hành chính zone (C2): visible to every active account; only admins and
 * granted users upload or create folders (RLS, 0052). Top-level folders and
 * the latest files of the zone.
 */
export default async function AdminZonePage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createClient();
  const t = await getTranslations("DocFolders");
  const tw = await getTranslations("DocWorkspace");

  const pageNum = Math.max(1, Number(sp.page) || 1);
  const from = (pageNum - 1) * PAGE_SIZE;
  const [tree, access, { data, count }] = await Promise.all([
    loadZoneTree(supabase, "admin"),
    loadFolderAccess(supabase, user),
    supabase
      .from("documents")
      .select(
        "id, canonical_name, mime_type, doc_type, file_size, created_at, folder_id, document_folders!inner ( zone )",
        { count: "exact" },
      )
      .eq("document_folders.zone", "admin")
      .order("created_at", { ascending: false })
      .range(from, from + PAGE_SIZE - 1),
  ]);

  const top = tree.index.children.get("") ?? [];
  let files = 0;
  let bytes = 0;
  for (const f of top) {
    files += tree.totals.get(f.id)?.docs ?? 0;
    bytes += tree.totals.get(f.id)?.bytes ?? 0;
  }
  // Sharing Hành chính files: admins and granted users (0052 / 0053).
  const shareScope = canUploadAdminZone(access) ? bundleScopeKey("admin", null) : null;
  const documents: DocumentTableRow[] = ((data ?? []) as unknown as DocRow[]).map((d) => ({
    id: d.id,
    canonical_name: d.canonical_name,
    mime_type: d.mime_type,
    doc_type: d.doc_type,
    file_size: d.file_size,
    created_at: d.created_at,
    context: folderPathLabel(tree.index, d.folder_id, " › ") || null,
    shareScope,
  }));
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canAdd = canCreateTopFolder(access, "admin");

  const stats = [
    { label: tw("statFiles"), value: String(files) },
    { label: tw("statStorage"), value: formatBytes(bytes) },
    { label: t("statFolders"), value: String(top.length) },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{t("eyebrowAdmin")}</p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{t("zoneAdmin")}</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-500">
            {canAdd ? t("adminZoneHintUploader") : t("adminZoneHint")}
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
        <div className="flex flex-wrap gap-2">{canAdd && <NewFolderButton zone="admin" />}</div>
        <DocumentSearch />
      </div>

      <section aria-label={t("folders")} className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-slate-500">{t("folders")}</h2>
        <FolderGrid folders={top} totals={tree.totals} emptyText={t("noFolders")} />
      </section>

      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-bold text-slate-900">{tw("recentTitle")}</h2>
          <p className="text-sm text-slate-500">{tw("fileCount", { count: total })}</p>
        </header>
        <ShareSelectionProvider defaultName={defaultBundleName([ADMIN_ZONE_NAME])}>
          {documents.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <FileText className="h-6 w-6" aria-hidden />
              </span>
              <p className="text-sm text-slate-500">{tw("noFiles")}</p>
            </div>
          ) : (
            <DocumentTable documents={documents} canDelete={user.profile.role === "admin"} selectable />
          )}
          {totalPages > 1 && (
            <div className="border-t border-slate-100 px-5 py-3">
              <Pagination page={pageNum} totalPages={totalPages} total={total} hrefForPage={(p) => `${BASE}?page=${p}`} />
            </div>
          )}
        </ShareSelectionProvider>
      </section>
    </div>
  );
}
