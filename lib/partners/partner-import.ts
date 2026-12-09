/**
 * Read one data sheet of the partner catalogue file (docs/mau-danh-muc-doi-tac.xlsx,
 * layout in partner-sheet.ts) into raw rows. No database access: matching
 * against the catalogue is partner-match.ts. Server side (exceljs).
 */
import ExcelJS from "exceljs";
import { CUSTOMER_SHEET, PARTNER_SHEETS, SUPPLIER_SHEET, type PartnerColumn } from "./partner-sheet";
import { TEMPLATE_TO_FIELD, cleanText, type PartnerField } from "./partner-fields";

/** More rows than any real catalogue; keeps a wrong file from running away. */
export const MAX_PARTNER_ROWS = 3000;

/** Sheets that hold partners (B2: customers, B3: suppliers). */
export type PartnerSheetName = typeof CUSTOMER_SHEET | typeof SUPPLIER_SHEET;

export interface PartnerSheetRow {
  /** Excel row number (header = 1). */
  row: number;
  /** Cell text of every column present in the file (trimmed; "" = empty cell). */
  values: Partial<Record<PartnerField, string>>;
}

export interface PartnerSheetData {
  sheet: PartnerSheetName;
  /** Columns present in the file, in file order. Absent columns keep the stored value. */
  fields: PartnerField[];
  unknownHeaders: string[];
  rows: PartnerSheetRow[];
  /** File-level problems: nothing can be imported while there is one. */
  errors: string[];
}

type CellValue = ExcelJS.CellValue;

function cellText(v: CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    const d = v;
    return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
  }
  if (typeof v === "object") {
    if ("result" in v) return cellText((v.result ?? null) as CellValue);
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("text" in v) return String(v.text);
    if ("error" in v) return "";
    return "";
  }
  return String(v);
}

/** Header text -> column, by the template header (case and spaces ignored) or the column key. */
function headerMatcher(columns: readonly PartnerColumn[]) {
  const byText = new Map<string, PartnerColumn>();
  for (const c of columns) {
    byText.set(cleanText(c.header).toLowerCase(), c);
    byText.set(c.key.toLowerCase(), c);
  }
  return (text: string) => byText.get(cleanText(text).toLowerCase());
}

export function sheetColumns(sheet: string): readonly PartnerColumn[] {
  return PARTNER_SHEETS.find((s) => s.name === sheet)!.columns;
}

/** Raw rows of one template sheet, keyed by whatever `fieldOf` maps a column key to. */
export interface TemplateSheetData<F extends string> {
  fields: F[];
  unknownHeaders: string[];
  rows: { row: number; values: Partial<Record<F, string>> }[];
  errors: string[];
}

/**
 * Read one sheet of the partner catalogue file: headers matched by template
 * text or column key, every cell as trimmed text, empty rows skipped. Shared
 * by the partner sheets (B2/B3) and the construction-site sheet (B4).
 */
export async function readTemplateSheet<F extends string>(
  data: ArrayBuffer | Buffer | Uint8Array,
  sheet: string,
  columns: readonly PartnerColumn[],
  fieldOf: (key: string) => F | undefined,
): Promise<TemplateSheetData<F>> {
  const out: TemplateSheetData<F> = { fields: [], unknownHeaders: [], rows: [], errors: [] };
  const wb = new ExcelJS.Workbook();
  try {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    out.errors.push("Không đọc được file. Hãy lưu lại dưới dạng .xlsx (Excel Workbook) rồi thử lại.");
    return out;
  }
  const ws = wb.getWorksheet(sheet);
  if (!ws) {
    out.errors.push(`Không tìm thấy sheet "${sheet}". Hãy dùng file mẫu danh mục đối tác (dòng 1 là tiêu đề cột).`);
    return out;
  }

  const match = headerMatcher(columns);
  const colOf = new Map<F, number>();
  const header = ws.getRow(1);
  for (let c = 1; c <= Math.max(ws.columnCount, header.cellCount); c++) {
    const text = cleanText(cellText(header.getCell(c).value));
    if (!text) continue;
    const col = match(text);
    const field = col ? fieldOf(col.key) : undefined;
    if (!col || !field) {
      out.unknownHeaders.push(text);
    } else if (colOf.has(field)) {
      out.errors.push(`Cột "${col.header}" xuất hiện 2 lần ở dòng tiêu đề.`);
    } else {
      colOf.set(field, c);
    }
  }
  for (const c of columns) {
    const field = fieldOf(c.key);
    if (c.required && field && !colOf.has(field)) out.errors.push(`Thiếu cột bắt buộc "${c.header}".`);
  }
  out.fields = [...colOf.keys()].sort((a, b) => colOf.get(a)! - colOf.get(b)!);

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const values: Partial<Record<F, string>> = {};
    let empty = true;
    for (const [field, c] of colOf) {
      const text = cleanText(cellText(row.getCell(c).value));
      values[field] = text;
      if (text) empty = false;
    }
    if (empty) continue;
    if (out.rows.length >= MAX_PARTNER_ROWS) {
      out.errors.push(`Sheet ${sheet} có hơn ${MAX_PARTNER_ROWS} dòng. Hãy chia nhỏ file.`);
      break;
    }
    out.rows.push({ row: r, values });
  }
  if (out.rows.length === 0 && out.errors.length === 0) out.errors.push(`Sheet ${sheet} chưa có dòng dữ liệu nào.`);
  return out;
}

export async function readPartnerSheet(
  data: ArrayBuffer | Buffer | Uint8Array,
  sheet: PartnerSheetName,
): Promise<PartnerSheetData> {
  const read = await readTemplateSheet<PartnerField>(data, sheet, sheetColumns(sheet), (k) => TEMPLATE_TO_FIELD[k]);
  return { sheet, ...read };
}
