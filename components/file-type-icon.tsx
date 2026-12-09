import { FileArchive, FileImage, FileSpreadsheet, FileText, FileType2, type LucideIcon } from "lucide-react";
import { fileTypeByMime, type FileFamily } from "@/lib/documents/file-types";
import { cn } from "@/lib/utils";

const ICONS: Record<FileFamily, { icon: LucideIcon; tone: string }> = {
  pdf: { icon: FileText, tone: "text-red-600" },
  image: { icon: FileImage, tone: "text-violet-600" },
  word: { icon: FileType2, tone: "text-sky-700" },
  excel: { icon: FileSpreadsheet, tone: "text-emerald-700" },
  archive: { icon: FileArchive, tone: "text-amber-700" },
};

/** Icon for a document's file type (C1): PDF, image, Word, Excel, archive. */
export function FileTypeIcon({ mimeType, className }: { mimeType: string | null | undefined; className?: string }) {
  const family = fileTypeByMime(mimeType)?.family ?? "pdf";
  const { icon: Icon, tone } = ICONS[family];
  return <Icon className={cn("h-4 w-4 shrink-0", tone, className)} aria-hidden />;
}
