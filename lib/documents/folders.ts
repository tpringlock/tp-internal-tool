import type { DocumentZone, UserRole } from "../db/types";

/**
 * Folder tree helpers (C2 + C3, migration 0052). Pure: no database access,
 * shared by server pages, actions and client components.
 */

export const DOCUMENT_ZONES: DocumentZone[] = ["admin", "customer", "supplier"];
/** Folder levels allowed by 0052 (top-level folder = 1). */
export const MAX_FOLDER_DEPTH = 6;
export const MAX_FOLDER_NAME = 120;
/** Prefix used instead of a partner name in canonical names of Hành chính files. */
export const ADMIN_ZONE_NAME = "Hành chính";

export function isDocumentZone(value: unknown): value is DocumentZone {
  return typeof value === "string" && (DOCUMENT_ZONES as string[]).includes(value);
}

/** A folder as the pages load it (row + the names the UI needs). */
export interface FolderNode {
  id: string;
  zone: DocumentZone;
  client_id: string | null;
  project_id: string | null;
  parent_id: string | null;
  name: string | null;
  depth: number;
  /** Name of the folder's project (shown for a project root, whose name is null). */
  projectName?: string | null;
  /** Archived project (its root folder is shown dimmed). */
  projectArchived?: boolean;
  /** Partner name (partner zones). */
  clientName?: string | null;
}

/** Page of a zone: Hành chính, or a partner in the customer / supplier zone. */
export function zoneHref(zone: DocumentZone, clientId?: string | null): string {
  if (zone === "admin" || !clientId) return "/documents/hanh-chinh";
  return zone === "supplier" ? `/documents/suppliers/${clientId}` : `/documents/clients/${clientId}`;
}

/** Page of a folder; the URL carries zone and partner so the sidebar can mark them. */
export function folderHref(f: Pick<FolderNode, "id" | "zone" | "client_id">): string {
  return f.zone === "admin" ? `/documents/hanh-chinh/${f.id}` : `${zoneHref(f.zone, f.client_id)}/folders/${f.id}`;
}

/** A project's root folder: no parent, no name of its own. */
export function isProjectRoot(f: Pick<FolderNode, "project_id" | "parent_id">): boolean {
  return f.project_id !== null && f.parent_id === null;
}

/** Display name: the folder's own name, else (project root) the project's. */
export function folderLabel(f: Pick<FolderNode, "name" | "projectName">): string {
  return f.name ?? f.projectName ?? "";
}

/** Trim and collapse inner whitespace; the database compares names trimmed, case-insensitive. */
export function normalizeFolderName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

/** Folder name key as the 0052 unique indexes compare it. */
export function folderNameKey(name: string): string {
  return normalizeFolderName(name).toLowerCase();
}

/** Folder name check before hitting the database (characters that break filenames are refused). */
export function checkFolderName(name: string): "ok" | "empty" | "too_long" | "invalid" {
  const n = normalizeFolderName(name);
  if (!n) return "empty";
  if (n.length > MAX_FOLDER_NAME) return "too_long";
  if (/[/\\:*?"<>|]/.test(n)) return "invalid";
  return "ok";
}

const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

/** Sort by display name (Vietnamese order); archived project roots last. */
export function sortFolders<T extends FolderNode>(folders: T[]): T[] {
  return [...folders].sort(
    (a, b) =>
      Number(Boolean(a.projectArchived)) - Number(Boolean(b.projectArchived)) ||
      collator.compare(folderLabel(a), folderLabel(b)),
  );
}

export interface FolderIndex<T extends FolderNode = FolderNode> {
  byId: Map<string, T>;
  /** Children per parent id; top-level folders under the key "". */
  children: Map<string, T[]>;
}

/** Index a list of folders (any subset; missing parents are tolerated). */
export function indexFolders<T extends FolderNode>(folders: T[]): FolderIndex<T> {
  const byId = new Map<string, T>();
  const children = new Map<string, T[]>();
  for (const f of folders) byId.set(f.id, f);
  for (const f of folders) {
    const key = f.parent_id ?? "";
    const list = children.get(key);
    if (list) list.push(f);
    else children.set(key, [f]);
  }
  for (const [key, list] of children) children.set(key, sortFolders(list));
  return { byId, children };
}

/** Folders from the top-level one down to `id` (inclusive). Stops at a missing parent. */
export function folderPath<T extends FolderNode>(index: FolderIndex<T>, id: string): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  let current = index.byId.get(id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    out.unshift(current);
    current = current.parent_id ? index.byId.get(current.parent_id) : undefined;
  }
  return out;
}

/** `id` and every folder below it. */
export function descendantIds(index: FolderIndex, id: string): string[] {
  const out: string[] = [];
  const stack = [id];
  const seen = new Set<string>();
  while (stack.length) {
    const next = stack.pop()!;
    if (seen.has(next)) continue;
    seen.add(next);
    out.push(next);
    for (const child of index.children.get(next) ?? []) stack.push(child.id);
  }
  return out;
}

export interface FolderStat {
  docs: number;
  bytes: number;
}

/**
 * Per-folder totals including every folder below it, from per-folder counts
 * (document_folder_stats). Folders without documents get zeros.
 */
export function rollupStats(
  index: FolderIndex,
  direct: Map<string, FolderStat>,
): Map<string, FolderStat> {
  const out = new Map<string, FolderStat>();
  const visit = (id: string, trail: Set<string>): FolderStat => {
    const cached = out.get(id);
    if (cached) return cached;
    const own = direct.get(id) ?? { docs: 0, bytes: 0 };
    const total = { docs: own.docs, bytes: own.bytes };
    trail.add(id);
    for (const child of index.children.get(id) ?? []) {
      if (trail.has(child.id)) continue;
      const s = visit(child.id, trail);
      total.docs += s.docs;
      total.bytes += s.bytes;
    }
    trail.delete(id);
    out.set(id, total);
    return total;
  };
  for (const id of index.byId.keys()) visit(id, new Set());
  return out;
}

/** "Folder cha / Folder con" path text, e.g. for the upload picker and search results. */
export function folderPathLabel<T extends FolderNode>(index: FolderIndex<T>, id: string, separator = " / "): string {
  return folderPath(index, id).map(folderLabel).join(separator);
}

/**
 * The two middle segments of a canonical file name (lib/documents/naming.ts):
 * - folder inside a project: partner + project (unchanged from before C2);
 * - partner-level folder: partner + top-level folder;
 * - Hành chính: "Hành chính" + top-level folder.
 */
export function namingSegments(input: {
  zone: DocumentZone;
  clientName: string | null;
  projectName: string | null;
  topFolderName: string;
}): { clientName: string; projectName: string } {
  if (input.zone === "admin") return { clientName: ADMIN_ZONE_NAME, projectName: input.topFolderName };
  return {
    clientName: input.clientName ?? "",
    projectName: input.projectName ?? input.topFolderName,
  };
}

/** What a user may do in the document zones; mirrors private.can_* in 0052. */
export interface FolderAccess {
  role: UserRole;
  isActive: boolean;
  /** Granted in document_admin_uploaders. */
  adminZoneUploader: boolean;
  /** Projects the user is a member of. */
  memberProjects: ReadonlySet<string>;
}

const isContentManager = (a: FolderAccess) => a.isActive && (a.role === "admin" || a.role === "manager");

export function canUploadAdminZone(a: FolderAccess): boolean {
  return a.isActive && (a.role === "admin" || a.adminZoneUploader);
}

/** View a folder and its documents (private.can_view_folder). */
export function canViewFolder(a: FolderAccess, f: Pick<FolderNode, "zone" | "project_id">): boolean {
  if (!a.isActive) return false;
  if (isContentManager(a) || f.zone === "admin") return true;
  return f.project_id !== null && a.memberProjects.has(f.project_id);
}

/** Upload into, create a subfolder in, or rename a folder (private.can_upload_folder). */
export function canUploadToFolder(a: FolderAccess, f: Pick<FolderNode, "zone" | "project_id">): boolean {
  if (!a.isActive) return false;
  if (f.zone === "admin") return canUploadAdminZone(a);
  return isContentManager(a) || (f.project_id !== null && a.memberProjects.has(f.project_id));
}

/** Create a top-level folder in a zone (Hành chính, or under a partner). */
export function canCreateTopFolder(a: FolderAccess, zone: DocumentZone): boolean {
  return zone === "admin" ? canUploadAdminZone(a) : isContentManager(a);
}

/** Rename a folder: uploaders, except a project root (renamed with its project). */
export function canRenameFolder(a: FolderAccess, f: Pick<FolderNode, "zone" | "project_id" | "parent_id">): boolean {
  return !isProjectRoot(f) && canUploadToFolder(a, f);
}

/** Create a subfolder: uploaders, while the depth limit allows. */
export function canCreateSubfolder(a: FolderAccess, f: Pick<FolderNode, "zone" | "project_id" | "depth">): boolean {
  return f.depth < MAX_FOLDER_DEPTH && canUploadToFolder(a, f);
}

/** Share one file publicly (share_links_insert in 0052). */
export function canShareDocument(a: FolderAccess, f: Pick<FolderNode, "zone" | "project_id">): boolean {
  if (!a.isActive) return false;
  if (f.zone === "admin") return canUploadAdminZone(a);
  return a.role === "admin" || (f.project_id !== null && a.memberProjects.has(f.project_id));
}
