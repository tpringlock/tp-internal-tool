import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import type { DocType, DocumentZone } from "@/lib/db/types";
import { folderLabel, folderPath, folderPathLabel, indexFolders } from "./folders";
import { loadZoneFolders } from "./folders-server";
import { isShortCode } from "./share-code";

/**
 * Public share links (C4 + C6). Three kinds reach the same branded page:
 * one file (share_links), a partner's customer-zone folder
 * (folder_share_links) and a bundle of chosen files (share_bundles, 0053).
 * A link is found by its short code (/s/<code>) or, for the two older kinds,
 * by the long token of /share/<token> and /share/folder/<token>.
 *
 * Callers are anonymous, so rows are read with the service role, and only
 * after the link is found, unexpired and not revoked. Any document served
 * through a link is checked to belong to that link.
 */

export type ShareLookup = { code: string } | { token: string };

export type ShareKind = "file" | "folder" | "bundle";

export interface SharedFile {
  id: string;
  name: string;
  mimeType: string;
  docType: DocType;
  fileSize: number;
  createdAt: string;
  /** Folder label the public page groups by. */
  group: string;
}

interface ShareBase {
  /** Short code (0053); every link has one. */
  code: string;
  expiresAt: string;
}

export type ResolvedShare =
  | (ShareBase & { kind: "file"; shareId: string; file: SharedFile })
  | (ShareBase & { kind: "folder"; shareId: string; clientId: string; title: string; files: SharedFile[] })
  | (ShareBase & {
      kind: "bundle";
      bundleId: string;
      title: string;
      zone: DocumentZone;
      partnerName: string | null;
      files: SharedFile[];
    });

/** One document requested through a link, with what the route needs to stream and log it. */
export interface SharedDocument {
  kind: ShareKind;
  code: string;
  documentId: string;
  storagePath: string;
  canonicalName: string;
  mimeType: string;
}

const isLive = (row: { expires_at: string; revoked_at: string | null }) =>
  !row.revoked_at && new Date(row.expires_at).getTime() >= Date.now();

interface DocRow {
  id: string;
  canonical_name: string;
  mime_type: string;
  doc_type: DocType;
  file_size: number;
  created_at: string;
  folder_id: string;
  storage_path: string;
}

const DOC_COLUMNS = "id, canonical_name, mime_type, doc_type, file_size, created_at, folder_id, storage_path";

function toFile(d: DocRow, group: string): SharedFile {
  return {
    id: d.id,
    name: d.canonical_name,
    mimeType: d.mime_type,
    docType: d.doc_type,
    fileSize: d.file_size,
    createdAt: d.created_at,
    group,
  };
}

// ---------------------------------------------------------------------------
// Link rows
// ---------------------------------------------------------------------------

interface FileLinkRow {
  id: string;
  short_code: string;
  document_id: string;
  expires_at: string;
  revoked_at: string | null;
}
interface FolderLinkRow {
  id: string;
  short_code: string;
  client_id: string;
  expires_at: string;
  revoked_at: string | null;
  clients: { name: string } | null;
}
interface BundleRow {
  id: string;
  name: string;
  zone: DocumentZone;
  client_id: string | null;
  short_code: string;
  expires_at: string;
  revoked_at: string | null;
  clients: { name: string } | null;
}

type LinkRow =
  | { kind: "file"; row: FileLinkRow }
  | { kind: "folder"; row: FolderLinkRow }
  | { kind: "bundle"; row: BundleRow };

/**
 * The live link behind a short code or long token, or null when it is
 * unknown, expired or revoked. A long token is only ever a file or folder
 * link (bundles have short codes only).
 */
async function findLink(lookup: ShareLookup, only?: ShareKind): Promise<LinkRow | null> {
  const admin = createAdminClient();
  const byCode = "code" in lookup;
  const key = byCode ? lookup.code : lookup.token;
  if (byCode ? !isShortCode(key) : !key || key.length > 200) return null;
  const column = byCode ? "short_code" : "token";
  const want = (k: ShareKind) => !only || only === k;

  const [file, folder, bundle] = await Promise.all([
    want("file")
      ? admin
          .from("share_links")
          .select("id, short_code, document_id, expires_at, revoked_at")
          .eq(column, key)
          .maybeSingle<FileLinkRow>()
      : null,
    want("folder")
      ? admin
          .from("folder_share_links")
          .select("id, short_code, client_id, expires_at, revoked_at, clients ( name )")
          .eq(column, key)
          .maybeSingle<FolderLinkRow>()
      : null,
    want("bundle") && byCode
      ? admin
          .from("share_bundles")
          .select("id, name, zone, client_id, short_code, expires_at, revoked_at, clients ( name )")
          .eq("short_code", key)
          .maybeSingle<BundleRow>()
      : null,
  ]);

  if (file?.data) return isLive(file.data) ? { kind: "file", row: file.data } : null;
  if (folder?.data) return isLive(folder.data) && folder.data.clients ? { kind: "folder", row: folder.data } : null;
  if (bundle?.data) return isLive(bundle.data) ? { kind: "bundle", row: bundle.data } : null;
  return null;
}

// ---------------------------------------------------------------------------
// Whole link (page, metadata, preview image)
// ---------------------------------------------------------------------------

async function folderFiles(clientId: string): Promise<SharedFile[]> {
  const admin = createAdminClient();
  // C2: a folder link covers the partner's customer zone only.
  const [{ data }, folders] = await Promise.all([
    admin
      .from("documents")
      .select(`${DOC_COLUMNS}, document_folders!inner ( zone, client_id )`)
      .eq("document_folders.zone", "customer")
      .eq("document_folders.client_id", clientId)
      .order("created_at", { ascending: false }),
    loadZoneFolders(admin, "customer", clientId),
  ]);
  const index = indexFolders(folders);
  const files: SharedFile[] = [];
  for (const d of (data ?? []) as unknown as DocRow[]) {
    const top = folderPath(index, d.folder_id)[0];
    if (top) files.push(toFile(d, folderLabel(top)));
  }
  // Groups (top-level folders) by name, newest file first inside each.
  return files.sort((a, b) => a.group.localeCompare(b.group, "vi"));
}

async function bundleFiles(row: BundleRow): Promise<SharedFile[]> {
  const admin = createAdminClient();
  const [{ data }, folders] = await Promise.all([
    admin
      .from("share_bundle_items")
      .select(`position, documents ( ${DOC_COLUMNS} )`)
      .eq("bundle_id", row.id)
      .order("position"),
    loadZoneFolders(admin, row.zone, row.client_id),
  ]);
  const index = indexFolders(folders);
  const items = (data ?? []) as unknown as { position: number; documents: DocRow | null }[];
  return items
    .filter((i): i is { position: number; documents: DocRow } => i.documents !== null)
    .map((i) => toFile(i.documents, folderPathLabel(index, i.documents.folder_id, " › ")));
}

async function resolveShareUncached(lookup: ShareLookup, only?: ShareKind): Promise<ResolvedShare | null> {
  const link = await findLink(lookup, only);
  if (!link) return null;
  const admin = createAdminClient();

  if (link.kind === "file") {
    const { data } = await admin.from("documents").select(DOC_COLUMNS).eq("id", link.row.document_id).maybeSingle<DocRow>();
    if (!data) return null;
    return {
      kind: "file",
      code: link.row.short_code,
      expiresAt: link.row.expires_at,
      shareId: link.row.id,
      file: toFile(data, ""),
    };
  }

  if (link.kind === "folder") {
    return {
      kind: "folder",
      code: link.row.short_code,
      expiresAt: link.row.expires_at,
      shareId: link.row.id,
      clientId: link.row.client_id,
      title: link.row.clients?.name ?? "",
      files: await folderFiles(link.row.client_id),
    };
  }

  return {
    kind: "bundle",
    code: link.row.short_code,
    expiresAt: link.row.expires_at,
    bundleId: link.row.id,
    title: link.row.name,
    zone: link.row.zone,
    partnerName: link.row.clients?.name ?? null,
    files: await bundleFiles(link.row),
  };
}

/**
 * The live link with its files; cached per request (page + metadata share
 * one lookup). `by`: a short code (any kind), or the long token of an old
 * /share/<token> (file) or /share/folder/<token> (folder) address.
 */
export const resolveShare = cache(
  (by: "code" | "file-token" | "folder-token", key: string): Promise<ResolvedShare | null> =>
    by === "code"
      ? resolveShareUncached({ code: key })
      : resolveShareUncached({ token: key }, by === "file-token" ? "file" : "folder"),
);

// ---------------------------------------------------------------------------
// One document through a link (file route)
// ---------------------------------------------------------------------------

/**
 * The document a link serves: the link's own file, or `documentId` when it
 * belongs to the folder / bundle of the link. Null otherwise (unknown, dead
 * link, or a document outside the link), so ids cannot be probed.
 */
export async function resolveSharedDocument(
  lookup: ShareLookup,
  documentId: string | null,
  only?: ShareKind,
): Promise<SharedDocument | null> {
  const link = await findLink(lookup, only);
  if (!link) return null;
  const admin = createAdminClient();
  const out = (d: { id: string; storage_path: string; canonical_name: string; mime_type: string }): SharedDocument => ({
    kind: link.kind,
    code: link.row.short_code,
    documentId: d.id,
    storagePath: d.storage_path,
    canonicalName: d.canonical_name,
    mimeType: d.mime_type,
  });

  if (link.kind === "file") {
    if (documentId && documentId !== link.row.document_id) return null;
    const { data } = await admin
      .from("documents")
      .select("id, storage_path, canonical_name, mime_type")
      .eq("id", link.row.document_id)
      .maybeSingle();
    return data ? out(data) : null;
  }

  if (!documentId) return null;

  if (link.kind === "folder") {
    const { data } = await admin
      .from("documents")
      .select("id, storage_path, canonical_name, mime_type, document_folders!inner ( zone, client_id )")
      .eq("id", documentId)
      .eq("document_folders.zone", "customer")
      .eq("document_folders.client_id", link.row.client_id)
      .maybeSingle<{ id: string; storage_path: string; canonical_name: string; mime_type: string }>();
    return data ? out(data) : null;
  }

  const { data } = await admin
    .from("share_bundle_items")
    .select("documents ( id, storage_path, canonical_name, mime_type )")
    .eq("bundle_id", link.row.id)
    .eq("document_id", documentId)
    .maybeSingle<{ documents: { id: string; storage_path: string; canonical_name: string; mime_type: string } | null }>();
  return data?.documents ? out(data.documents) : null;
}

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------

/** activity_log action prefix and entity of a link kind. */
export function shareLogTarget(share: ResolvedShare): { prefix: string; entityType: string; entityId: string } {
  switch (share.kind) {
    case "file":
      return { prefix: "share", entityType: "document", entityId: share.file.id };
    case "folder":
      return { prefix: "folder_share", entityType: "client", entityId: share.clientId };
    case "bundle":
      return { prefix: "share_bundle", entityType: "share_bundle", entityId: share.bundleId };
  }
}

export function sharePrefix(kind: ShareKind): string {
  return kind === "file" ? "share" : kind === "folder" ? "folder_share" : "share_bundle";
}
