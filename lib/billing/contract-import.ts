import ExcelJS from "exceljs";
import {
  CONTRACT_SHEET,
  LIST_SHEETS,
  SHEET_COLUMNS,
  cellText,
  matchSheetHeader,
  parseCell,
  sheetColumn,
  type CellKind,
  type ContractBookSheet,
  type ListSheet,
  type ParsedCell,
} from "./contract-sheet";
import { PRICE_SHEET } from "./price-sheet";
import { contractCodeForKho } from "./price-import";
import { cleanText, normalizeCode } from "./text";

/**
 * Excel import of whole contracts (contract-sheet.ts):
 *
 *   readContractBook(buffer)             xlsx -> rows of each sheet (exceljs)
 *   validateContractImport(book, ctx)    rows + current DB state -> preview:
 *                                        errors (block) / warnings (don't),
 *                                        every field old -> new, every list,
 *                                        and the p_import of
 *                                        billing_import_contracts (0058)
 *
 * The DON_GIA sheet is checked by the price import itself (price-import.ts);
 * the action only feeds it the warehouses this file creates.
 */

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export interface BookRow {
  /** Excel row number (header = 1). */
  row: number;
  /** Parsed value of every column present in the sheet. */
  cells: Record<string, ParsedCell>;
}

export interface ContractBook {
  /** Sheets found, with the keys of their recognised columns in file order. */
  sheets: Partial<Record<ContractBookSheet, { columns: string[]; rows: BookRow[] }>>;
  hasPriceSheet: boolean;
  /** File-level problems: unreadable file, duplicate or unknown column… */
  errors: { sheet: ContractBookSheet | null; message: string }[];
  warnings: { sheet: ContractBookSheet; message: string }[];
}

/** Hard cap so a wrong file can't make the preview huge. */
export const MAX_BOOK_ROWS = 5000;

function cellRaw(v: ExcelJS.CellValue): unknown {
  if (v && typeof v === "object" && !(v instanceof Date)) {
    if ("result" in v) return v.result ?? null;
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("text" in v) return v.text;
    if ("error" in v) return String(v.error);
  }
  return v;
}

export async function readContractBook(data: ArrayBuffer | Buffer | Uint8Array): Promise<ContractBook> {
  const out: ContractBook = { sheets: {}, hasPriceSheet: false, errors: [], warnings: [] };
  const wb = new ExcelJS.Workbook();
  try {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    out.errors.push({ sheet: null, message: "Không đọc được file. Hãy lưu lại dưới dạng .xlsx (Excel Workbook) rồi thử lại." });
    return out;
  }
  out.hasPriceSheet = !!wb.getWorksheet(PRICE_SHEET);

  for (const sheet of [CONTRACT_SHEET, ...LIST_SHEETS] as ContractBookSheet[]) {
    const ws = wb.getWorksheet(sheet);
    if (!ws) continue;
    const colOf = new Map<string, number>();
    const header = ws.getRow(1);
    for (let c = 1; c <= Math.max(ws.columnCount, header.cellCount); c++) {
      const text = cleanText(String(cellRaw(header.getCell(c).value) ?? ""));
      if (!text) continue;
      const col = matchSheetHeader(sheet, text);
      if (!col) {
        out.warnings.push({ sheet, message: `Cột "${text}" không thuộc mẫu, bỏ qua.` });
      } else if (colOf.has(col.key)) {
        out.errors.push({ sheet, message: `Cột "${col.header}" xuất hiện 2 lần ở dòng tiêu đề.` });
      } else {
        colOf.set(col.key, c);
      }
    }
    if (!colOf.has("misa_kho")) {
      out.errors.push({ sheet, message: `Sheet ${sheet} thiếu cột "Mã kho" ở dòng 1.` });
      continue;
    }
    const columns = [...colOf.keys()].sort((a, b) => colOf.get(a)! - colOf.get(b)!);
    const rows: BookRow[] = [];
    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const cells: Record<string, ParsedCell> = {};
      let any = false;
      for (const key of columns) {
        const col = sheetColumn(sheet, key);
        const v = parseCell(col.kind, cellRaw(row.getCell(colOf.get(key)!).value));
        cells[key] = v;
        if (v !== null) any = true;
      }
      if (!any) continue;
      if (rows.length >= MAX_BOOK_ROWS) {
        out.errors.push({ sheet, message: `Sheet ${sheet} có quá ${MAX_BOOK_ROWS} dòng.` });
        break;
      }
      rows.push({ row: r, cells });
    }
    out.sheets[sheet] = { columns, rows };
  }
  if (Object.keys(out.sheets).length === 0 && !out.hasPriceSheet && out.errors.length === 0) {
    out.errors.push({
      sheet: null,
      message: `Không thấy sheet nào của mẫu (${[CONTRACT_SHEET, ...LIST_SHEETS, PRICE_SHEET].join(", ")}). Hãy dùng file mẫu.`,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Current state
// ---------------------------------------------------------------------------

export interface ExistingHstt {
  client_id: string | null;
  contract_type: string;
  contract_date: string | null;
  du_an_ten: string;
  du_an_dia_chi: string;
  can_cu_override: string | null;
  vat_percent: number;
  opening_debt: number | null;
  opening_debt_month: string | null;
  advances_note: string;
  updated_at: string;
}

export interface ExistingTransport {
  name: string;
  unit: string;
  unit_price: number;
  active: boolean;
  updated_at: string;
}
export interface ExistingAdvance {
  paid_on: string | null;
  amount: number;
  updated_at: string;
}
export interface ExistingDebt {
  kind: "invoice" | "payment";
  happened_on: string | null;
  doc_no: string;
  description: string;
  amount: number;
  updated_at: string;
}

export interface ExistingContract {
  id: string;
  code: string;
  misa_kho: string;
  misa_kho_name: string;
  contract_no: string;
  customer_name: string;
  project_name: string;
  period_start_day: number;
  contract_start: string | null;
  count_delivery_day: boolean;
  count_return_day: boolean;
  active: boolean;
  updated_at: string;
  /** Has a confirmed calculation: changes to the period / VAT / opening debt get a warning. */
  hasConfirmed: boolean;
  hstt: ExistingHstt | null;
  transport: ExistingTransport[];
  advances: ExistingAdvance[];
  debt: ExistingDebt[];
}

export interface ImportClient {
  id: string;
  code: string;
  name: string;
  tax_code: string | null;
  is_customer: boolean;
}

export interface ContractImportContext {
  /** Every REAL contract (is_demo = false). */
  existing: readonly ExistingContract[];
  clients: readonly ImportClient[];
  /** Every contract code in use (real and demo), to keep new codes unique. */
  takenCodes: readonly string[];
}

// ---------------------------------------------------------------------------
// Preview
// ---------------------------------------------------------------------------

export interface ContractImportIssue {
  sheet: ContractBookSheet | "DON_GIA" | null;
  row: number | null;
  /** Column header, for display. */
  column?: string;
  level: "error" | "warning";
  message: string;
}

export interface FieldChange {
  field: string;
  label: string;
  old: string;
  new: string;
  cleared: boolean;
}

export interface ListChange {
  sheet: ListSheet;
  /** Headers and rows of the new list, as text. */
  header: string[];
  rows: string[][];
  /** Rows of the current list, as text (to compare). */
  before: string[][];
  changed: boolean;
}

type Json = string | number | boolean | null;

export interface PayloadContract {
  misa_kho: string;
  create: boolean;
  base: {
    contract_at: string | null;
    hstt_at: string | null;
    transport: { n: number; at: string | null };
    advances: { n: number; at: string | null };
    debt: { n: number; at: string | null };
  };
  contract: Record<string, Json>;
  hstt: Record<string, Json>;
  transport: { name: string; unit: string; unit_price: number; active: boolean }[] | null;
  advances: { paid_on: string | null; amount: number }[] | null;
  debt: { kind: string; happened_on: string | null; doc_no: string; description: string; amount: number }[] | null;
}

export interface ContractPlan {
  misaKho: string;
  isNew: boolean;
  code: string;
  title: string;
  fieldChanges: FieldChange[];
  lists: ListChange[];
  payload: PayloadContract;
}

/** A warehouse the file creates: the price import must treat it as existing. */
export interface NewContractInfo {
  misa_kho: string;
  code: string;
  misa_kho_name: string;
  contract_no: string;
  customer_name: string;
}

export interface ContractImportCounts {
  contracts_created: number;
  contracts_updated: number;
  transport_lists: number;
  advance_lists: number;
  debt_lists: number;
}

export interface ContractImportPreview {
  sheets: ContractBookSheet[];
  rowCount: number;
  issues: ContractImportIssue[];
  errorCount: number;
  warningCount: number;
  /** Only contracts with something to write. */
  plans: ContractPlan[];
  unchanged: number;
  newContracts: NewContractInfo[];
  counts: ContractImportCounts;
  canImport: boolean;
}

const CONTRACT_FIELDS = [
  "misa_kho_name",
  "contract_no",
  "customer_name",
  "project_name",
  "period_start_day",
  "contract_start",
  "count_delivery_day",
  "count_return_day",
  "active",
] as const;
const HSTT_FIELDS = [
  "client",
  "contract_type",
  "contract_date",
  "du_an_ten",
  "du_an_dia_chi",
  "can_cu_override",
  "vat_percent",
  "opening_debt_month",
  "opening_debt",
  "advances_note",
] as const;
/** Changing these after a confirmed period may change the HSTT of that period. */
const SENSITIVE = new Set(["period_start_day", "count_delivery_day", "count_return_day", "vat_percent", "opening_debt", "opening_debt_month"]);

const NEW_CONTRACT_DEFAULTS = {
  misa_kho_name: "",
  contract_no: "",
  customer_name: "",
  project_name: "",
  period_start_day: 26,
  contract_start: null,
  count_delivery_day: true,
  count_return_day: false,
  active: true,
};
const NEW_HSTT_DEFAULTS: Omit<ExistingHstt, "updated_at"> = {
  client_id: null,
  contract_type: "Hợp đồng kinh tế",
  contract_date: null,
  du_an_ten: "",
  du_an_dia_chi: "",
  can_cu_override: null,
  vat_percent: 8,
  opening_debt: null,
  opening_debt_month: null,
  advances_note: "",
};
/** Columns stored as '' (not null) when empty. */
const EMPTY_STRING_FIELDS = new Set(["misa_kho_name", "contract_no", "du_an_ten", "du_an_dia_chi", "advances_note"]);

function isError(v: ParsedCell): v is { error: string } {
  return typeof v === "object" && v !== null;
}

const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
const latest = (xs: readonly { updated_at: string }[]): string | null =>
  xs.length ? xs.reduce((m, x) => (x.updated_at > m ? x.updated_at : m), xs[0].updated_at) : null;
const fmtMoney = (n: number) => new Intl.NumberFormat("vi-VN").format(n);

function display(kind: CellKind, v: Json): string {
  if (kind === "money" && typeof v === "number") return fmtMoney(v);
  return cellText(kind, v);
}

function taxKey(s: string | null | undefined): string {
  return (s ?? "").replace(/\s/g, "");
}

export function validateContractImport(book: ContractBook, ctx: ContractImportContext): ContractImportPreview {
  const issues: ContractImportIssue[] = [];
  const err = (sheet: ContractImportIssue["sheet"], row: number | null, message: string, column?: string) =>
    issues.push({ sheet, row, column, level: "error", message });
  const warn = (sheet: ContractImportIssue["sheet"], row: number | null, message: string, column?: string) =>
    issues.push({ sheet, row, column, level: "warning", message });
  for (const e of book.errors) err(e.sheet, null, e.message);
  for (const w of book.warnings) warn(w.sheet, null, w.message);

  const byKho = new Map(ctx.existing.map((c) => [normalizeCode(c.misa_kho), c]));
  const clientByCode = new Map(ctx.clients.map((c) => [c.code.trim().toLocaleLowerCase("vi"), c]));
  const clientByTax = new Map(ctx.clients.filter((c) => taxKey(c.tax_code)).map((c) => [taxKey(c.tax_code), c]));
  const clientById = new Map(ctx.clients.map((c) => [c.id, c]));
  const taken = new Set(ctx.takenCodes);

  /** Cell errors of a row; returns false when the row has one. */
  const rowCells = (sheet: ContractBookSheet, r: BookRow): boolean => {
    let ok = true;
    for (const [key, v] of Object.entries(r.cells)) {
      const col = sheetColumn(sheet, key);
      if (isError(v)) {
        err(sheet, r.row, v.error, col.header);
        ok = false;
      } else if (typeof v === "string" && col.maxLength && v.length > col.maxLength) {
        err(sheet, r.row, `Dài quá ${col.maxLength} ký tự.`, col.header);
        ok = false;
      }
    }
    return ok;
  };
  const khoOf = (r: BookRow) => {
    const v = r.cells.misa_kho;
    return typeof v === "string" ? normalizeCode(v) : "";
  };

  interface Draft {
    kho: string;
    existing: ExistingContract | null;
    row: number | null;
    contract: Record<string, Json>;
    hstt: Record<string, Json>;
    code: string;
    lists: Partial<Record<ListSheet, { rows: BookRow[]; clear: boolean }>>;
  }
  const drafts = new Map<string, Draft>();
  const draftFor = (kho: string): Draft => {
    let d = drafts.get(kho);
    if (!d) {
      const existing = byKho.get(kho) ?? null;
      d = { kho, existing, row: null, contract: {}, hstt: {}, code: existing?.code ?? "", lists: {} };
      drafts.set(kho, d);
    }
    return d;
  };

  // --- HOP_DONG --------------------------------------------------------------
  const hd = book.sheets[CONTRACT_SHEET];
  for (const r of hd?.rows ?? []) {
    const kho = khoOf(r);
    if (!kho) {
      err(CONTRACT_SHEET, r.row, "Thiếu Mã kho.", "Mã kho");
      continue;
    }
    if (drafts.get(kho)?.row) {
      err(CONTRACT_SHEET, r.row, `Mã kho ${kho} có 2 dòng (dòng ${drafts.get(kho)!.row} và dòng ${r.row}).`, "Mã kho");
      continue;
    }
    const d = draftFor(kho);
    d.row = r.row;
    if (!rowCells(CONTRACT_SHEET, r)) continue;
    const c = r.cells;
    const ex = d.existing;
    const isNew = !ex;

    for (const key of CONTRACT_FIELDS) {
      if (!(key in c)) continue;
      const v = c[key] as Json;
      const col = sheetColumn(CONTRACT_SHEET, key);
      if (v === null && col.empty === "keep") continue;
      d.contract[key] = v === null && EMPTY_STRING_FIELDS.has(key) ? "" : v;
    }
    if (typeof d.contract.period_start_day === "number") {
      const n = d.contract.period_start_day;
      if (n < 2 || n > 28) err(CONTRACT_SHEET, r.row, "Ngày đầu kỳ phải từ 2 đến 28.", "Ngày đầu kỳ");
    }

    for (const key of HSTT_FIELDS) {
      if (!(key in c)) continue;
      const v = c[key] as Json;
      const col = sheetColumn(CONTRACT_SHEET, key);
      if (v === null && col.empty === "keep") continue;
      if (key === "client") {
        if (v === null) {
          d.hstt.client_id = null;
          continue;
        }
        const s = String(v);
        const found = clientByCode.get(s.toLocaleLowerCase("vi")) ?? clientByTax.get(taxKey(s));
        if (!found) {
          err(CONTRACT_SHEET, r.row, `Không có đối tác mã hoặc MST "${s}" trong danh mục đối tác. Thêm ở trang Đối tác trước.`, col.header);
        } else {
          if (!found.is_customer) warn(CONTRACT_SHEET, r.row, `${found.name} chưa được đánh dấu là khách hàng trong danh mục đối tác.`, col.header);
          d.hstt.client_id = found.id;
        }
        continue;
      }
      d.hstt[key] = v === null && EMPTY_STRING_FIELDS.has(key) ? "" : v;
    }

    if (isNew) {
      const given = typeof c.code === "string" ? c.code.toLowerCase() : "";
      if (given) {
        if (!/^[a-z0-9][a-z0-9_-]*$/.test(given) || given.length < 2 || given.length > 40) {
          err(CONTRACT_SHEET, r.row, "Mã hợp đồng chỉ gồm chữ thường không dấu, số, - và _, dài 2–40 ký tự.", "Mã hợp đồng trên web");
        } else if (taken.has(given)) {
          err(CONTRACT_SHEET, r.row, `Mã hợp đồng ${given} đã có.`, "Mã hợp đồng trên web");
        } else {
          taken.add(given);
          d.code = given;
        }
      } else {
        d.code = contractCodeForKho(kho, taken);
      }
      for (const key of ["customer_name", "project_name"] as const) {
        if (!d.contract[key]) {
          err(CONTRACT_SHEET, r.row, `Hợp đồng mới (kho ${kho}) phải có ${sheetColumn(CONTRACT_SHEET, key).header}.`, sheetColumn(CONTRACT_SHEET, key).header);
        }
      }
    } else if (typeof c.code === "string" && c.code && c.code.toLowerCase() !== ex.code) {
      warn(CONTRACT_SHEET, r.row, `Không đổi mã hợp đồng qua file: giữ ${ex.code}.`, "Mã hợp đồng trên web");
    }
  }

  // --- list sheets -----------------------------------------------------------
  for (const sheet of LIST_SHEETS) {
    const s = book.sheets[sheet];
    if (!s) continue;
    const required = SHEET_COLUMNS[sheet].filter((col) => col.required && col.key !== "misa_kho");
    const missingCols = required.filter((col) => !s.columns.includes(col.key));
    if (missingCols.length) {
      err(sheet, null, `Sheet ${sheet} thiếu cột ${missingCols.map((col) => `"${col.header}"`).join(", ")}.`);
      continue;
    }
    for (const r of s.rows) {
      const kho = khoOf(r);
      if (!kho) {
        err(sheet, r.row, "Thiếu Mã kho.", "Mã kho");
        continue;
      }
      if (!byKho.has(kho) && !drafts.get(kho)?.row) {
        err(sheet, r.row, `Kho ${kho} chưa có hợp đồng: thêm một dòng cho kho này ở sheet ${CONTRACT_SHEET}.`, "Mã kho");
        continue;
      }
      const d = draftFor(kho);
      const list = (d.lists[sheet] ??= { rows: [], clear: false });
      const onlyKho = Object.entries(r.cells).every(([k, v]) => k === "misa_kho" || v === null);
      if (onlyKho) {
        list.clear = true;
        continue;
      }
      if (!rowCells(sheet, r)) continue;
      let ok = true;
      for (const col of required) {
        if (r.cells[col.key] === null || r.cells[col.key] === undefined) {
          err(sheet, r.row, `Thiếu ${col.header}.`, col.header);
          ok = false;
        }
      }
      if (ok && sheet !== "VAN_CHUYEN" && r.cells.amount === 0) {
        err(sheet, r.row, "Số tiền phải khác 0.", "Số tiền");
        ok = false;
      }
      if (ok && sheet === "VAN_CHUYEN" && typeof r.cells.unit_price === "number" && r.cells.unit_price < 0) {
        err(sheet, r.row, "Đơn giá không được âm.", "Đơn giá");
        ok = false;
      }
      if (ok) list.rows.push(r);
    }
    for (const d of drafts.values()) {
      const list = d.lists[sheet];
      if (list?.clear && list.rows.length) {
        warn(sheet, null, `Kho ${d.kho}: có dòng chỉ ghi Mã kho (xóa hết) nhưng cũng có dòng dữ liệu, dùng các dòng dữ liệu.`);
      }
    }
  }

  // --- plans -----------------------------------------------------------------
  const plans: ContractPlan[] = [];
  const newContracts: NewContractInfo[] = [];
  let unchanged = 0;
  const counts: ContractImportCounts = { contracts_created: 0, contracts_updated: 0, transport_lists: 0, advance_lists: 0, debt_lists: 0 };

  for (const d of drafts.values()) {
    const ex = d.existing;
    const isNew = !ex;
    const cur = ex ?? { ...NEW_CONTRACT_DEFAULTS, code: d.code, misa_kho: d.kho };
    const curH: Omit<ExistingHstt, "updated_at"> = ex?.hstt ?? NEW_HSTT_DEFAULTS;
    const fieldChanges: FieldChange[] = [];
    const contractOut: Record<string, Json> = {};
    const hsttOut: Record<string, Json> = {};

    for (const [key, v] of Object.entries(d.contract)) {
      const old = (cur as Record<string, unknown>)[key] as Json;
      if (isNew || old !== v) {
        contractOut[key] = v;
        if (old !== v) {
          const col = sheetColumn(CONTRACT_SHEET, key);
          fieldChanges.push({ field: key, label: col.header, old: display(col.kind, old), new: display(col.kind, v), cleared: v === null || v === "" });
        }
      }
    }
    if (isNew) contractOut.code = d.code;

    for (const [key, v] of Object.entries(d.hstt)) {
      const old = (curH as unknown as Record<string, Json>)[key];
      const same = key === "vat_percent" ? Number(old) === Number(v) : old === v;
      if (same) continue;
      hsttOut[key] = v;
      if (key === "client_id") {
        const name = (id: Json) => (typeof id === "string" ? (clientById.get(id)?.name ?? id) : "");
        fieldChanges.push({ field: key, label: "Bên A", old: name(old), new: name(v), cleared: v === null });
      } else {
        const col = sheetColumn(CONTRACT_SHEET, key);
        fieldChanges.push({ field: key, label: col.header, old: display(col.kind, old), new: display(col.kind, v), cleared: v === null || v === "" });
      }
    }

    // Opening debt pair, after the change.
    const finalOpening = "opening_debt" in hsttOut ? (hsttOut.opening_debt as number | null) : curH.opening_debt;
    const finalMonth = "opening_debt_month" in hsttOut ? (hsttOut.opening_debt_month as string | null) : curH.opening_debt_month;
    if ((finalOpening === null) !== (finalMonth === null)) {
      err(CONTRACT_SHEET, d.row, `Kho ${d.kho}: Tháng làm tay cuối và Nợ đầu kỳ phải có cả hai hoặc trống cả hai.`);
    }

    if (ex?.hasConfirmed) {
      const touched = fieldChanges.filter((f) => SENSITIVE.has(f.field)).map((f) => f.label);
      if (touched.length) {
        warn(CONTRACT_SHEET, d.row, `Kho ${d.kho} đã có bản tính xác nhận. Đổi ${touched.join(", ")} có thể làm HSTT các kỳ đã xác nhận ra số khác khi tải lại.`);
      }
    }

    // Lists.
    const lists: ListChange[] = [];
    let transport: PayloadContract["transport"] = null;
    let advances: PayloadContract["advances"] = null;
    let debt: PayloadContract["debt"] = null;

    const tList = d.lists.VAN_CHUYEN;
    if (tList) {
      const seen = new Map<string, number>();
      const next = tList.rows.map((r) => ({
        name: String(r.cells.name),
        unit: typeof r.cells.unit === "string" && r.cells.unit ? r.cells.unit : "Chuyến",
        unit_price: Number(r.cells.unit_price),
        active: typeof r.cells.active === "boolean" ? r.cells.active : true,
      }));
      tList.rows.forEach((r, i) => {
        const k = next[i].name.toLocaleLowerCase("vi");
        if (seen.has(k)) err("VAN_CHUYEN", r.row, `Kho ${d.kho}: loại xe "${next[i].name}" có 2 dòng (dòng ${seen.get(k)}).`, "Loại xe");
        else seen.set(k, r.row);
      });
      const before = (ex?.transport ?? []).map((t) => [t.name, t.unit, fmtMoney(t.unit_price), t.active ? "Có" : "Không"]);
      const rows = next.map((t) => [t.name, t.unit, fmtMoney(t.unit_price), t.active ? "Có" : "Không"]);
      const changed = JSON.stringify(before) !== JSON.stringify(rows);
      if (changed) {
        transport = next;
        lists.push({ sheet: "VAN_CHUYEN", header: ["Loại xe", "ĐVT", "Đơn giá", "Đang dùng"], rows, before, changed });
      }
    }

    const aList = d.lists.TAM_UNG;
    if (aList) {
      const next = aList.rows.map((r) => ({ paid_on: (r.cells.paid_on as string | null) ?? null, amount: Number(r.cells.amount) }));
      const before = (ex?.advances ?? []).map((a) => [cellText("date", a.paid_on), fmtMoney(a.amount)]);
      const rows = next.map((a) => [cellText("date", a.paid_on), fmtMoney(a.amount)]);
      if (JSON.stringify(before) !== JSON.stringify(rows)) {
        advances = next;
        lists.push({ sheet: "TAM_UNG", header: ["Ngày", "Số tiền"], rows, before, changed: true });
      }
    }

    const dList = d.lists.LICH_SU_CONG_NO;
    let finalDebt = (ex?.debt ?? []) as { kind: string; amount: number }[];
    if (dList) {
      const next = dList.rows.map((r) => ({
        kind: String(r.cells.kind),
        happened_on: (r.cells.happened_on as string | null) ?? null,
        doc_no: typeof r.cells.doc_no === "string" ? r.cells.doc_no : "",
        description: typeof r.cells.description === "string" ? r.cells.description : "",
        amount: Number(r.cells.amount),
      }));
      const fmt = (x: (typeof next)[number]) => [cellText("debtKind", x.kind), cellText("date", x.happened_on), x.doc_no, x.description, fmtMoney(x.amount)];
      const before = (ex?.debt ?? []).map(fmt);
      // The app keeps invoices and payments each in their own order.
      const ordered = [...next.filter((x) => x.kind === "invoice"), ...next.filter((x) => x.kind === "payment")];
      const beforeOrdered = [
        ...(ex?.debt ?? []).filter((x) => x.kind === "invoice"),
        ...(ex?.debt ?? []).filter((x) => x.kind === "payment"),
      ].map(fmt);
      const rows = ordered.map(fmt);
      if (JSON.stringify(beforeOrdered) !== JSON.stringify(rows)) {
        debt = next;
        lists.push({ sheet: "LICH_SU_CONG_NO", header: ["Loại", "Ngày", "Số", "Diễn giải", "Số tiền"], rows, before, changed: true });
      }
      finalDebt = next;
    }
    if (finalDebt.length) {
      const total = sum(finalDebt.filter((x) => x.kind === "invoice").map((x) => x.amount)) - sum(finalDebt.filter((x) => x.kind === "payment").map((x) => x.amount));
      if (finalOpening === null) {
        err(dList ? "LICH_SU_CONG_NO" : CONTRACT_SHEET, null, `Kho ${d.kho}: có lịch sử công nợ nhưng chưa có Nợ đầu kỳ / Tháng làm tay cuối.`);
      } else if (total !== finalOpening) {
        err(
          dList ? "LICH_SU_CONG_NO" : CONTRACT_SHEET,
          null,
          `Kho ${d.kho}: tổng hóa đơn − tổng thanh toán = ${fmtMoney(total)}, nhưng Nợ đầu kỳ = ${fmtMoney(finalOpening)}.`,
        );
      }
    }

    const hasWrite = isNew || Object.keys(contractOut).length > 0 || Object.keys(hsttOut).length > 0 || transport || advances || debt;
    if (!hasWrite) {
      unchanged++;
      continue;
    }
    if (isNew) {
      counts.contracts_created++;
      newContracts.push({
        misa_kho: d.kho,
        code: d.code,
        misa_kho_name: String(d.contract.misa_kho_name ?? ""),
        contract_no: String(d.contract.contract_no ?? ""),
        customer_name: String(d.contract.customer_name ?? ""),
      });
    } else if (Object.keys(contractOut).length || Object.keys(hsttOut).length) {
      counts.contracts_updated++;
    }
    if (transport) counts.transport_lists++;
    if (advances) counts.advance_lists++;
    if (debt) counts.debt_lists++;

    plans.push({
      misaKho: d.kho,
      isNew,
      code: d.code,
      title: [String(d.contract.customer_name ?? cur.customer_name ?? ""), String(d.contract.contract_no ?? cur.contract_no ?? "")].filter(Boolean).join(" · "),
      fieldChanges,
      lists,
      payload: {
        misa_kho: d.kho,
        create: isNew,
        base: {
          contract_at: ex?.updated_at ?? null,
          hstt_at: ex?.hstt?.updated_at ?? null,
          transport: { n: ex?.transport.length ?? 0, at: latest(ex?.transport ?? []) },
          advances: { n: ex?.advances.length ?? 0, at: latest(ex?.advances ?? []) },
          debt: { n: ex?.debt.length ?? 0, at: latest(ex?.debt ?? []) },
        },
        contract: contractOut,
        hstt: hsttOut,
        transport,
        advances,
        debt,
      },
    });
  }

  const errorCount = issues.filter((i) => i.level === "error").length;
  return {
    sheets: Object.keys(book.sheets) as ContractBookSheet[],
    rowCount: Object.values(book.sheets).reduce((n, s) => n + (s?.rows.length ?? 0), 0),
    issues,
    errorCount,
    warningCount: issues.length - errorCount,
    plans,
    unchanged,
    newContracts,
    counts,
    canImport: errorCount === 0,
  };
}

/** What the browser must send back on confirm: a stable digest of the writes. */
export function planFingerprint(plans: readonly ContractPlan[]): string {
  return JSON.stringify(plans.map((p) => ({ ...p.payload, base: undefined })));
}
