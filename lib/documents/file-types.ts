/**
 * Document file types accepted by the Documents module (C1, migration 0051).
 * The extension decides the type; the first bytes of the file must match the
 * extension's container family, so a renamed executable or HTML page is
 * refused. Client-safe (the upload form checks the extension, the server
 * checks the bytes again after the upload).
 */

export type FileFamily = "pdf" | "image" | "word" | "excel" | "archive";

/** How the first bytes are checked. */
type Signature = "pdf" | "jpeg" | "png" | "webp" | "heic" | "ole" | "zip" | "rar";

export interface DocumentFileType {
  ext: string;
  mime: string;
  family: FileFamily;
  signature: Signature;
  /** Shown inside the browser (PDF frame / <img>); otherwise always downloaded. */
  inline: boolean;
}

export const DOCUMENT_FILE_TYPES: readonly DocumentFileType[] = [
  { ext: "pdf", mime: "application/pdf", family: "pdf", signature: "pdf", inline: true },
  { ext: "jpg", mime: "image/jpeg", family: "image", signature: "jpeg", inline: true },
  { ext: "jpeg", mime: "image/jpeg", family: "image", signature: "jpeg", inline: true },
  { ext: "png", mime: "image/png", family: "image", signature: "png", inline: true },
  { ext: "webp", mime: "image/webp", family: "image", signature: "webp", inline: true },
  // Browsers other than Safari cannot show HEIC: always a download.
  { ext: "heic", mime: "image/heic", family: "image", signature: "heic", inline: false },
  { ext: "doc", mime: "application/msword", family: "word", signature: "ole", inline: false },
  {
    ext: "docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    family: "word",
    signature: "zip",
    inline: false,
  },
  { ext: "xls", mime: "application/vnd.ms-excel", family: "excel", signature: "ole", inline: false },
  {
    ext: "xlsx",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    family: "excel",
    signature: "zip",
    inline: false,
  },
  { ext: "zip", mime: "application/zip", family: "archive", signature: "zip", inline: false },
  { ext: "rar", mime: "application/vnd.rar", family: "archive", signature: "rar", inline: false },
];

/** Same list as the documents_mime_type_check constraint and the bucket (0051). */
export const DOCUMENT_MIME_TYPES: readonly string[] = [...new Set(DOCUMENT_FILE_TYPES.map((t) => t.mime))];

/** Max file size: 50 MB, the bucket's file_size_limit (0051). */
export const MAX_DOCUMENT_SIZE = 50 * 1024 * 1024;

/** Bytes the server reads back to check the signature. */
export const SIGNATURE_BYTES = 64;

/** `accept` attribute of the file input. */
export const DOCUMENT_ACCEPT = DOCUMENT_FILE_TYPES.map((t) => `.${t.ext}`).join(",");

/** Extensions as shown to users: "PDF, JPG, …". */
export const DOCUMENT_EXTENSIONS_LABEL = DOCUMENT_FILE_TYPES.filter((t) => t.ext !== "jpeg")
  .map((t) => t.ext.toUpperCase())
  .join(", ");

/** Lower-case extension of a file name, "" when there is none. */
export function extensionOf(name: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  return m ? m[1].toLowerCase() : "";
}

/** The accepted type for a file name, by extension; null when not accepted. */
export function fileTypeByName(name: string): DocumentFileType | null {
  const ext = extensionOf(name);
  return DOCUMENT_FILE_TYPES.find((t) => t.ext === ext) ?? null;
}

/** The type stored for a document (mime_type column); null when unknown. */
export function fileTypeByMime(mime: string | null | undefined): DocumentFileType | null {
  return DOCUMENT_FILE_TYPES.find((t) => t.mime === mime) ?? null;
}

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
const startsWith = (bytes: Uint8Array, sig: readonly number[], at = 0) =>
  bytes.length >= at + sig.length && sig.every((b, i) => bytes[at + i] === b);

const HEIC_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"]);

/** Do the first bytes of a file match a signature? */
export function matchesSignature(signature: Signature, head: Uint8Array): boolean {
  switch (signature) {
    case "pdf":
      // "%PDF-" within the first bytes (some writers put a few bytes before it).
      return ascii(head, 0, Math.min(head.length, 32)).includes("%PDF-");
    case "jpeg":
      return startsWith(head, [0xff, 0xd8, 0xff]);
    case "png":
      return startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "webp":
      return head.length >= 12 && ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WEBP";
    case "heic": {
      if (head.length < 16 || ascii(head, 4, 8) !== "ftyp") return false;
      // Major brand, then the compatible brands of the ftyp box.
      const boxSize = Math.min(head.length, (head[0] << 24) | (head[1] << 16) | (head[2] << 8) | head[3]);
      for (let at = 8; at + 4 <= boxSize; at += 4) {
        if (at === 12) continue; // minor version
        if (HEIC_BRANDS.has(ascii(head, at, at + 4))) return true;
      }
      return false;
    }
    case "ole":
      return startsWith(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    case "zip":
      return startsWith(head, [0x50, 0x4b, 0x03, 0x04]);
    case "rar":
      // RAR 4 and RAR 5: "Rar!" 1A 07 00 / 1A 07 01 00.
      return startsWith(head, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]);
  }
}

export type FileCheck =
  | { ok: true; type: DocumentFileType }
  | { ok: false; reason: "type" | "content" | "size" | "empty" };

/**
 * Check a document file: accepted extension, size within 0 < size <= 50 MB,
 * and (when `head` is given) first bytes matching the extension.
 */
export function checkDocumentFile(name: string, size: number, head?: Uint8Array): FileCheck {
  const type = fileTypeByName(name);
  if (!type) return { ok: false, reason: "type" };
  if (size <= 0) return { ok: false, reason: "empty" };
  if (size > MAX_DOCUMENT_SIZE) return { ok: false, reason: "size" };
  if (head && !matchesSignature(type.signature, head)) return { ok: false, reason: "content" };
  return { ok: true, type };
}

/** Content-Disposition for a stored document: inline only for types the browser shows (unknown: download). */
export function dispositionFor(mime: string | null | undefined, wantDownload: boolean): "inline" | "attachment" {
  return !wantDownload && fileTypeByMime(mime)?.inline ? "inline" : "attachment";
}
