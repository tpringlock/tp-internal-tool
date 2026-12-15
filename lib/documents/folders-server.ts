import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, DocumentZone, Profile } from "@/lib/db/types";
import { indexFolders, rollupStats, type FolderAccess, type FolderIndex, type FolderNode, type FolderStat } from "./folders";

type Supabase = SupabaseClient<Database>;

const PAGE = 1000;

/** Columns of a folder plus its project's name / status (project roots show the project's name). */
const FOLDER_SELECT =
  "id, zone, client_id, project_id, parent_id, name, depth, projects ( name, status ), clients ( name )";

type FolderRow = Omit<FolderNode, "projectName" | "projectArchived" | "clientName"> & {
  projects: { name: string; status: "active" | "archived" } | null;
  clients: { name: string } | null;
};

function toNode(r: FolderRow): FolderNode {
  return {
    id: r.id,
    zone: r.zone,
    client_id: r.client_id,
    project_id: r.project_id,
    parent_id: r.parent_id,
    name: r.name,
    depth: r.depth,
    projectName: r.projects?.name ?? null,
    projectArchived: r.projects?.status === "archived",
    clientName: r.clients?.name ?? null,
  };
}

/**
 * The caller's rights in the document zones. Membership and the Hành chính
 * grant are read under RLS (each user sees their own rows); the database
 * enforces the same rules again (private.can_* in 0052).
 */
export async function loadFolderAccess(
  supabase: Supabase,
  user: { id: string; profile: Pick<Profile, "role" | "is_active"> },
): Promise<FolderAccess> {
  const [{ data: members }, { data: grant }] = await Promise.all([
    supabase.from("project_members").select("project_id").eq("user_id", user.id),
    supabase.from("document_admin_uploaders").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  return {
    role: user.profile.role,
    isActive: user.profile.is_active,
    adminZoneUploader: Boolean(grant),
    memberProjects: new Set((members ?? []).map((m) => m.project_id)),
  };
}

/**
 * Visible folders of one zone (and partner), paged past the 1000-row limit.
 * RLS returns only folders the caller may see.
 */
export async function loadZoneFolders(
  supabase: Supabase,
  zone: DocumentZone,
  clientId?: string | null,
): Promise<FolderNode[]> {
  const out: FolderNode[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from("document_folders").select(FOLDER_SELECT).eq("zone", zone);
    if (zone !== "admin" && clientId) query = query.eq("client_id", clientId);
    const { data, error } = await query
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<FolderRow[]>();
    if (error) throw error;
    out.push(...(data ?? []).map(toNode));
    if (!data || data.length < PAGE) return out;
  }
}

/** Every visible folder of every zone (upload picker), paged. */
export async function loadAllFolders(supabase: Supabase): Promise<FolderNode[]> {
  const out: FolderNode[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("document_folders")
      .select(FOLDER_SELECT)
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<FolderRow[]>();
    if (error) throw error;
    out.push(...(data ?? []).map(toNode));
    if (!data || data.length < PAGE) return out;
  }
}

/** One folder (null when it does not exist or the caller may not see it). */
export async function loadFolder(supabase: Supabase, id: string): Promise<FolderNode | null> {
  const { data } = await supabase
    .from("document_folders")
    .select(FOLDER_SELECT)
    .eq("id", id)
    .maybeSingle<FolderRow>();
  return data ? toNode(data) : null;
}

/** Visible document count / bytes per folder (document_folder_stats; RLS applies). */
export async function loadFolderStats(supabase: Supabase): Promise<Map<string, FolderStat>> {
  const out = new Map<string, FolderStat>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .rpc("document_folder_stats")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of data ?? []) out.set(r.folder_id, { docs: Number(r.doc_count), bytes: Number(r.byte_sum) });
    if (!data || data.length < PAGE) return out;
  }
}

export interface ZoneTree {
  folders: FolderNode[];
  index: FolderIndex;
  /** Totals including subfolders. */
  totals: Map<string, FolderStat>;
}

/** Folders of a zone (and partner) with rolled-up counts. */
export async function loadZoneTree(
  supabase: Supabase,
  zone: DocumentZone,
  clientId?: string | null,
  stats?: Map<string, FolderStat>,
): Promise<ZoneTree> {
  const [folders, direct] = await Promise.all([
    loadZoneFolders(supabase, zone, clientId),
    stats ? Promise.resolve(stats) : loadFolderStats(supabase),
  ]);
  const index = indexFolders(folders);
  return { folders, index, totals: rollupStats(index, direct) };
}

export interface ZonePartnerCount {
  zone: DocumentZone;
  clientId: string;
  clientName: string;
  count: number;
}

/** Visible document count per partner and zone (sidebar). */
export async function documentCountsByPartnerZone(supabase: Supabase): Promise<ZonePartnerCount[]> {
  const { data, error } = await supabase.rpc("document_counts_by_partner_zone");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    zone: r.zone,
    clientId: r.client_id,
    clientName: r.client_name,
    count: Number(r.doc_count),
  }));
}

/** The folder and its ancestors, top-level first (at most MAX_FOLDER_DEPTH reads). */
export async function loadFolderPath(supabase: Supabase, folder: FolderNode): Promise<FolderNode[]> {
  const path = [folder];
  let current = folder;
  while (current.parent_id && path.length < 10) {
    const parent = await loadFolder(supabase, current.parent_id);
    if (!parent) break;
    path.unshift(parent);
    current = parent;
  }
  return path;
}
