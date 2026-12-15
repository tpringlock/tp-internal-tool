import { Download } from "lucide-react";
import { PdfFrame } from "@/components/ui/pdf-frame";
import { FileTypeIcon } from "@/components/file-type-icon";
import { fileTypeByMime } from "@/lib/documents/file-types";
import { cn } from "@/lib/utils";

/**
 * Preview of a stored document (C1): PDF in the frame, browser images as an
 * <img>, every other type a card with a download button (the route serves
 * them as attachments anyway). Used by the document page and the share page.
 */
export function DocumentPreview({
  mimeType,
  src,
  downloadHref,
  title,
  className,
  noPreviewText,
  downloadLabel,
}: {
  mimeType: string;
  src: string;
  downloadHref: string;
  title: string;
  className?: string;
  noPreviewText: string;
  downloadLabel: string;
}) {
  const type = fileTypeByMime(mimeType);
  if (type?.family === "pdf") return <PdfFrame title={title} src={src} className={className} />;
  if (type?.inline && type.family === "image") {
    return (
      <div className={cn("flex items-center justify-center overflow-auto bg-slate-100", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-checked route; no image optimisation */}
        <img src={src} alt={title} className="max-h-full max-w-full object-contain" />
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 bg-slate-50 px-4 py-10 text-center", className)}>
      <FileTypeIcon mimeType={mimeType} className="h-12 w-12" />
      <p className="text-sm text-slate-600">{noPreviewText}</p>
      <a
        href={downloadHref}
        className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover"
      >
        <Download className="h-4 w-4" aria-hidden />
        {downloadLabel}
      </a>
    </div>
  );
}
