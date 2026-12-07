import ExcelJS from "exceljs";
import {
  CUSTOMER_SHEET,
  GUIDE_LINES,
  GUIDE_SHEET,
  GUIDE_TITLE,
  NO,
  PARTNER_SHEETS,
  SITE_STATUSES,
  VALIDATION_ROWS,
  YES,
  type PartnerColumn,
} from "./partner-sheet";

/**
 * Builds the empty partner catalogue template (docs/mau-danh-muc-doi-tac.xlsx,
 * scripts/make-partner-template.mts): guide sheet + one sheet per data kind,
 * with header colours, text formats and validation rules. Server side (exceljs).
 */

/** Header colours: required (dark), optional (light); same as the price template. */
export const HEADER_FILL = { required: "FF1F4E79", optional: "FF5B7FA6" } as const;

const BORDER_COLOR = { argb: "FF999999" };
const THIN: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: BORDER_COLOR },
  left: { style: "thin", color: BORDER_COLOR },
  bottom: { style: "thin", color: BORDER_COLOR },
  right: { style: "thin", color: BORDER_COLOR },
};

/** Last data row covered by formats and validation rules (row 1 is the header). */
const LAST_ROW = VALIDATION_ROWS + 1;

/** 1 -> "A", 27 -> "AA". */
export function columnLetter(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

function quotedList(items: readonly string[]): string {
  return `"${items.join(",")}"`;
}

/** Validation rule for a column, written for its first data cell (row 2); null = none. */
function validationFor(col: PartnerColumn, letter: string): ExcelJS.DataValidation | null {
  switch (col.kind) {
    case "code":
      return {
        type: "custom",
        formulae: [`COUNTIF($${letter}$2:$${letter}$${LAST_ROW},${letter}2)=1`],
        allowBlank: true,
        showErrorMessage: true,
        errorTitle: "Mã bị trùng",
        error: `${col.header} này đã có ở dòng khác. Mỗi mã chỉ được xuất hiện 1 lần.`,
      };
    case "customer-ref":
      return {
        type: "list",
        formulae: [`${CUSTOMER_SHEET}!$A$2:$A$${LAST_ROW}`],
        allowBlank: true,
        showErrorMessage: true,
        errorTitle: "Mã KH chưa có",
        error: `Mã KH phải là mã đã có ở sheet ${CUSTOMER_SHEET}.`,
      };
    case "date":
      return {
        type: "date",
        operator: "greaterThan",
        formulae: [new Date(Date.UTC(2000, 0, 1))],
        allowBlank: true,
        showErrorMessage: true,
        errorTitle: "Ngày không hợp lệ",
        error: "Gõ ngày theo dạng ngày/tháng/năm, ví dụ 26/07/2026.",
      };
    case "period-day":
      return {
        type: "whole",
        operator: "between",
        formulae: [2, 28],
        allowBlank: true,
        showErrorMessage: true,
        errorTitle: "Ngày đầu kỳ không hợp lệ",
        error: "Nhập số từ 2 đến 28 (26 = kỳ từ ngày 26 đến ngày 25).",
      };
    case "yes-no":
      return { type: "list", formulae: [quotedList([YES, NO])], allowBlank: true, showErrorMessage: true, error: `Chọn ${YES} hoặc ${NO}.` };
    case "site-status":
      return {
        type: "list",
        formulae: [quotedList(SITE_STATUSES)],
        allowBlank: true,
        showErrorMessage: true,
        error: `Chọn ${SITE_STATUSES.join(" hoặc ")}.`,
      };
    case "text":
      return null;
  }
}

/** Cell format for a column: text keeps leading zeros, dates show as dd/mm/yyyy. */
function numFmtFor(col: PartnerColumn): string | null {
  switch (col.kind) {
    case "date":
      return "dd/mm/yyyy";
    case "period-day":
      return null;
    default:
      return "@";
  }
}

function addSheet(wb: ExcelJS.Workbook, name: string, columns: readonly PartnerColumn[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1, topLeftCell: "A2", activeCell: "A2" }] });
  ws.columns = columns.map((c) => ({ width: c.width }));

  const header = ws.getRow(1);
  header.height = 32;
  columns.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.required ? HEADER_FILL.required : HEADER_FILL.optional } };
    cell.border = THIN;
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

  // Range rules (one rule per column for rows 2..LAST_ROW). exceljs supports
  // them at runtime but its type definitions don't declare dataValidations.
  const validations = (ws as unknown as { dataValidations: { add(range: string, v: ExcelJS.DataValidation): void } })
    .dataValidations;
  columns.forEach((c, i) => {
    const letter = columnLetter(i + 1);
    const fmt = numFmtFor(c);
    if (fmt) ws.getColumn(i + 1).numFmt = fmt;
    const rule = validationFor(c, letter);
    if (rule) validations.add(`${letter}2:${letter}${LAST_ROW}`, rule);
  });
  // The header cells keep the General format.
  header.eachCell((cell) => {
    cell.numFmt = "General";
  });
}

export function buildPartnerTemplate(): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();

  const guide = wb.addWorksheet(GUIDE_SHEET);
  guide.columns = [{ width: 140 }];
  guide.getCell("A1").value = GUIDE_TITLE;
  guide.getCell("A1").font = { bold: true, size: 13 };
  GUIDE_LINES.forEach((text, i) => {
    if (!text) return;
    const cell = guide.getCell(i + 3, 1);
    cell.value = text;
    // Section titles (lines that are not bullets) in bold.
    cell.font = { size: 11, bold: !text.startsWith("•") && text === text.toLocaleUpperCase("vi") };
  });

  for (const sheet of PARTNER_SHEETS) addSheet(wb, sheet.name, sheet.columns);
  return wb;
}

export async function partnerTemplateBuffer(): Promise<Buffer> {
  return Buffer.from(await buildPartnerTemplate().xlsx.writeBuffer());
}
