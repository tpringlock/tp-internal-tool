/**
 * Match the rows of a partner sheet against the catalogue (clients, 0050)
 * and decide, row by row: insert, update (possibly with a new code),
 * unchanged, or error. Pure and client-safe; the import action reads the
 * file (partner-import.ts) and loads the catalogue, the RPC partners_import
 * writes the payload.
 *
 * Matching (docs/thiet-ke-b2-b4-doi-tac.md, section 6):
 *  1. code equals a partner's code (case ignored)        -> update
 *  2. new code, tax code equals a partner's tax code     -> update + new code
 *  3. code of partner A but tax code of partner B        -> error
 *  4. nothing matches                                    -> insert; when the
 *     name equals a partner's name and one side has no tax code, the row
 *     lists that partner so the user can choose "merge into it" instead.
 * An absent column keeps the stored value; an empty cell clears it.
 */
import type { PartnerImportPayload } from "@/lib/db/types";
import {
  PARTNER_CODE_MAX,
  PARTNER_CODE_RE,
  PARTNER_TEXT_FIELDS,
  RELATION_FIELDS,
  codeKey,
  isValidEmail,
  isValidTaxCode,
  nameKey,
  normalizeTaxCode,
  textValue,
  type PartnerField,
  type PartnerValues,
} from "./partner-fields";
import type { PartnerSheetData } from "./partner-import";
import { NO, YES, SUPPLIER_SHEET } from "./partner-sheet";

export const MAX_TEXT_LENGTH = 500;

export type ExistingPartner = PartnerValues & { id: string };

export type PartnerFieldValue = string | boolean | null;

export interface PartnerChange {
  field: PartnerField;
  before: PartnerFieldValue;
  after: PartnerFieldValue;
}

export interface PartnerIssue {
  /** Excel row; null = the whole file. */
  row: number | null;
  level: "error" | "warning";
  message: string;
}

export interface PartnerCandidate {
  id: string;
  code: string;
  name: string;
}

export type PartnerRowOp = "insert" | "update" | "unchanged" | "error";

export interface PartnerRowResult {
  row: number;
  code: string;
  name: string;
  op: PartnerRowOp;
  /** Partner updated (null for an insert or an error). */
  id: string | null;
  /** Old code when the update changes it (rule 2, or a merge). */
  recodeFrom: string | null;
  /** Set when the row was merged into a same-name partner by the user. */
  merged: boolean;
  changes: PartnerChange[];
  /** Same-name partners the user may merge an insert into (rule 4). */
  candidates: PartnerCandidate[];
  /** Values to write: every present field for an insert, the changed ones for an update. */
  values: Partial<PartnerValues>;
}

export interface PartnerImportCounts {
  inserted: number;
  updated: number;
  recoded: number;
  unchanged: number;
  errors: number;
}

export interface PartnerImportPreview {
  sheet: PartnerSheetData["sheet"];
  fields: PartnerField[];
  rowCount: number;
  rows: PartnerRowResult[];
  issues: PartnerIssue[];
  counts: PartnerImportCounts;
  warningCount: number;
  canImport: boolean;
}

export interface PartnerMatchOptions {
  /** MISA customer / vendor codes known to the cache; null = do not check. */
  misaCodes?: ReadonlySet<string> | null;
  /** Row -> partner id the user chose to merge a same-name insert into. */
  merges?: Readonly<Record<number, string>>;
}

const LABEL: Record<PartnerField, string> = {
  code: "Mã",
  name: "Tên công ty (in hoa)",
  name_normal: "Tên công ty (chữ thường)",
  short_name: "Tên rút gọn",
  tax_code: "Mã số thuế",
  address: "Địa chỉ",
  phone: "Điện thoại",
  email: "Email",
  bank_account: "Số tài khoản",
  bank_name: "Ngân hàng",
  representative: "Người đại diện",
  representative_title: "Chức vụ",
  contact_name: "Người liên hệ",
  contact_phone: "SĐT người liên hệ",
  misa_code: "Mã trên MISA",
  note: "Ghi chú",
  is_customer: "Khách hàng",
  is_supplier: "Nhà cung cấp",
  rents_to_tp: "Cho TP thuê",
  rents_from_tp: "Thuê của TP",
  trades_with_tp: "Mua bán",
};

export function partnerFieldLabel(field: PartnerField): string {
  return LABEL[field];
}

const same = (a: PartnerFieldValue | undefined, b: PartnerFieldValue | undefined) =>
  (a ?? null) === (b ?? null) || ((a ?? "") === "" && (b ?? "") === "");

const describe = (p: { code: string; name: string }) => `${p.code} (${p.name})`;

interface ParsedRow {
  row: number;
  values: Partial<PartnerValues>;
  errors: string[];
  warnings: string[];
}

function parseRow(
  sheet: PartnerSheetData,
  row: PartnerSheetData["rows"][number],
  misaCodes: ReadonlySet<string> | null | undefined,
): ParsedRow {
  const out: ParsedRow = { row: row.row, values: {}, errors: [], warnings: [] };
  const supplierSheet = sheet.sheet === SUPPLIER_SHEET;

  const code = row.values.code ?? "";
  if (!code) out.errors.push(`Thiếu ${supplierSheet ? "Mã NCC" : "Mã KH"}.`);
  else if (code.length > PARTNER_CODE_MAX) out.errors.push(`Mã dài quá ${PARTNER_CODE_MAX} ký tự.`);
  else if (!PARTNER_CODE_RE.test(code)) out.errors.push(`Mã "${code}" chỉ được gồm chữ, số và các ký tự _ - . / (không có dấu cách).`);
  out.values.code = code;

  for (const field of PARTNER_TEXT_FIELDS) {
    if (!(field in row.values)) continue;
    const raw = row.values[field] ?? "";
    const value = field === "tax_code" ? normalizeTaxCode(raw) : textValue(raw);
    if (value && value.length > MAX_TEXT_LENGTH) out.errors.push(`${LABEL[field]} dài quá ${MAX_TEXT_LENGTH} ký tự.`);
    out.values[field] = (field === "name" ? (value ?? "") : value) as never;
  }
  if (!out.values.name) out.errors.push("Thiếu Tên công ty (in hoa).");

  const tax = out.values.tax_code;
  if (tax && !isValidTaxCode(tax)) {
    out.warnings.push(`Mã số thuế "${tax}" không đúng dạng 10 số hoặc 10 số-3 số.`);
  }
  const email = out.values.email;
  if (email && !isValidEmail(email)) out.warnings.push(`Email "${email}" không đúng dạng.`);
  const misa = out.values.misa_code;
  if (misa && misaCodes && !misaCodes.has(misa)) out.warnings.push(`Mã trên MISA "${misa}" không có trong danh mục MISA đã đồng bộ.`);

  for (const field of RELATION_FIELDS) {
    if (!(field in row.values)) continue;
    const raw = (row.values[field] ?? "").toLowerCase();
    if (raw === "" || raw === NO.toLowerCase()) out.values[field] = false;
    else if (raw === YES.toLowerCase()) out.values[field] = true;
    else out.errors.push(`${LABEL[field]}: chỉ điền "${YES}" hoặc "${NO}".`);
  }

  // The sheet decides the role; the other role is never touched.
  if (supplierSheet) out.values.is_supplier = true;
  else out.values.is_customer = true;
  return out;
}

export function matchPartners(
  sheet: PartnerSheetData,
  existing: readonly ExistingPartner[],
  options: PartnerMatchOptions = {},
): PartnerImportPreview {
  const issues: PartnerIssue[] = sheet.errors.map((message) => ({ row: null, level: "error" as const, message }));
  if (sheet.unknownHeaders.length) {
    issues.push({
      row: null,
      level: "warning",
      message: `Bỏ qua cột không có trong mẫu: ${sheet.unknownHeaders.join(", ")}.`,
    });
  }

  const parsed = sheet.rows.map((r) => parseRow(sheet, r, options.misaCodes));

  // Duplicates inside the file.
  const firstByCode = new Map<string, number>();
  const firstByTax = new Map<string, number>();
  for (const p of parsed) {
    const ck = p.values.code ? codeKey(p.values.code) : "";
    if (ck) {
      const first = firstByCode.get(ck);
      if (first !== undefined) p.errors.push(`Mã ${p.values.code} trùng với dòng ${first}.`);
      else firstByCode.set(ck, p.row);
    }
    const tax = p.values.tax_code;
    if (tax) {
      const first = firstByTax.get(tax);
      if (first !== undefined) p.errors.push(`Mã số thuế ${tax} trùng với dòng ${first}.`);
      else firstByTax.set(tax, p.row);
    }
  }

  const byCode = new Map(existing.map((e) => [codeKey(e.code), e]));
  const byTax = new Map<string, ExistingPartner>();
  for (const e of existing) {
    const t = normalizeTaxCode(e.tax_code);
    if (t) byTax.set(t, e);
  }
  const byId = new Map(existing.map((e) => [e.id, e]));
  const byName = Map.groupBy(existing, (e) => nameKey(e.name));
  const claimedBy = new Map<string, number>();

  const rows: PartnerRowResult[] = parsed.map((p) => {
    const base: PartnerRowResult = {
      row: p.row,
      code: p.values.code ?? "",
      name: p.values.name ?? "",
      op: "error",
      id: null,
      recodeFrom: null,
      merged: false,
      changes: [],
      candidates: [],
      values: {},
    };
    const fail = () => {
      for (const message of p.errors) issues.push({ row: p.row, level: "error", message });
      for (const message of p.warnings) issues.push({ row: p.row, level: "warning", message });
      return base;
    };
    if (p.errors.length) return fail();

    const code = p.values.code!;
    const tax = p.values.tax_code ?? null;
    const codeHit = byCode.get(codeKey(code));
    const taxHit = tax ? byTax.get(tax) : undefined;
    if (codeHit && taxHit && codeHit.id !== taxHit.id) {
      p.errors.push(`Mã ${code} là của ${describe(codeHit)} nhưng mã số thuế ${tax} là của ${describe(taxHit)}.`);
      return fail();
    }

    let target = codeHit ?? taxHit;
    if (!target) {
      // Rule 4: same name, and one side has no tax code -> may be the same partner.
      base.candidates = (byName.get(nameKey(p.values.name!)) ?? [])
        .filter((e) => !tax || !normalizeTaxCode(e.tax_code))
        .map((e) => ({ id: e.id, code: e.code, name: e.name }));
      const mergeId = options.merges?.[p.row];
      if (mergeId && base.candidates.some((c) => c.id === mergeId)) {
        target = byId.get(mergeId);
        base.merged = true;
      }
    }

    if (target) {
      const first = claimedBy.get(target.id);
      if (first !== undefined) {
        p.errors.push(`Dòng này và dòng ${first} cùng trỏ tới đối tác ${describe(target)}.`);
        return fail();
      }
      claimedBy.set(target.id, p.row);
    }

    for (const message of p.warnings) issues.push({ row: p.row, level: "warning", message });

    if (!target) {
      base.op = "insert";
      base.values = { ...p.values };
      if (sheet.sheet === SUPPLIER_SHEET) base.values.is_customer = false;
      return base;
    }

    base.id = target.id;
    if (target.code !== code) base.recodeFrom = target.code;
    for (const [field, after] of Object.entries(p.values) as [keyof PartnerValues, PartnerFieldValue][]) {
      // Stored tax codes may still hold spaces (0021 import): compare them normalised.
      const before = (field === "tax_code" ? normalizeTaxCode(target.tax_code) : target[field]) as PartnerFieldValue;
      if (field === "code" ? before !== after : !same(before, after)) {
        base.changes.push({ field, before, after });
        (base.values as Record<string, PartnerFieldValue>)[field] = after;
      }
    }
    base.op = base.changes.length ? "update" : "unchanged";
    return base;
  });

  const counts: PartnerImportCounts = {
    inserted: rows.filter((r) => r.op === "insert").length,
    updated: rows.filter((r) => r.op === "update").length,
    recoded: rows.filter((r) => r.op === "update" && r.recodeFrom !== null).length,
    unchanged: rows.filter((r) => r.op === "unchanged").length,
    errors: rows.filter((r) => r.op === "error").length,
  };
  const fileErrors = issues.some((i) => i.level === "error" && i.row === null);
  issues.sort((a, b) => (a.row ?? 0) - (b.row ?? 0));
  return {
    sheet: sheet.sheet,
    fields: sheet.fields,
    rowCount: sheet.rows.length,
    rows,
    issues,
    counts,
    warningCount: issues.filter((i) => i.level === "warning").length,
    canImport: !fileErrors && counts.errors === 0 && counts.inserted + counts.updated > 0,
  };
}

/** Rows for partners_import: inserts with every present field, updates with the changed ones. */
export function buildPartnerPayload(preview: PartnerImportPreview): PartnerImportPayload[] {
  return preview.rows
    .filter((r) => r.op === "insert" || r.op === "update")
    .map((r) => ({ id: r.op === "insert" ? null : r.id, ...r.values }));
}
