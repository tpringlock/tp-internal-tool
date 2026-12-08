"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requirePartnerEditor } from "@/lib/auth/dal";
import { logActivity } from "@/lib/activity";
import { partnerSchema, translateFieldErrors } from "@/lib/validation";
import { userError } from "@/lib/errors/user-error-server";
import type { FormState } from "@/app/actions/auth";
import { readPartnerSheet, type PartnerSheetName } from "@/lib/partners/partner-import";
import {
  buildPartnerPayload,
  matchPartners,
  type PartnerImportCounts,
  type PartnerImportPreview,
} from "@/lib/partners/partner-match";
import { loadMisaPartnerCodes, loadPartners } from "@/lib/partners/partners-server";
import { CUSTOMER_SHEET, SUPPLIER_SHEET } from "@/lib/partners/partner-sheet";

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

// ---------------------------------------------------------------------------
// Excel import: preview, then confirm
// ---------------------------------------------------------------------------

/** What the browser needs to show the preview. */
export interface ClientPartnerPreview {
  fileName: string;
  sheet: PartnerSheetName;
  rowCount: number;
  counts: PartnerImportCounts;
  warningCount: number;
  canImport: boolean;
  issues: PartnerImportPreview["issues"];
  issuesTruncated: boolean;
  /** Rows that change something or need a decision (inserts with same-name candidates). */
  rows: PartnerImportPreview["rows"];
  rowsTruncated: boolean;
}

export interface PartnerImportState extends FormState {
  preview?: ClientPartnerPreview;
  imported?: PartnerImportCounts;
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

/** Which sheet to import: customers (B2) or suppliers (B3). One sheet per import. */
function sheetOf(formData: FormData): PartnerSheetName {
  return formData.get("sheet") === SUPPLIER_SHEET ? SUPPLIER_SHEET : CUSTOMER_SHEET;
}

async function readAndMatch(file: File, sheet: PartnerSheetName, merges: Record<number, string>) {
  const supabase = await createClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  const data = await readPartnerSheet(buffer, sheet);
  const codes = [...new Set(data.rows.map((r) => r.values.misa_code ?? "").filter(Boolean))];
  const [existing, misaCodes] = await Promise.all([loadPartners(supabase), loadMisaPartnerCodes(supabase, codes)]);
  return { supabase, preview: matchPartners(data, existing, { misaCodes, merges }) };
}

function toClient(p: PartnerImportPreview, fileName: string): ClientPartnerPreview {
  const shown = p.rows.filter((r) => r.op !== "unchanged" || r.candidates.length > 0);
  return {
    fileName,
    sheet: p.sheet,
    rowCount: p.rowCount,
    counts: p.counts,
    warningCount: p.warningCount,
    canImport: p.canImport,
    issues: p.issues.slice(0, MAX_ISSUES_SHOWN),
    issuesTruncated: p.issues.length > MAX_ISSUES_SHOWN,
    rows: shown.slice(0, MAX_ROWS_SHOWN),
    rowsTruncated: shown.length > MAX_ROWS_SHOWN,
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
  await requirePartnerEditor();
  const file = fileOf(formData);
  const fileError = await checkFile(file);
  if (fileError || !file) return { error: fileError ?? undefined };

  const { preview } = await readAndMatch(file, sheetOf(formData), mergesOf(formData));
  return { preview: toClient(preview, file.name) };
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

  const { supabase, preview } = await readAndMatch(file, sheetOf(formData), mergesOf(formData));
  const client = toClient(preview, file.name);
  if (!preview.canImport) return { error: t("errHasErrors"), preview: client };
  if (JSON.stringify(expected) !== JSON.stringify(preview.counts)) return { error: t("errStale"), preview: client };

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
