"use client";

import { useMemo, useState } from "react";
import { Download, Eye, FolderOpen, Search } from "lucide-react";
import { FileTypeIcon } from "@/components/file-type-icon";
import { fileTypeByMime } from "@/lib/documents/file-types";
import { filterSharedFiles, groupFilesByFolder } from "@/lib/documents/share-bundles";
import { sharedFileHref } from "@/lib/documents/share-code";
import { formatBytes, formatDate } from "@/lib/format";

export interface SharedFileItem {
  id: string;
  name: string;
  mimeType: string;
  typeLabel: string;
  fileSize: number;
  createdAt: string;
  group: string;
}

export interface SharedFileListLabels {
  searchLabel: string;
  searchPlaceholder: string;
  noMatch: string;
  view: string;
  download: string;
  /** "{name}" is replaced by the file name (aria-label). */
  viewFile: string;
  downloadFile: string;
}

/**
 * Files of a folder or bundle link (C4 + C6): search box, files grouped by
 * folder, View (PDF, images) and Download per file. Labels come from the
 * server page so the public pages need no client message bundle.
 */
export function SharedFileList({
  files,
  base,
  labels,
}: {
  files: SharedFileItem[];
  /** /api/s/<code> or an old /api/share/folder/<token> route. */
  base: string;
  labels: SharedFileListLabels;
}) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => groupFilesByFolder(filterSharedFiles(files, query)), [files, query]);

  return (
    <div>
      <div className="border-b border-slate-100 px-4 py-3 sm:px-6 print:hidden">
        <label className="relative block">
          <span className="sr-only">{labels.searchLabel}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={labels.searchPlaceholder}
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20 sm:text-sm"
          />
        </label>
      </div>

      {groups.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-slate-500">{labels.noMatch}</p>
      ) : (
        groups.map((g) => (
          <section key={g.group} className="border-b border-slate-100 last:border-b-0">
            {g.group && (
              <h3 className="flex items-center gap-2 bg-slate-50/70 px-4 py-2.5 text-sm font-semibold text-slate-700 sm:px-6">
                <FolderOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 break-words">{g.group}</span>
              </h3>
            )}
            <ul className="divide-y divide-slate-100">
              {g.files.map((f) => {
                const inline = Boolean(fileTypeByMime(f.mimeType)?.inline);
                return (
                  <li key={f.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-6">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100">
                        <FileTypeIcon mimeType={f.mimeType} className="h-[18px] w-[18px]" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 [overflow-wrap:anywhere]">{f.name}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {f.typeLabel} · {formatBytes(f.fileSize)} · {formatDate(f.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2 pl-[3.25rem] sm:pl-0 print:hidden">
                      {inline && (
                        <a
                          href={sharedFileHref(base, f.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={labels.viewFile.replace("{name}", f.name)}
                          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 hover:border-primary hover:text-primary sm:flex-none"
                        >
                          <Eye className="h-4 w-4" aria-hidden />
                          {labels.view}
                        </a>
                      )}
                      <a
                        href={sharedFileHref(base, f.id, true)}
                        aria-label={labels.downloadFile.replace("{name}", f.name)}
                        className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-white hover:bg-primary-hover sm:flex-none"
                      >
                        <Download className="h-4 w-4" aria-hidden />
                        {labels.download}
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
