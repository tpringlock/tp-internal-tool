import type { DocType } from "../db/types";

/** Vietnamese labels used inside generated filenames (mirrors the DocTypes
 *  message namespace). Diacritics and spaces are intentional and preserved. */
const DOC_TYPE_FILENAME_LABEL: Record<DocType, string> = {
  contract: "Hợp đồng",
  addendum: "Phụ lục hợp đồng",
  payment_record: "Chứng từ thanh toán",
  invoice: "Hóa đơn",
  debt_reconciliation: "Biên bản đối chiếu công nợ",
  handover_minutes: "Biên bản bàn giao",
  correspondence: "Công văn",
  meeting_minutes: "Biên bản họp",
  decision: "Quyết định",
  license: "Giấy phép - chứng chỉ",
  other: "Tài liệu khác",
};

// Characters not allowed in file names across common filesystems.
const ILLEGAL_CHARS = /[/\\:*?"<>|]/g;

/** Make a name safe for one underscore-delimited filename segment. */
function sanitizeSegment(value: string): string {
  return value
    .replace(ILLEGAL_CHARS, "")
    .replace(/_/g, "-") // reserve underscore as the segment delimiter
    .replace(/\s+/g, " ")
    .trim();
}

function formatDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export interface CanonicalNameInput {
  /** Partner name, or "Hành chính" (lib/documents/folders.ts namingSegments). */
  clientName: string;
  /** Project name, or the top-level folder outside projects. */
  projectName: string;
  docType: DocType;
  date: Date;
  /** Short unique suffix so same-day, same-type uploads stay distinct. */
  disambiguator: string;
  /** Extension of the uploaded file, lower case without the dot (C1); default "pdf". */
  extension?: string;
}

/** Only an accepted extension shape ends up in a name or a storage key. */
function safeExtension(ext: string | undefined): string {
  const e = (ext ?? "pdf").toLowerCase();
  return /^[a-z0-9]{1,8}$/.test(e) ? e : "pdf";
}

/** Build the canonical display/download name: Client_Type_Project_YYYYMMDD_id.<ext> */
export function buildCanonicalName(input: CanonicalNameInput): string {
  const client = sanitizeSegment(input.clientName);
  const project = sanitizeSegment(input.projectName);
  const type = DOC_TYPE_FILENAME_LABEL[input.docType];
  const stamp = formatDate(input.date);
  return `${client}_${type}_${project}_${stamp}_${input.disambiguator}.${safeExtension(input.extension)}`;
}

/**
 * Storage object key: under the folder (C2; files uploaded before 0052 stay
 * under their project id) with a stable file id and the file's extension.
 */
export function buildStoragePath(folderId: string, fileId: string, extension?: string): string {
  return `${folderId}/${fileId}.${safeExtension(extension)}`;
}
