import { getTranslations } from "next-intl/server";
import { Download, ExternalLink } from "lucide-react";
import { DocumentPreview } from "@/components/document-preview";
import { FileTypeIcon } from "@/components/file-type-icon";
import { fileTypeByMime } from "@/lib/documents/file-types";
import { sharedFileHref } from "@/lib/documents/share-code";
import type { ResolvedShare } from "@/lib/documents/share-resolve";
import { formatBytes, formatDate, formatDateTime } from "@/lib/format";
import { ShareGone, ShareShell } from "./share-shell";
import { SharedFileList, type SharedFileItem } from "./shared-file-list";

/**
 * Public page of a share link (C4 + C6), for /s/<code> and the older
 * /share/<token> addresses. `base` is the file route of the link.
 */
export async function SharePageView({ share, base }: { share: ResolvedShare | null; base: string }) {
  if (!share) return <ShareGone />;
  const t = await getTranslations("ShareSite");
  const dt = await getTranslations("DocTypes");

  if (share.kind === "file") {
    const f = share.file;
    const inline = Boolean(fileTypeByMime(f.mimeType)?.inline);
    return (
      <ShareShell code={share.code} title={t("slogan")}>
        <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                <FileTypeIcon mimeType={f.mimeType} className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-900 [overflow-wrap:anywhere]">{f.name}</h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  {dt(f.docType)} · {formatBytes(f.fileSize)} · {t("uploadedOn", { date: formatDate(f.createdAt) })}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">{t("expiresOn", { date: formatDateTime(share.expiresAt) })}</p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2 print:hidden">
              {inline && (
                <a
                  href={sharedFileHref(base, null)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:border-primary hover:text-primary sm:flex-none"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden />
                  {t("openNewTab")}
                </a>
              )}
              <a
                href={sharedFileHref(base, null, true)}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover sm:flex-none"
              >
                <Download className="h-4 w-4" aria-hidden />
                {t("download")}
              </a>
            </div>
          </div>
          <div className="border-t border-slate-100 print:hidden">
            <DocumentPreview
              mimeType={f.mimeType}
              title={f.name}
              src={sharedFileHref(base, null)}
              downloadHref={sharedFileHref(base, null, true)}
              noPreviewText={t("noPreview")}
              downloadLabel={t("download")}
              className="h-[75vh] min-h-[420px] w-full"
            />
          </div>
        </article>
      </ShareShell>
    );
  }

  const title = share.title;
  const partnerName = share.kind === "bundle" ? share.partnerName : null;
  const files: SharedFileItem[] = share.files.map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    typeLabel: dt(f.docType),
    fileSize: f.fileSize,
    createdAt: f.createdAt,
    group: f.group,
  }));

  return (
    <ShareShell code={share.code} title={title} subtitle={t("slogan")}>
      <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-4 py-4 sm:px-6">
          <h2 className="text-lg font-bold text-slate-900 [overflow-wrap:anywhere]">{title}</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {partnerName && partnerName !== title ? `${t("partnerLine", { name: partnerName })} · ` : ""}
            {t("filesCount", { count: files.length })} · {t("expiresOn", { date: formatDateTime(share.expiresAt) })}
          </p>
        </header>
        {files.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">
            {share.kind === "bundle" ? t("emptyBundle") : t("emptyFolder")}
          </p>
        ) : (
          <SharedFileList
            files={files}
            base={base}
            labels={{
              searchLabel: t("searchLabel"),
              searchPlaceholder: t("searchPlaceholder"),
              noMatch: t("noMatch"),
              view: t("view"),
              download: t("download"),
              viewFile: t("viewFile", { name: "{name}" }),
              downloadFile: t("downloadFile", { name: "{name}" }),
            }}
          />
        )}
      </article>
    </ShareShell>
  );
}
