"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requirePartnerEditor } from "@/lib/auth/dal";
import { canEditBilling } from "@/lib/auth/roles";
import { logActivity } from "@/lib/activity";
import { partnerSchema, siteSchema, translateFieldErrors } from "@/lib/validation";
import { userError } from "@/lib/errors/user-error-server";
import type { FormState } from "@/app/actions/auth";
import { readPartnerSheet, type PartnerSheetName } from "@/lib/partners/partner-import";
import {
  buildPartnerPayload,
  matchPartners,
  partnerFieldLabel,
  type PartnerCandidate,
  type PartnerFieldValue,
  type PartnerImportPreview,
} from "@/lib/partners/partner-match";
import {
  loadMisaPartnerCodes,
  loadPartners,
  loadSiteContracts,
  loadSites,
} from "@/lib/partners/partners-server";
import { CUSTOMER_SHEET, SITE_SHEET, SUPPLIER_SHEET } from "@/lib/partners/partner-sheet";
import { readSiteSheet } from "@/lib/partners/site-import";
import { buildSitePayload, matchSites, type SiteImportPreview } from "@/lib/partners/site-match";

/** Postgres unique-violation error code. */
const UNIQUE_VIOLATION = "23505";
const MAX_IMPORT_SIZE = 5 * 1024 * 1024;
const MAX_ISSUES_SHOWN = 300;
const MAX_ROWS_SHOWN = 500;

function revalidatePartners() {
  revalidatePath("/partners", "layout");
  // Partner names show in the Documents sidebar and as Bên A in billing.
  revalidatePath("/documents", "layout");
  revalidatePath("/billing", "layout");
  revalidatePath("/admin", "layout");
}

/** Only paths back into the app that asked for a new partner (the HSTT tab of a contract). */
function safeReturnTo(v: FormDataEntryValue | null): string | null {
  const s = String(v ?? "");
  return /^\/billing\/contracts\/[0-9a-f-]{36}\?tab=hstt$/.test(s) ? s : null;
}

/** Map a unique violation onto the field it is about (code or tax code). */
async function uniqueError(message: string): Promise<FormState> {
  const t = await getTranslations("Partners");
  return message.includes("tax_code")
    ? { fieldErrors: { tax_code: [t("errTaxCodeInUse")] } }
    : { fieldErrors: { code: [t("errCodeInUse")] } };
}

export async function createPartner(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePartnerEditor();
  const parsed = partnerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clients")
    .insert({ ...parsed.data, created_by: user.id, updated_by: user.id })
    .select("id")
    .single();
  if (error || !data) {
    if (error?.code === UNIQUE_VIOLATION) return uniqueError(error.message);
    const t = await getTranslations("Partners");
    return { error: error ? await userError(error) : t("errSaveFailed") };
  }

  await logActivity(supabase, {
    action: "partner.created",
    entityType: "client",
    entityId: data.id,
    metadata: { code: parsed.data.code, name: parsed.data.name },
  });
  revalidatePartners();
  redirect(safeReturnTo(formData.get("return_to")) ?? `/partners/${data.id}`);
}

/**
 * Documents sidebar, Nhà cung cấp zone: add a supplier in one step and open
 * its documents. Either flags a partner that already exists (a customer that
 * also sells to TP: same company, same tax code) or creates a new one with
 * only the basic fields; the rest is filled on /partners later.
 */
export async function quickAddSupplier(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePartnerEditor();
  const t = await getTranslations("DocFolders");
  const supabase = await createClient();
  const relations = {
    rents_to_tp: formData.get("rents_to_tp") === "on",
    rents_from_tp: formData.get("rents_from_tp") === "on",
    trades_with_tp: formData.get("trades_with_tp") === "on",
  };

  const existingId = String(formData.get("client_id") ?? "");
  if (existingId) {
    if (!/^[0-9a-f-]{36}$/.test(existingId)) return { error: t("supplierPickInvalid") };
    const { data, error } = await supabase
      .from("clients")
      .update({ is_supplier: true, ...relations, updated_by: user.id })
      .eq("id", existingId)
      .select("id, code, name")
      .maybeSingle();
    if (error) return { error: await userError(error) };
    // RLS filtered it out, or it was deleted meanwhile.
    if (!data) return { error: t("supplierPickInvalid") };
    await logActivity(supabase, {
      action: "partner.updated",
      entityType: "client",
      entityId: data.id,
      metadata: { code: data.code, name: data.name, is_supplier: true, via: "documents" },
    });
    revalidatePartners();
    redirect(`/documents/suppliers/${data.id}`);
  }

  const parsed = partnerSchema.safeParse({
    code: formData.get("code"),
    name: formData.get("name"),
    tax_code: formData.get("tax_code"),
    address: formData.get("address"),
    is_customer: false,
    is_supplier: true,
    ...relations,
  });
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }
  const { data, error } = await supabase
    .from("clients")
    .insert({ ...parsed.data, created_by: user.id, updated_by: user.id })
    .select("id")
    .single();
  if (error || !data) {
    if (error?.code === UNIQUE_VIOLATION) {
      if (error.message.includes("tax_code")) return { fieldErrors: { tax_code: [t("supplierTaxCodeInUse")] } };
      return uniqueError(error.message);
    }
    return { error: error ? await userError(error) : t("supplierSaveFailed") };
  }
  await logActivity(supabase, {
    action: "partner.created",
    entityType: "client",
    entityId: data.id,
    metadata: { code: parsed.data.code, name: parsed.data.name, via: "documents" },
  });
  revalidatePartners();
  redirect(`/documents/suppliers/${data.id}`);
}

export async function updatePartner(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePartnerEditor();
  const t = await getTranslations("Partners");
  const id = String(formData.get("id") ?? "");
  const parsed = partnerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clients")
    .update({ ...parsed.data, updated_by: user.id })
    .eq("id", id)
    .select("id");
  if (error) {
    if (error.code === UNIQUE_VIOLATION) return uniqueError(error.message);
    return { error: await userError(error) };
  }
  if (!data || data.length === 0) return { error: t("errNotFound") };

  await logActivity(supabase, {
    action: "partner.updated",
    entityType: "client",
    entityId: id,
    metadata: { code: parsed.data.code, name: parsed.data.name },
  });
  revalidatePartners();
  return { success: t("saved") };
}

/**
 * Add or edit a construction site (project) of a partner, from the partner
 * page (B4). Admins, managers and accountants (RLS 0050). The partner of an
 * existing site is never changed here; members and documents stay on the
 * admin project page.
 */
export async function savePartnerSite(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePartnerEditor();
  const t = await getTranslations("Partners");
  const id = String(formData.get("id") ?? "");
  const parsed = siteSchema.safeParse({
    name: formData.get("name"),
    code: formData.get("code"),
    client_id: formData.get("client_id"),
    status: formData.get("status") ?? "active",
    address: formData.get("address") ?? "",
  });
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }

  const supabase = await createClient();
  const { client_id, ...fields } = parsed.data;
  const { data, error } = id
    ? await supabase.from("projects").update(fields).eq("id", id).select("id")
    : await supabase.from("projects").insert({ ...parsed.data, created_by: user.id }).select("id");
  if (error) {
    if (error.code === UNIQUE_VIOLATION) return { fieldErrors: { code: [t("errSiteCodeInUse")] } };
    return { error: await userError(error) };
  }
  const saved = data?.[0];
  if (!saved) return { error: t("errSiteNotFound") };

  await logActivity(supabase, {
    action: id ? "project.updated" : "project.created",
    entityType: "project",
    entityId: saved.id,
    metadata: { code: parsed.data.code, client_id },
  });
  revalidatePartners();
  return { success: id ? t("siteSaved") : t("siteCreated", { name: parsed.data.name }) };
}

// ---------------------------------------------------------------------------
// Excel import: preview, then confirm
// ---------------------------------------------------------------------------

/** Sheets the import reads: customers (B2), suppliers (B3), construction sites (B4). One per import. */
export type ImportSheetName = PartnerSheetName | typeof SITE_SHEET;

/** Counts of one import; `recoded` for partner sheets, `linked` (contracts) for sites. */
export interface ImportCounts {
  inserted: number;
  updated: number;
  unchanged: number;
  errors: number;
  recoded?: number;
  linked?: number;
}

/** One preview row as the browser shows it (partner or site). */
export interface ImportPreviewRow {
  row: number;
  code: string;
  name: string;
  op: "insert" | "update" | "unchanged" | "error";
  /** Partner rows: old code when the update changes it, merge choice. */
  recodeFrom: string | null;
  merged: boolean;
  candidates: PartnerCandidate[];
  changes: { label: string; before: PartnerFieldValue; after: PartnerFieldValue }[];
  /** Site rows: owning partner, contract linked now / already linked. */
  partner?: string;
  link?: string | null;
  linkedAlready?: string | null;
}

/** What the browser needs to show the preview. */
export interface ClientPartnerPreview {
  fileName: string;
  sheet: ImportSheetName;
  rowCount: number;
  counts: ImportCounts;
  warningCount: number;
  canImport: boolean;
  issues: PartnerImportPreview["issues"];
  issuesTruncated: boolean;
  /** Rows that change something or need a decision (inserts with same-name candidates, contracts to link). */
  rows: ImportPreviewRow[];
  rowsTruncated: boolean;
}

export interface PartnerImportState extends FormState {
  preview?: ClientPartnerPreview;
  imported?: ImportCounts;
}

function fileOf(formData: FormData): File | null {
  const f = formData.get("file");
  return f instanceof File && f.size > 0 ? f : null;
}

/** Row -> partner id chosen in the preview ("merge into"), as sent by the form. */
function mergesOf(formData: FormData): Record<number, string> {
  const out: Record<number, string> = {};
  for (const [k, v] of formData) {
    const m = /^merge_(\d+)$/.exec(k);
    if (m && typeof v === "string" && v) out[Number(m[1])] = v;
  }
  return out;
}

function sheetOf(formData: FormData): ImportSheetName {
  const s = formData.get("sheet");
  return s === SUPPLIER_SHEET || s === SITE_SHEET ? s : CUSTOMER_SHEET;
}

type Matched =
  | { kind: "partners"; preview: PartnerImportPreview }
  | { kind: "sites"; preview: SiteImportPreview };

async function readAndMatch(file: File, sheet: ImportSheetName, merges: Record<number, string>, linkContracts: boolean) {
  const supabase = await createClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  if (sheet === SITE_SHEET) {
    const data = await readSiteSheet(buffer);
    // Linking writes billing_contracts: only billing editors (admin, accountant) see them here.
    const [partners, sites, contracts] = await Promise.all([
      loadPartners(supabase),
      loadSites(supabase),
      linkContracts ? loadSiteContracts(supabase) : Promise.resolve(null),
    ]);
    const matched: Matched = { kind: "sites", preview: matchSites(data, { partners, sites, contracts }) };
    return { supabase, matched };
  }
  const data = await readPartnerSheet(buffer, sheet);
  const codes = [...new Set(data.rows.map((r) => r.values.misa_code ?? "").filter(Boolean))];
  const [existing, misaCodes] = await Promise.all([loadPartners(supabase), loadMisaPartnerCodes(supabase, codes)]);
  const matched: Matched = { kind: "partners", preview: matchPartners(data, existing, { misaCodes, merges }) };
  return { supabase, matched };
}

function toClient(m: Matched, fileName: string, sheet: ImportSheetName): ClientPartnerPreview {
  const p = m.preview;
  const rows: ImportPreviewRow[] =
    m.kind === "partners"
      ? m.preview.rows
          .filter((r) => r.op !== "unchanged" || r.candidates.length > 0)
          .map((r) => ({
            row: r.row,
            code: r.code,
            name: r.name,
            op: r.op,
            recodeFrom: r.recodeFrom,
            merged: r.merged,
            candidates: r.candidates,
            changes: r.changes.map((c) => ({ label: partnerFieldLabel(c.field), before: c.before, after: c.after })),
          }))
      : m.preview.rows
          .filter((r) => r.op !== "unchanged" || r.link)
          .map((r) => ({
            row: r.row,
            code: r.code,
            name: r.name,
            op: r.op,
            recodeFrom: null,
            merged: false,
            candidates: [],
            changes: r.changes.map((c) => ({ label: c.label, before: c.before, after: c.after })),
            partner: r.partner,
            link: r.link?.contractCode ?? null,
            linkedAlready: r.linkedAlready,
          }));
  return {
    fileName,
    sheet,
    rowCount: p.rowCount,
    counts: p.counts,
    warningCount: p.warningCount,
    canImport: p.canImport,
    issues: p.issues.slice(0, MAX_ISSUES_SHOWN),
    issuesTruncated: p.issues.length > MAX_ISSUES_SHOWN,
    rows: rows.slice(0, MAX_ROWS_SHOWN),
    rowsTruncated: rows.length > MAX_ROWS_SHOWN,
  };
}

async function checkFile(file: File | null): Promise<string | null> {
  const t = await getTranslations("Partners");
  if (!file) return t("errChooseFile");
  if (!file.name.toLowerCase().endsWith(".xlsx")) return t("errFileType");
  if (file.size > MAX_IMPORT_SIZE) return t("errFileSize");
  return null;
}

/** Step 1: read the file and show every error, warning and change. Nothing is written. */
export async function previewPartnerImport(_prev: PartnerImportState, formData: FormData): Promise<PartnerImportState> {
  const user = await requirePartnerEditor();
  const file = fileOf(formData);
  const fileError = await checkFile(file);
  if (fileError || !file) return { error: fileError ?? undefined };

  const sheet = sheetOf(formData);
  const { matched } = await readAndMatch(file, sheet, mergesOf(formData), canEditBilling(user.profile.role));
  return { preview: toClient(matched, file.name, sheet) };
}

/**
 * Step 2: read and match the same file again against the current catalogue
 * (with the merges the user chose) and write it in one transaction
 * (partners_import). Refused when the result differs from the preview the
 * user saw (someone changed the catalogue in between).
 */
export async function confirmPartnerImport(_prev: PartnerImportState, formData: FormData): Promise<PartnerImportState> {
  const user = await requirePartnerEditor();
  const t = await getTranslations("Partners");
  const file = fileOf(formData);
  const fileError = await checkFile(file);
  if (fileError || !file) return { error: fileError ?? undefined };

  let expected: unknown = null;
  try {
    expected = JSON.parse(String(formData.get("expected") ?? "null"));
  } catch {
    expected = null;
  }

  const sheet = sheetOf(formData);
  const { supabase, matched } = await readAndMatch(file, sheet, mergesOf(formData), canEditBilling(user.profile.role));
  const client = toClient(matched, file.name, sheet);
  if (!matched.preview.canImport) return { error: t("errHasErrors"), preview: client };
  if (JSON.stringify(expected) !== JSON.stringify(matched.preview.counts)) return { error: t("errStale"), preview: client };

  if (matched.kind === "sites") return writeSites(supabase, matched.preview, client, file.name, user.id);

  const preview = matched.preview;
  const { data, error } = await supabase.rpc("partners_import", { p_rows: buildPartnerPayload(preview) });
  if (error || !data) {
    if (error?.code === UNIQUE_VIOLATION) return { error: t("errStale"), preview: client };
    return { error: error ? await userError(error) : t("errImportFailed"), preview: client };
  }

  await logActivity(supabase, {
    action: "partner.imported",
    entityType: "client",
    metadata: {
      file_name: file.name,
      sheet: preview.sheet,
      ...preview.counts,
      recoded: preview.rows
        .filter((r) => r.op === "update" && r.recodeFrom)
        .slice(0, 200)
        .map((r) => `${r.recodeFrom} -> ${r.code}`),
      by: user.id,
    },
  });
  revalidatePartners();
  return { success: t("imported"), imported: preview.counts };
}

/**
 * B4 write: every new / changed site in ONE upsert statement (all or
 * nothing), then each contract linked to its site. A contract is only linked
 * while it still has no site, so a link made by someone else in between is
 * never overwritten; such a contract is reported, the sites stay saved.
 */
async function writeSites(
  supabase: Awaited<ReturnType<typeof createClient>>,
  preview: SiteImportPreview,
  client: ClientPartnerPreview,
  fileName: string,
  userId: string,
): Promise<PartnerImportState> {
  const t = await getTranslations("Partners");
  const payload = buildSitePayload(preview, userId, () => crypto.randomUUID());
  if (payload.projects.length > 0) {
    const { error } = await supabase.from("projects").upsert(payload.projects, { onConflict: "id" });
    if (error) {
      if (error.code === UNIQUE_VIOLATION) return { error: t("errStale"), preview: client };
      return { error: await userError(error), preview: client };
    }
  }

  const codeOf = new Map(preview.rows.flatMap((r) => (r.link ? [[r.link.contractId, r.link.contractCode] as const] : [])));
  const linked: string[] = [];
  const notLinked: string[] = [];
  for (const l of payload.links) {
    const { data, error } = await supabase
      .from("billing_contracts")
      .update({ project_id: l.projectId })
      .eq("id", l.contractId)
      .is("project_id", null)
      .select("id");
    if (error || !data || data.length === 0) notLinked.push(codeOf.get(l.contractId) ?? l.contractId);
    else linked.push(codeOf.get(l.contractId) ?? l.contractId);
  }

  await logActivity(supabase, {
    action: "project.imported",
    entityType: "project",
    metadata: {
      file_name: fileName,
      sheet: SITE_SHEET,
      ...preview.counts,
      linked_contracts: linked.slice(0, 200),
      not_linked: notLinked.slice(0, 200),
      by: userId,
    },
  });
  revalidatePartners();
  const imported = { ...preview.counts, linked: linked.length };
  if (notLinked.length > 0) {
    return { error: t("errSiteLinkFailed", { contracts: notLinked.join(", ") }), imported };
  }
  return { success: t("imported"), imported };
}
