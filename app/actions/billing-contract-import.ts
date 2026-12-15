"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireBillingUser } from "@/lib/auth/dal";
import { logActivity } from "@/lib/activity";
import { loadActiveCatalog } from "@/lib/billing/month-files-server";
import {
  planFingerprint,
  readContractBook,
  validateContractImport,
  type ContractImportCounts,
  type ContractImportIssue,
  type ContractImportPreview,
  type ContractPlan,
} from "@/lib/billing/contract-import";
import { loadContractState } from "@/lib/billing/contract-import-server";
import {
  buildImportPayload,
  issueText,
  readPriceSheet,
  validatePriceImport,
  type ExistingPriceContract,
  type PriceImportCounts,
  type PriceImportPreview,
} from "@/lib/billing/price-import";
import { getAllPriceLines } from "@/lib/billing/queries";
import { BILLING_BUCKET, XLSX_MIME } from "@/lib/billing/server";
import type { FormState } from "@/app/actions/auth";
import { storageError, userError } from "@/lib/errors/user-error-server";

/** Same limit as the price import. */
const MAX_IMPORT_SIZE = 10 * 1024 * 1024;
const MAX_ISSUES_SHOWN = 500;
const MAX_PLANS_SHOWN = 300;

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** What the browser needs to show the preview. */
export interface ClientContractPreview {
  fileName: string;
  sheets: string[];
  rowCount: number;
  counts: ContractImportCounts;
  /** Price rows (DON_GIA), when the file has that sheet. */
  priceCounts: PriceImportCounts | null;
  errorCount: number;
  warningCount: number;
  canImport: boolean;
  issues: ContractImportIssue[];
  issuesTruncated: boolean;
  plans: Omit<ContractPlan, "payload">[];
  plansTruncated: boolean;
  unchanged: number;
  /** Sent back on confirm: the confirm is refused if the writes differ. */
  fingerprint: string;
}

export interface ContractImportState extends FormState {
  preview?: ClientContractPreview;
  imported?: ContractImportCounts & { vehicles_deactivated: number; prices: PriceImportCounts | null };
}

function fileOf(formData: FormData): File | null {
  const f = formData.get("file");
  return f instanceof File && f.size > 0 ? f : null;
}

/**
 * Read the file and check it against the current state: the contract sheets
 * (contract-import.ts) and, when present, DON_GIA through the price import
 * (upsert mode), which sees the warehouses this file creates as existing.
 */
async function readAndValidate(supabase: Supabase, file: File) {
  const buffer = Buffer.from(await file.arrayBuffer());
  const [book, state] = await Promise.all([readContractBook(buffer), loadContractState(supabase)]);
  const preview = validateContractImport(book, state);

  let price: PriceImportPreview | null = null;
  if (book.hasPriceSheet) {
    const [sheet, lines, { catalog }] = await Promise.all([
      readPriceSheet(buffer),
      getAllPriceLines(supabase, { demo: false }),
      loadActiveCatalog(supabase, { fill: true }),
    ]);
    const header = sheet.columns.filter((c) => c === "contract_no" || c === "customer_name" || c === "misa_kho_name");
    if (header.length) {
      preview.issues.push({
        sheet: "DON_GIA",
        row: null,
        level: "error",
        message: "Sheet DON_GIA của file hợp đồng không có cột Tên kho / Số hợp đồng / Khách hàng: ghi các thông tin này ở sheet HOP_DONG.",
      });
    } else if (sheet.rows.length > 0 || sheet.errors.length > 0) {
      const byContract = Map.groupBy(lines, (l) => l.contract_id);
      const existing: ExistingPriceContract[] = [
        ...state.existing.map((c) => ({
          id: c.id,
          code: c.code,
          misa_kho: c.misa_kho,
          misa_kho_name: c.misa_kho_name,
          contract_no: c.contract_no,
          customer_name: c.customer_name,
          lines: byContract.get(c.id) ?? [],
        })),
        // Created by this file before the price rows are written.
        ...preview.newContracts.map((n) => ({ id: `new:${n.misa_kho}`, ...n, lines: [] })),
      ];
      price = validatePriceImport(sheet, { mode: "upsert", existing, catalog, takenCodes: state.takenCodes });
      for (const i of price.issues) {
        preview.issues.push({ sheet: "DON_GIA", row: i.row, level: i.level, message: i.message });
      }
    }
  }
  preview.errorCount = preview.issues.filter((i) => i.level === "error").length;
  preview.warningCount = preview.issues.length - preview.errorCount;
  const hasWrites = preview.plans.length > 0 || (price !== null && hasPriceWrites(price.counts));
  preview.canImport = preview.errorCount === 0 && hasWrites;
  return { buffer, preview, price };
}

function stripImportId(r: PriceImportCounts & { import_id: string }): PriceImportCounts {
  const counts: Partial<typeof r> = { ...r };
  delete counts.import_id;
  return counts as PriceImportCounts;
}

function hasPriceWrites(c: PriceImportCounts): boolean {
  return c.contracts_created + c.contracts_updated + c.lines_inserted + c.lines_updated + c.lines_deleted > 0;
}

function fingerprintOf(preview: ContractImportPreview, price: PriceImportPreview | null): string {
  const raw = planFingerprint(preview.plans) + "|" + JSON.stringify(price?.payloadContracts ?? null);
  return createHash("sha256").update(raw).digest("hex");
}

function toClient(preview: ContractImportPreview, price: PriceImportPreview | null, fileName: string): ClientContractPreview {
  return {
    fileName,
    sheets: [...preview.sheets, ...(price ? ["DON_GIA"] : [])],
    rowCount: preview.rowCount + (price?.rowCount ?? 0),
    counts: preview.counts,
    priceCounts: price?.counts ?? null,
    errorCount: preview.errorCount,
    warningCount: preview.warningCount,
    canImport: preview.canImport,
    issues: preview.issues.slice(0, MAX_ISSUES_SHOWN),
    issuesTruncated: preview.issues.length > MAX_ISSUES_SHOWN,
    plans: preview.plans.slice(0, MAX_PLANS_SHOWN).map((p) => {
      const shown: Partial<ContractPlan> = { ...p };
      delete shown.payload;
      return shown as Omit<ContractPlan, "payload">;
    }),
    plansTruncated: preview.plans.length > MAX_PLANS_SHOWN,
    unchanged: preview.unchanged,
    fingerprint: fingerprintOf(preview, price),
  };
}

function checkFile(file: File | null, t: (k: string) => string): string | null {
  if (!file) return t("errChooseFile");
  if (!file.name.toLowerCase().endsWith(".xlsx")) return t("errFileType");
  if (file.size > MAX_IMPORT_SIZE) return t("errFileSize");
  return null;
}

/** Step 1: read the file and show every error, warning and change. Nothing is written. */
export async function previewContractImport(_prev: ContractImportState, formData: FormData): Promise<ContractImportState> {
  await requireBillingUser();
  const t = await getTranslations("ContractImport");
  const file = fileOf(formData);
  const bad = checkFile(file, t);
  if (bad) return { error: bad };

  const supabase = await createClient();
  const { preview, price } = await readAndValidate(supabase, file!);
  return { preview: toClient(preview, price, file!.name) };
}

/**
 * Step 2: read and check the same file again against the current state and
 * write everything in one transaction (billing_import_contracts, 0058).
 * Refused when the writes differ from what the user previewed.
 */
export async function confirmContractImport(_prev: ContractImportState, formData: FormData): Promise<ContractImportState> {
  const user = await requireBillingUser();
  const t = await getTranslations("ContractImport");
  const file = fileOf(formData);
  const bad = checkFile(file, t);
  if (bad) return { error: bad };

  const supabase = await createClient();
  const { buffer, preview, price } = await readAndValidate(supabase, file!);
  const client = toClient(preview, price, file!.name);
  if (!preview.canImport) return { error: t("errHasErrors"), preview: client };
  if (String(formData.get("fingerprint") ?? "") !== client.fingerprint) return { error: t("errStale"), preview: client };

  // Keep the file, like the price import (the price log points to it).
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  const storagePath = `contract-imports/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.xlsx`;
  const admin = createAdminClient();
  const { error: upErr } = await admin.storage
    .from(BILLING_BUCKET)
    .upload(storagePath, buffer, { contentType: XLSX_MIME, upsert: false });
  if (upErr) return { error: await storageError(upErr, t("errStorage")), preview: client };

  const prices =
    price && hasPriceWrites(price.counts)
      ? buildImportPayload(price, { file_name: file!.name, size_bytes: file!.size, sha256, storage_path: storagePath })
      : null;
  const { data, error } = await supabase.rpc("billing_import_contracts", {
    p_import: { contracts: preview.plans.map((p) => p.payload), prices },
  });
  if (error || !data) {
    await admin.storage.from(BILLING_BUCKET).remove([storagePath]);
    const message = error?.code === "40001" || error?.code === "23514" ? error.message : error ? await userError(error) : t("errImportFailed");
    return { error: message, preview: client };
  }

  const { prices: priceResult, ...counts } = data;
  await logActivity(supabase, {
    action: "billing.contracts_imported",
    entityType: "billing_contract",
    metadata: {
      file_name: file!.name,
      sha256,
      storage_path: storagePath,
      by: user.id,
      ...counts,
      price_import_id: priceResult?.import_id ?? null,
      warehouses: preview.plans.map((p) => p.misaKho),
      warnings: preview.issues.filter((i) => i.level === "warning").map((i) => issueText({ row: i.row, level: "warning", message: i.message })),
    },
  });
  revalidatePath("/billing", "layout");
  return {
    success: t("imported"),
    imported: { ...counts, prices: priceResult ? stripImportId(priceResult) : null },
  };
}
