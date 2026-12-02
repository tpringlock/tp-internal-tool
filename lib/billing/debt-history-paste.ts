/**
 * Rows pasted from the hand-made "Biên bản xác nhận công nợ" (columns
 * Ngày tháng | Nội dung | Số tiền, copied from Excel) into the debt history
 * editor (0047). Client-safe, no exceljs.
 *
 *   11/12/2025 ⇥ Giá trị cho thuê theo hóa đơn số 00000360 ⇥ 30,768,025
 *   12-11-25   ⇥ Việt Panel thanh toán tiền thuê TBXD      ⇥ 500.000.000
 */
import type { IsoDate } from "./types";

export interface PastedDebtLine {
  happened_on: IsoDate;
  /** Invoice number read from "… hóa đơn số 00000360" ("" when none). */
  doc_no: string;
  /** The text as pasted ("" when it is only the default invoice text). */
  description: string;
  amount: number;
}

export interface PasteResult {
  lines: PastedDebtLine[];
  /** 1-based numbers of the non-empty pasted lines that could not be read. */
  skipped: number[];
}

const pad = (n: number) => String(n).padStart(2, "0");

function validDate(y: number, m: number, d: number): IsoDate | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * A date as Excel shows it when copied: "11/12/2025" (Vietnamese dd/mm/yyyy),
 * "2025-12-11" (ISO), "12-11-25" (Excel's built-in mm-dd-yy) or a serial
 * number (46001). "" = no date.
 */
export function parsePastedDate(raw: string): IsoDate | null | undefined {
  const s = raw.trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return validDate(+m[1], +m[2], +m[3]) ?? undefined;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  if (m) return validDate(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2], +m[1]) ?? undefined;
  m = /^(\d{1,2})-(\d{1,2})-(\d{2})$/.exec(s);
  if (m) return validDate(2000 + +m[3], +m[1], +m[2]) ?? undefined;
  if (/^\d{5}$/.test(s)) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000);
    return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
  }
  return undefined;
}

/** A whole VND amount with any thousands separators ("30,768,025", "500.000.000", "(1.000)"). */
export function parsePastedAmount(raw: string): number | null {
  const s = raw.trim();
  const negative = /^-|^\(.*\)$/.test(s);
  const digits = s.replace(/[^\d]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return negative ? -n : n;
}

const INVOICE_NO = /hóa\s*đơn\s*số\s*([^\s,;]+)/i;

/**
 * Tab-separated lines → debt lines. A line needs a date, a text column and an
 * amount (the last 3 cells; an STT column in front is ignored). Lines without a
 * date (section rows such as "Số phát sinh tăng trong kỳ", totals) and empty
 * lines are skipped: every hand-kept invoice and payment has a date.
 */
export function parseDebtHistoryPaste(text: string): PasteResult {
  const lines: PastedDebtLine[] = [];
  const skipped: number[] = [];
  text.split(/\r?\n/).forEach((row, i) => {
    if (!row.trim()) return;
    const cells = row.split("\t");
    if (cells.length < 3) {
      skipped.push(i + 1);
      return;
    }
    const [dateCell, textCell, amountCell] = cells.slice(-3);
    const happened_on = parsePastedDate(dateCell);
    const amount = parsePastedAmount(amountCell);
    const description = textCell.trim();
    if (!happened_on || amount === null || amount === 0) {
      skipped.push(i + 1);
      return;
    }
    const doc_no = INVOICE_NO.exec(description)?.[1] ?? "";
    lines.push({ happened_on, doc_no, description: doc_no ? "" : description, amount });
  });
  return { lines, skipped };
}
