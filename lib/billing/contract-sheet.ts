import { cleanText } from "./text";

/**
 * Layout of the contract Excel file (export / template / import): one sheet
 * per kind of data, every row keyed by "Mã kho". Shared by the reader, the
 * export and the import page so they cannot drift apart. Client-safe.
 *
 *   HOP_DONG         one row per contract: header + HSTT fields
 *   VAN_CHUYEN       transport prices (the whole list of each Mã kho present)
 *   TAM_UNG          advances (idem)
 *   LICH_SU_CONG_NO  debt kept by hand before the app, 0047 (idem)
 *   DON_GIA          price rows, the price import's own layout (price-sheet.ts)
 */

export const CONTRACT_SHEET = "HOP_DONG";
export const TRANSPORT_SHEET = "VAN_CHUYEN";
export const ADVANCE_SHEET = "TAM_UNG";
export const DEBT_SHEET = "LICH_SU_CONG_NO";
export const CONTRACT_GUIDE_SHEET = "HUONG_DAN";

export type ListSheet = typeof TRANSPORT_SHEET | typeof ADVANCE_SHEET | typeof DEBT_SHEET;
export type ContractBookSheet = typeof CONTRACT_SHEET | ListSheet;

export type CellKind = "text" | "bool" | "int" | "money" | "date" | "month" | "percent" | "debtKind";

export interface SheetColumn {
  key: string;
  header: string;
  kind: CellKind;
  /** Required on every row (Mã kho, amounts of the lists). */
  required?: boolean;
  /**
   * "keep": an empty cell keeps the stored value (fields that cannot be empty:
   * Có/Không, ngày đầu kỳ, VAT, khách hàng…). Default: an empty cell clears it.
   */
  empty?: "keep";
  maxLength?: number;
  width: number;
  /** Extra spellings accepted on import. */
  aliases?: string[];
}

const KHO: SheetColumn = { key: "misa_kho", header: "Mã kho", kind: "text", required: true, width: 16, maxLength: 50 };

export const CONTRACT_COLUMNS: readonly SheetColumn[] = [
  KHO,
  { key: "misa_kho_name", header: "Tên kho", kind: "text", width: 30, maxLength: 200 },
  { key: "code", header: "Mã hợp đồng trên web", kind: "text", width: 18, maxLength: 40, aliases: ["mã hợp đồng"] },
  { key: "contract_no", header: "Số hợp đồng", kind: "text", width: 28, maxLength: 100, aliases: ["số hđ"] },
  { key: "customer_name", header: "Khách hàng", kind: "text", empty: "keep", width: 36, maxLength: 200 },
  { key: "project_name", header: "Công trình", kind: "text", empty: "keep", width: 36, maxLength: 200 },
  { key: "period_start_day", header: "Ngày đầu kỳ", kind: "int", empty: "keep", width: 10 },
  { key: "contract_start", header: "Ngày giao đầu tiên", kind: "date", width: 14 },
  { key: "count_delivery_day", header: "Tính ngày giao", kind: "bool", empty: "keep", width: 10 },
  { key: "count_return_day", header: "Tính ngày trả", kind: "bool", empty: "keep", width: 10 },
  { key: "active", header: "Đang dùng", kind: "bool", empty: "keep", width: 10 },
  { key: "client", header: "Bên A (mã hoặc MST đối tác)", kind: "text", width: 22, maxLength: 100, aliases: ["bên a"] },
  { key: "contract_type", header: "Loại hợp đồng", kind: "text", empty: "keep", width: 18, maxLength: 100 },
  { key: "contract_date", header: "Ngày ký", kind: "date", width: 12 },
  { key: "du_an_ten", header: "Dự án (in trên HSTT)", kind: "text", width: 36, maxLength: 200 },
  { key: "du_an_dia_chi", header: "Địa chỉ dự án", kind: "text", width: 36, maxLength: 300 },
  { key: "can_cu_override", header: "Câu căn cứ (ghi đè)", kind: "text", width: 40, maxLength: 1000 },
  { key: "vat_percent", header: "VAT (%)", kind: "percent", empty: "keep", width: 8, aliases: ["vat"] },
  { key: "opening_debt_month", header: "Tháng làm tay cuối", kind: "month", width: 12 },
  { key: "opening_debt", header: "Nợ đầu kỳ", kind: "money", width: 16 },
  { key: "advances_note", header: "Ghi chú tạm ứng", kind: "text", width: 24, maxLength: 300 },
];

export const TRANSPORT_COLUMNS: readonly SheetColumn[] = [
  KHO,
  { key: "name", header: "Loại xe", kind: "text", required: true, width: 32, maxLength: 200 },
  { key: "unit", header: "ĐVT", kind: "text", width: 10, maxLength: 30 },
  { key: "unit_price", header: "Đơn giá", kind: "money", required: true, width: 14 },
  { key: "active", header: "Đang dùng", kind: "bool", width: 10 },
];

export const ADVANCE_COLUMNS: readonly SheetColumn[] = [
  KHO,
  { key: "paid_on", header: "Ngày", kind: "date", width: 12 },
  { key: "amount", header: "Số tiền", kind: "money", required: true, width: 16 },
];

export const DEBT_COLUMNS: readonly SheetColumn[] = [
  KHO,
  { key: "kind", header: "Loại", kind: "debtKind", required: true, width: 12 },
  { key: "happened_on", header: "Ngày", kind: "date", width: 12 },
  { key: "doc_no", header: "Số hóa đơn / chứng từ", kind: "text", width: 18, maxLength: 50, aliases: ["số hóa đơn"] },
  { key: "description", header: "Diễn giải", kind: "text", width: 40, maxLength: 300 },
  { key: "amount", header: "Số tiền", kind: "money", required: true, width: 16 },
];

export const SHEET_COLUMNS: Record<ContractBookSheet, readonly SheetColumn[]> = {
  [CONTRACT_SHEET]: CONTRACT_COLUMNS,
  [TRANSPORT_SHEET]: TRANSPORT_COLUMNS,
  [ADVANCE_SHEET]: ADVANCE_COLUMNS,
  [DEBT_SHEET]: DEBT_COLUMNS,
};

export const LIST_SHEETS: readonly ListSheet[] = [TRANSPORT_SHEET, ADVANCE_SHEET, DEBT_SHEET];

function headerKey(s: string): string {
  return cleanText(s).toLocaleLowerCase("vi");
}

/** Column of a sheet for a header cell (case/spacing-insensitive), or null. */
export function matchSheetHeader(sheet: ContractBookSheet, text: string): SheetColumn | null {
  const k = headerKey(text);
  return SHEET_COLUMNS[sheet].find((c) => headerKey(c.header) === k || c.aliases?.includes(k)) ?? null;
}

export function sheetColumn(sheet: ContractBookSheet, key: string): SheetColumn {
  return SHEET_COLUMNS[sheet].find((c) => c.key === key)!;
}

// ---------------------------------------------------------------------------
// Cell values
// ---------------------------------------------------------------------------

/** Parsed cell: null = empty; { error } = not readable. */
export type ParsedCell = string | number | boolean | null | { error: string };

const TRUE_WORDS = new Set(["có", "co", "x", "1", "true", "yes", "c"]);
const FALSE_WORDS = new Set(["không", "khong", "0", "false", "no", "k"]);

function iso(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Excel serial date (1900 system) → ISO date. */
function fromSerial(n: number): string | null {
  if (!Number.isFinite(n) || n < 1 || n > 2_958_465) return null;
  const dt = new Date(Math.round((n - 25569) * 86_400_000));
  return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function parseDate(raw: unknown): ParsedCell {
  if (raw instanceof Date) {
    // exceljs returns dates at UTC midnight.
    return iso(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate()) ?? { error: "Ngày không hợp lệ" };
  }
  if (typeof raw === "number") return fromSerial(raw) ?? { error: "Ngày không hợp lệ" };
  const s = cleanText(String(raw));
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return iso(+m[3], +m[2], +m[1]) ?? { error: `Ngày "${s}" không có thật` };
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]) ?? { error: `Ngày "${s}" không có thật` };
  return { error: `"${s}" không phải ngày (gõ dạng 27/08/2026)` };
}

function parseMonth(raw: unknown): ParsedCell {
  if (raw instanceof Date) return `${raw.getUTCFullYear()}-${String(raw.getUTCMonth() + 1).padStart(2, "0")}`;
  const s = cleanText(String(raw));
  let m = /^(\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m && +m[1] >= 1 && +m[1] <= 12) return `${m[2]}-${m[1].padStart(2, "0")}`;
  m = /^(\d{4})-(\d{2})$/.exec(s);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${m[2]}`;
  return { error: `"${s}" không phải tháng (gõ dạng 11/2026)` };
}

function parseNumberText(raw: unknown): number | null {
  if (typeof raw === "number") return raw;
  const s = cleanText(String(raw)).replace(/đ$/i, "").trim();
  // Vietnamese grouping: "102.933.850" or "102,933,850".
  const digits = s.replace(/[\s.,]/g, "");
  return /^-?\d+$/.test(digits) ? Number(digits) : null;
}

/**
 * Read one cell. `raw` is the cell's value as exceljs gives it, after
 * formulas are replaced by their result (null for an empty cell).
 */
export function parseCell(kind: CellKind, raw: unknown): ParsedCell {
  if (raw === null || raw === undefined || (typeof raw === "string" && cleanText(raw) === "")) return null;
  switch (kind) {
    case "text":
      return cleanText(raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw));
    case "bool": {
      if (typeof raw === "boolean") return raw;
      const s = cleanText(String(raw)).toLocaleLowerCase("vi");
      if (TRUE_WORDS.has(s)) return true;
      if (FALSE_WORDS.has(s)) return false;
      return { error: `"${cleanText(String(raw))}": gõ Có hoặc Không` };
    }
    case "int": {
      const n = parseNumberText(raw);
      return n !== null && Number.isInteger(n) ? n : { error: `"${cleanText(String(raw))}" không phải số nguyên` };
    }
    case "money": {
      const n = parseNumberText(raw);
      if (n === null || !Number.isFinite(n)) return { error: `"${cleanText(String(raw))}" không phải số tiền` };
      if (!Number.isInteger(n)) return { error: `Số tiền ${n} có phần lẻ: chỉ ghi đồng nguyên` };
      if (Math.abs(n) > 1e15) return { error: "Số tiền quá lớn" };
      return n;
    }
    case "percent": {
      let n: number | null;
      if (typeof raw === "number") n = raw > 0 && raw < 1 ? Math.round(raw * 10_000) / 100 : raw;
      else n = Number(cleanText(String(raw)).replace("%", "").replace(",", ".").trim());
      return n !== null && Number.isFinite(n) && n >= 0 && n <= 100 ? n : { error: `"${cleanText(String(raw))}" không phải % (0–100)` };
    }
    case "date":
      return parseDate(raw);
    case "month":
      return parseMonth(raw);
    case "debtKind": {
      const s = cleanText(String(raw)).toLocaleLowerCase("vi");
      if (s === "hóa đơn" || s === "hoá đơn" || s === "hoa don" || s === "hđ") return "invoice";
      if (s === "thanh toán" || s === "thanh toan" || s === "tt") return "payment";
      return { error: `"${cleanText(String(raw))}": gõ Hóa đơn hoặc Thanh toán` };
    }
  }
}

/** How a value is written back to the file (export) and shown in the preview. */
export function cellText(kind: CellKind, v: string | number | boolean | null): string {
  if (v === null || v === "") return "";
  if (kind === "bool") return v ? "Có" : "Không";
  if (kind === "date" && typeof v === "string") return v.split("-").reverse().join("/");
  if (kind === "month" && typeof v === "string") return v.split("-").reverse().join("/");
  if (kind === "debtKind") return v === "invoice" ? "Hóa đơn" : "Thanh toán";
  return String(v);
}

// ---------------------------------------------------------------------------
// HUONG_DAN
// ---------------------------------------------------------------------------

export const CONTRACT_GUIDE_TITLE = "HƯỚNG DẪN NHẬP HỢP ĐỒNG BẰNG EXCEL";
export const CONTRACT_GUIDE_LINES: readonly string[] = [
  "Mỗi sheet một loại dữ liệu, dòng 1 là tiêu đề cột, dòng nào cũng có Mã kho (đúng như trên MISA) để biết thuộc hợp đồng nào. Một file nhập được nhiều hợp đồng.",
  "Không cần đủ các sheet hay đủ các cột: sheet / cột không có trong file thì giữ nguyên dữ liệu trên web.",
  "",
  "HOP_DONG: mỗi hợp đồng một dòng.",
  "  - Mã kho chưa có hợp đồng: tạo hợp đồng mới (bắt buộc Khách hàng, Công trình). Mã hợp đồng trên web để trống thì tự đặt theo Mã kho.",
  "  - Ô trống: xóa giá trị đó (Số HĐ, ngày ký, dự án, nợ đầu kỳ…). Riêng các ô không thể trống (Khách hàng, Công trình, Ngày đầu kỳ, Tính ngày giao / trả, Đang dùng, Loại hợp đồng, VAT) thì ô trống = giữ nguyên.",
  "  - Có/Không: gõ Có hoặc Không. Ngày: 27/08/2026. Tháng: 11/2026. Số tiền: số nguyên, có hoặc không dấu chấm.",
  "  - Bên A: gõ mã đối tác hoặc mã số thuế, đối tác phải có sẵn trong danh mục đối tác.",
  "  - Tháng làm tay cuối + Nợ đầu kỳ đi cùng nhau: có cả hai hoặc trống cả hai.",
  "",
  "VAN_CHUYEN, TAM_UNG, LICH_SU_CONG_NO: mỗi Mã kho có mặt trong sheet thì danh sách của hợp đồng đó được THAY TOÀN BỘ bằng các dòng trong file.",
  "  - Muốn xóa hết danh sách của một hợp đồng: để một dòng chỉ có Mã kho, các ô khác trống.",
  "  - VAN_CHUYEN: loại xe đã dùng trong kỳ nào đó mà không có trong file thì chuyển sang 'không dùng' (không xóa được).",
  "  - LICH_SU_CONG_NO: Loại = Hóa đơn hoặc Thanh toán. Tổng hóa đơn − tổng thanh toán phải bằng Nợ đầu kỳ.",
  "",
  "DON_GIA: đúng bố cục file nhập đơn giá, nhập kiểu Thêm/sửa (không xóa dòng giá nào). Số HĐ / khách hàng ghi ở HOP_DONG, không ghi ở DON_GIA.",
  "",
  "Trang nhập luôn cho xem trước mọi thay đổi (cũ → mới). Có lỗi thì không ghi gì; bấm Xác nhận thì ghi tất cả trong một lần.",
];
