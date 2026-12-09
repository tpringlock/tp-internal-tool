/**
 * B4: match the CONG_TRINH sheet of the partner catalogue file against the
 * construction sites (projects) and the billing contracts, row by row:
 * insert, update, unchanged or error, plus the billing contract to link by
 * MISA warehouse code. Pure and client-safe; the import action reads the
 * file (site-import.ts), loads the data and writes the payload.
 *
 * Rules (docs/thiet-ke-b2-b4-doi-tac.md, section 6):
 *  - "Mã công trình" equals a project's code (case ignored) -> update, else insert.
 *  - "Mã KH" must be a partner already in the catalogue; a site is never moved
 *    to another partner by the import (error).
 *  - An absent column keeps the stored value; an empty "Địa chỉ" cell clears
 *    it; an empty "Trạng thái" keeps it (a new site is "Đang thuê").
 *  - "Mã kho MISA" equal to a real contract's warehouse links that contract to
 *    the site when it has none. Contracts are never created, moved to another
 *    site or unlinked here, and their own columns (contract number, dates,
 *    period day, day rule) are only compared: a difference is a warning.
 */
import { NO, SITE_STATUSES, YES } from "./partner-sheet";
import { cleanText, codeKey } from "./partner-fields";
import type { PartnerImportCounts } from "./partner-match";

/** Template column keys of the CONG_TRINH sheet (partner-sheet.ts SITE_COLUMNS). */
export const SITE_FIELDS = [
  "ma_kh",
  "ma_cong_trinh",
  "ten_cong_trinh",
  "dia_chi",
  "misa_kho",
  "so_hop_dong",
  "ngay_ky",
  "ngay_bat_dau",
  "ngay_dau_ky",
  "tinh_ngay_giao",
  "tinh_ngay_tra",
  "trang_thai",
  "ghi_chu",
] as const;
export type SiteField = (typeof SITE_FIELDS)[number];

export interface SiteSheetData {
  fields: SiteField[];
  unknownHeaders: string[];
  rows: { row: number; values: Partial<Record<SiteField, string>> }[];
  errors: string[];
}

export type SiteStatus = "active" | "archived";

export interface ExistingSite {
  id: string;
  code: string;
  name: string;
  client_id: string;
  address: string | null;
  status: SiteStatus;
  created_by: string | null;
}

export interface SitePartner {
  id: string;
  code: string;
  name: string;
}

/** A real (non-demo) billing contract, with its HSTT signing date. */
export interface SiteContract {
  id: string;
  code: string;
  misa_kho: string;
  project_id: string | null;
  contract_no: string;
  contract_start: string | null;
  period_start_day: number;
  count_delivery_day: boolean;
  count_return_day: boolean;
  contract_date: string | null;
}

/** A construction site as offered in the contract form's "Công trình" picker. */
export interface SiteOption {
  id: string;
  code: string;
  name: string;
  clientId: string;
  partnerCode: string;
  partnerName: string;
}

export interface SiteMatchData {
  partners: readonly SitePartner[];
  sites: readonly ExistingSite[];
  /** null = the caller cannot read billing contracts: nothing is linked. */
  contracts: readonly SiteContract[] | null;
}

export type SiteChangeField = "name" | "address" | "status";

export interface SiteChange {
  field: SiteChangeField;
  label: string;
  before: string | null;
  after: string | null;
}

export interface SiteIssue {
  row: number | null;
  level: "error" | "warning";
  message: string;
}

export interface SiteRowResult {
  row: number;
  code: string;
  name: string;
  /** Partner the site belongs to: "CODE (name)". */
  partner: string;
  op: "insert" | "update" | "unchanged" | "error";
  /** Existing site (null for an insert or an error). */
  id: string | null;
  changes: SiteChange[];
  /** Contract linked to this site by the import (it had no site). */
  link: { contractId: string; contractCode: string } | null;
  /** Contract already linked to this site (nothing to do). */
  linkedAlready: string | null;
  /** Values to write; filled for inserts and updates. */
  write: SiteWrite | null;
}

/** One projects row for the upsert: the same keys on every row of one import. */
export interface SiteWrite {
  code: string;
  name: string;
  client_id: string;
  /** undefined = column absent (keep). */
  address?: string | null;
  status?: SiteStatus;
  /** Existing site: kept as is. */
  created_by?: string | null;
}

export interface SiteImportCounts extends Omit<PartnerImportCounts, "recoded"> {
  linked: number;
}

export interface SiteImportPreview {
  fields: SiteField[];
  rowCount: number;
  rows: SiteRowResult[];
  issues: SiteIssue[];
  counts: SiteImportCounts;
  warningCount: number;
  canImport: boolean;
}

/** Project code rule (codeSchema in lib/validation.ts): stored upper case. */
export const SITE_CODE_RE = /^[A-Za-z0-9_-]{2,20}$/;
export const SITE_NAME_MAX = 120;
export const SITE_ADDRESS_MAX = 500;

const STATUS_TEXT: Record<SiteStatus, string> = { active: SITE_STATUSES[0], archived: SITE_STATUSES[1] };

export function siteStatusText(s: SiteStatus): string {
  return STATUS_TEXT[s];
}

function parseStatus(v: string): SiteStatus | null {
  const k = v.toLowerCase();
  if (k === SITE_STATUSES[0].toLowerCase()) return "active";
  if (k === SITE_STATUSES[1].toLowerCase()) return "archived";
  return null;
}

/** "26/07/2026", "26-7-2026" or "2026-07-26" -> "2026-07-26"; null when not a real date. */
export function parseSheetDate(v: string): string | null {
  let d: number, m: number, y: number;
  let match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  if (match) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v))) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "2026-07-26" -> "26/07/2026" (the sheet's date text). */
export function sheetDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** MISA warehouse code as compared here: spaces collapsed, case ignored. */
export function khoKey(v: string): string {
  return cleanText(v).toLowerCase();
}

function parseYesNo(v: string): boolean | null {
  const k = v.toLowerCase();
  if (k === YES.toLowerCase()) return true;
  if (k === NO.toLowerCase()) return false;
  return null;
}

const yesNo = (b: boolean) => (b ? YES : NO);

/** Contract columns of the sheet that differ from the contract: one message each. */
function contractDiffs(
  values: Partial<Record<SiteField, string>>,
  c: SiteContract,
  warn: (message: string) => void,
): void {
  const differs = (label: string, file: string, web: string) =>
    warn(`Hợp đồng ${c.code}: ${label} trên file là "${file}", trên web là "${web || "(trống)"}". Không ghi đè; sửa ở màn Hợp đồng nếu cần.`);

  const no = values.so_hop_dong;
  if (no && cleanText(no) !== cleanText(c.contract_no)) differs("Số hợp đồng", no, c.contract_no);

  for (const [field, label, web] of [
    ["ngay_ky", "Ngày ký hợp đồng", c.contract_date],
    ["ngay_bat_dau", "Ngày bắt đầu thuê", c.contract_start],
  ] as const) {
    const raw = values[field];
    if (!raw) continue;
    const iso = parseSheetDate(raw);
    if (!iso) warn(`${label} "${raw}" không phải ngày dạng ngày/tháng/năm.`);
    else if (iso !== web) differs(label, sheetDate(iso), web ? sheetDate(web) : "");
  }

  const day = values.ngay_dau_ky;
  if (day) {
    const n = Number(day);
    if (!Number.isInteger(n) || n < 2 || n > 28) warn(`Ngày đầu kỳ tính tiền "${day}" phải là số từ 2 đến 28.`);
    else if (n !== c.period_start_day) differs("Ngày đầu kỳ tính tiền", String(n), String(c.period_start_day));
  }

  for (const [field, label, web] of [
    ["tinh_ngay_giao", "Tính ngày giao", c.count_delivery_day],
    ["tinh_ngay_tra", "Tính ngày trả", c.count_return_day],
  ] as const) {
    const raw = values[field];
    if (!raw) continue;
    const b = parseYesNo(raw);
    if (b === null) warn(`${label}: chỉ điền "${YES}" hoặc "${NO}".`);
    else if (b !== web) differs(label, yesNo(b), yesNo(web));
  }
}

export function matchSites(sheet: SiteSheetData, data: SiteMatchData): SiteImportPreview {
  const issues: SiteIssue[] = sheet.errors.map((message) => ({ row: null, level: "error" as const, message }));
  if (sheet.unknownHeaders.length) {
    issues.push({ row: null, level: "warning", message: `Bỏ qua cột không có trong mẫu: ${sheet.unknownHeaders.join(", ")}.` });
  }
  const has = (f: SiteField) => sheet.fields.includes(f);
  if (has("ghi_chu") && sheet.rows.some((r) => r.values.ghi_chu)) {
    issues.push({ row: null, level: "warning", message: "Cột Ghi chú của sheet CONG_TRINH chưa được lưu (công trình chưa có ô ghi chú)." });
  }
  if (data.contracts === null && has("misa_kho") && sheet.rows.some((r) => r.values.misa_kho)) {
    issues.push({
      row: null,
      level: "warning",
      message: "Tài khoản này không xem được hợp đồng bill nên không gắn hợp đồng theo Mã kho MISA. Nhờ kế toán hoặc admin nhập lại sheet này để gắn.",
    });
  }

  const partnerByCode = new Map(data.partners.map((p) => [codeKey(p.code), p]));
  const partnerById = new Map(data.partners.map((p) => [p.id, p]));
  const siteByCode = new Map(data.sites.map((s) => [codeKey(s.code), s]));
  const siteById = new Map(data.sites.map((s) => [s.id, s]));
  const contractByKho = new Map((data.contracts ?? []).map((c) => [khoKey(c.misa_kho), c]));
  const firstByCode = new Map<string, number>();
  const firstByKho = new Map<string, number>();
  const describe = (p: SitePartner) => `${p.code} (${p.name})`;

  const rows: SiteRowResult[] = sheet.rows.map(({ row, values }) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const code = (values.ma_cong_trinh ?? "").toUpperCase();
    const name = values.ten_cong_trinh ?? "";
    const result: SiteRowResult = {
      row,
      code,
      name,
      partner: values.ma_kh ?? "",
      op: "error",
      id: null,
      changes: [],
      link: null,
      linkedAlready: null,
      write: null,
    };

    if (!code) errors.push("Thiếu Mã công trình.");
    else if (!SITE_CODE_RE.test(code)) errors.push(`Mã công trình "${code}" phải dài 2–20 ký tự, chỉ gồm chữ không dấu, số, _ và -.`);
    else {
      const first = firstByCode.get(codeKey(code));
      if (first !== undefined) errors.push(`Mã công trình ${code} trùng với dòng ${first}.`);
      else firstByCode.set(codeKey(code), row);
    }
    if (!name) errors.push("Thiếu Tên công trình.");
    else if (name.length > SITE_NAME_MAX) errors.push(`Tên công trình dài quá ${SITE_NAME_MAX} ký tự.`);

    const partnerCode = values.ma_kh ?? "";
    const partner = partnerCode ? partnerByCode.get(codeKey(partnerCode)) : undefined;
    if (!partnerCode) errors.push("Thiếu Mã KH.");
    else if (!partner) errors.push(`Mã KH ${partnerCode} chưa có trong danh mục đối tác. Nhập sheet KHACH_HANG trước.`);
    else result.partner = describe(partner);

    const address = has("dia_chi") ? (values.dia_chi || null) : undefined;
    if (address && address.length > SITE_ADDRESS_MAX) errors.push(`Địa chỉ công trình dài quá ${SITE_ADDRESS_MAX} ký tự.`);

    let status: SiteStatus | null = null;
    if (values.trang_thai) {
      status = parseStatus(values.trang_thai);
      if (!status) errors.push(`Trạng thái chỉ điền "${SITE_STATUSES[0]}" hoặc "${SITE_STATUSES[1]}".`);
    }

    const existing = code ? siteByCode.get(codeKey(code)) : undefined;
    if (existing && partner && existing.client_id !== partner.id) {
      const owner = partnerById.get(existing.client_id);
      errors.push(
        `Công trình ${existing.code} đang thuộc đối tác ${owner ? describe(owner) : "khác"}. ` +
          "Nhập Excel không chuyển công trình sang đối tác khác.",
      );
    }

    // Contract to link, by MISA warehouse.
    const kho = values.misa_kho ?? "";
    let contract: SiteContract | undefined;
    if (kho && data.contracts) {
      const first = firstByKho.get(khoKey(kho));
      if (first !== undefined) errors.push(`Mã kho MISA ${kho} trùng với dòng ${first}.`);
      else firstByKho.set(khoKey(kho), row);
      contract = contractByKho.get(khoKey(kho));
      if (!contract) {
        warnings.push(`Chưa có hợp đồng bill nào dùng kho ${kho}. Tạo hợp đồng ở màn Hợp đồng rồi nhập lại để gắn.`);
      } else {
        contractDiffs(values, contract, (m) => warnings.push(m));
      }
    }

    const flush = () => {
      for (const message of errors) issues.push({ row, level: "error", message });
      for (const message of warnings) issues.push({ row, level: "warning", message });
    };
    if (errors.length || !partner) {
      flush();
      return result;
    }

    if (contract) {
      if (existing && contract.project_id === existing.id) result.linkedAlready = contract.code;
      else if (contract.project_id) {
        const other = siteById.get(contract.project_id);
        warnings.push(
          `Hợp đồng ${contract.code} đang gắn công trình ${other ? `${other.code} (${other.name})` : "khác"}; không đổi. Muốn đổi thì sửa ở màn Hợp đồng.`,
        );
      } else result.link = { contractId: contract.id, contractCode: contract.code };
    }
    flush();

    const write: SiteWrite = { code, name, client_id: partner.id };
    if (address !== undefined) write.address = address;
    if (has("trang_thai")) write.status = status ?? existing?.status ?? "active";

    if (!existing) {
      result.op = "insert";
      result.write = write;
      return result;
    }

    result.id = existing.id;
    write.code = existing.code;
    write.created_by = existing.created_by;
    if (existing.name !== name) result.changes.push({ field: "name", label: "Tên công trình", before: existing.name, after: name });
    if (address !== undefined && (existing.address ?? null) !== address) {
      result.changes.push({ field: "address", label: "Địa chỉ công trình", before: existing.address, after: address });
    }
    if (write.status && write.status !== existing.status) {
      result.changes.push({ field: "status", label: "Trạng thái", before: siteStatusText(existing.status), after: siteStatusText(write.status) });
    }
    result.op = result.changes.length ? "update" : "unchanged";
    if (result.op === "update") result.write = write;
    return result;
  });

  const counts: SiteImportCounts = {
    inserted: rows.filter((r) => r.op === "insert").length,
    updated: rows.filter((r) => r.op === "update").length,
    unchanged: rows.filter((r) => r.op === "unchanged").length,
    errors: rows.filter((r) => r.op === "error").length,
    linked: rows.filter((r) => r.link).length,
  };
  const fileErrors = issues.some((i) => i.level === "error" && i.row === null);
  issues.sort((a, b) => (a.row ?? 0) - (b.row ?? 0));
  return {
    fields: sheet.fields,
    rowCount: sheet.rows.length,
    rows,
    issues,
    counts,
    warningCount: issues.filter((i) => i.level === "warning").length,
    canImport: !fileErrors && counts.errors === 0 && counts.inserted + counts.updated + counts.linked > 0,
  };
}

export interface SitePayload {
  /** projects rows for one upsert (on id); every row has the same keys. */
  projects: (SiteWrite & { id: string })[];
  /** Contracts to link: contract id -> site id. */
  links: { contractId: string; projectId: string }[];
}

/**
 * What the import writes: new sites get `newId()` and `createdBy`, existing
 * ones keep their code and creator. Contracts link to the new or existing id.
 */
export function buildSitePayload(preview: SiteImportPreview, createdBy: string, newId: () => string): SitePayload {
  const out: SitePayload = { projects: [], links: [] };
  for (const r of preview.rows) {
    if (r.op === "error") continue;
    let id = r.id;
    if (r.write) {
      id ??= newId();
      out.projects.push({ ...r.write, id, created_by: r.op === "insert" ? createdBy : (r.write.created_by ?? null) });
    }
    if (r.link && id) out.links.push({ contractId: r.link.contractId, projectId: id });
  }
  return out;
}
