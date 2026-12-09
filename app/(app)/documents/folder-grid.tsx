import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Archive, Folder, FolderKanban } from "lucide-react";
import { folderHref, folderLabel, type FolderNode, type FolderStat } from "@/lib/documents/folders";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Folder cards (subfolders of a folder, top-level folders of a zone or a
 * partner). Counts include every folder below. A project's root folder gets
 * the project icon; archived projects are dimmed.
 */
export async function FolderGrid({
  folders,
  totals,
  emptyText,
}: {
  folders: FolderNode[];
  totals: Map<string, FolderStat>;
  emptyText?: string;
}) {
  const t = await getTranslations("DocFolders");
  if (folders.length === 0) {
    return emptyText ? <p className="px-1 py-2 text-sm text-slate-500">{emptyText}</p> : null;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {folders.map((f) => {
        const stat = totals.get(f.id) ?? { docs: 0, bytes: 0 };
        const isProject = f.project_id !== null && f.parent_id === null;
        const Icon = f.projectArchived ? Archive : isProject ? FolderKanban : Folder;
        return (
          <li key={f.id} className="min-w-0">
            <Link
              href={folderHref(f)}
              prefetch={false}
              className={cn(
                "flex h-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5",
                f.projectArchived && "opacity-70",
              )}
            >
              <span
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                  isProject ? "bg-primary/10 text-primary" : "bg-amber-50 text-amber-600",
                )}
              >
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
                  {folderLabel(f)}
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  {isProject && <>{t("projectFolder")} · </>}
                  {f.projectArchived && <>{t("archived")} · </>}
                  {t("fileCount", { count: stat.docs })}
                  {stat.bytes > 0 && <> · {formatBytes(stat.bytes)}</>}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
