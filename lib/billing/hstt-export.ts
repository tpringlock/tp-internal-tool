/**
 * HSTT export: fill an HSTT template (the standard one is
 * docs/hstt/hstt-template.xlsx: ĐNTT, ĐCCN, XNCN, Giá trị, Khối lượng) with
 * one period of one contract. ĐCCN and XNCN are the two debt statements: the
 * one not chosen (options.debtForm) is dropped from the file.
 * Plan: docs/hstt/hstt-export-plan.md, sections 3–4. Template convention:
 * hstt-placeholders.ts (cell Z1 = sheet role; a template may hold only some
 * of the 4 sheets, sheets without a role are copied untouched).
 *
 * The template keeps every font, border, merge, width and print setting of
 * the hand-made file. Text cells carry {{placeholders}}; the hidden column Z
 * marks the template rows of the equipment / transport tables, which are
 * cloned per data row (style + height), with the merges rebuilt and the rows
 * below shifted down. Numbers are written as formulas WITH their computed
 * results (and fullCalcOnLoad), so the file shows the amounts at once and the
 * accountant can still edit it like the old Excel file.
 */
import ExcelJS from "exceljs";
import type { BillingCustomer, CompanyProfile } from "@/lib/db/types";
import {
  closingDebt,
  computeHsttTotals,
  transportAmount,
  type HsttDeduction,
  type HsttTotals,
  type HsttTransport,
} from "./hstt-totals";
import { amountInWords } from "./number-to-words";
import { MARKER_COLUMN, PLACEHOLDER_RE, type DebtForm, type SheetRole } from "./hstt-placeholders";
import {
  ledgerTotal,
  xncnLedger,
  type DebtHistory,
  type LedgerLine,
  type LedgerPayment,
  type XncnLedger,
} from "./hstt-ledger";
import { HsttTemplateError, cellText, eachMasterCell, inspectWorkbook, quoteSheet, readMarkers } from "./hstt-template";
import { RANGE_NOTE, canCuText, dmy, hsttFileName, monthLabel } from "./hstt-text";
import type { IsoDate, RentItemResult, RentLine } from "./types";

export { canCuText, hsttFileName } from "./hstt-text";

export type HsttCompany = Pick<
  CompanyProfile,
  | "ten_in_hoa"
  | "ten_2_dong"
  | "ten_thuong"
  | "ten_thu_huong"
  | "dia_chi"
  | "dia_chi_ngan"
  | "dien_thoai"
  | "so_tk"
  | "ngan_hang"
  | "mst"
  | "dai_dien"
  | "chuc_vu"
  | "noi_lap"
>;

export type HsttCustomer = Pick<
  BillingCustomer,
  | "ten_in_hoa"
  | "ten_thuong"
  | "ten_rut_gon"
  | "dia_chi"
  | "dien_thoai"
  | "so_tk"
  | "ngan_hang"
  | "mst"
  | "dai_dien"
  | "chuc_vu"
>;

export interface HsttInput {
  /**
   * "YYYY-MM"; null for a calculation over a custom date range (A4): no
   * debt statement, "tháng {{thang}}" becomes "từ ngày … đến ngày …" and
   * every sheet gets RANGE_NOTE.
   */
  month: string | null;
  period: { from: IsoDate; to: IsoDate };
  company: HsttCompany;
  customer: HsttCustomer;
  contract: {
    type: string;
    no: string;
    date: IsoDate | null;
    duAnTen: string;
    duAnDiaChi: string;
    canCuOverride: string | null;
    vatPercent: number;
  };
  /** Equipment lines as computed by the engine. */
  items: RentItemResult[];
  /** Reason of the exempt days, for the K note ("lễ tết nguyên đán 2026"). */
  excludedReason: string;
  transport: HsttTransport[];
  deductions: HsttDeduction[];
  debt: {
    /** Advances (ĐCCN line 1), written as =a+b+... */
    advances: number[];
    /** Payment date of each advance (XNCN section 1), same order as `advances`. */
    advanceDates?: (IsoDate | null)[];
    advancesNote: string;
    /** ĐCCN line 2. */
    opening: number;
    /** ĐCCN line 4. */
    paid: number;
    /**
     * XNCN: confirmed periods before this one and where the chain starts.
     * Missing: the XNCN starts from this period's opening debt.
     */
    history?: DebtHistory;
    /** XNCN: this period's invoice and payment rows (Σ payments = paid). */
    invoiceNo?: string;
    invoiceDate?: IsoDate | null;
    payments?: LedgerPayment[];
  };
}

export interface HsttOptions {
  /** Debt statement to keep; undefined keeps every sheet of the template (template preview). */
  debtForm?: DebtForm;
}

/** The chosen debt statement is not in the template (the other one is). */
export class HsttDebtFormMissingError extends Error {
  constructor(readonly debtForm: DebtForm) {
    super(`File mẫu HSTT không có biểu ${debtForm}.`);
    this.name = "HsttDebtFormMissingError";
  }
}

export interface HsttResult {
  buffer: Buffer;
  totals: HsttTotals;
  /** Null for a custom date range (outside the debt chain, A4). */
  closingDebt: number | null;
  fileName: string;
}

// ───────────── Text helpers ─────────────

const excelDate = (iso: IsoDate) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));

function exemptNote(days: number, reason: string): string {
  return `Đã giảm ${days} ngày nghỉ${reason.trim() ? ` ${reason.trim()}` : ""}`;
}

/**
 * Note of an equipment line (column K): the exempt days, then the manual
 * date note (A2) or, for a voucher the contract's day rule moved (A3), its
 * date on the voucher (column D holds the billed date: H = E - D + 1).
 */
export function lineNote(l: RentLine, reason: string): string | null {
  const notes = [
    l.excludedDays ? exemptNote(l.excludedDays, reason) : "",
    l.manualDate?.note.trim() ?? "",
    !l.manualDate && l.dayRule && l.voucherDate
      ? `Phiếu ngày ${dmy(l.voucherDate)}, ${l.dayRule === "next-day-delivery" ? "không tính ngày giao" : "tính cả ngày trả"}`
      : "",
  ].filter(Boolean);
  return notes.length > 0 ? notes.join("; ") : null;
}

// ───────────── Row rebuilding ─────────────

type Values = Partial<Record<string, ExcelJS.CellValue>>;
/** One generated row: the template row it copies (style, height, text) and the values to write. */
interface OutRow {
  tpl: number;
  values?: Values;
  /** Extra merges on this row, as column ranges ("A:I"). */
  merges?: string[];
}

const LAST_COL = MARKER_COLUMN; // Z

interface CellSnap {
  value: ExcelJS.CellValue;
  style: Partial<ExcelJS.Style>;
}
interface RowSnap {
  height: number | undefined;
  cells: CellSnap[];
}

function snapshotRow(ws: ExcelJS.Worksheet, r: number): RowSnap {
  const row = ws.getRow(r);
  const cells: CellSnap[] = [];
  for (let c = 1; c <= LAST_COL; c++) {
    const cell = row.getCell(c);
    const slave = cell.isMerged && cell.master.address !== cell.address;
    cells.push({ value: slave ? null : cell.value, style: structuredClone(cell.style ?? {}) });
  }
  return { height: row.height, cells };
}

function writeRow(ws: ExcelJS.Worksheet, r: number, snap: RowSnap | null, values: Values = {}) {
  const row = ws.getRow(r);
  row.height = snap?.height as number;
  for (let c = 1; c <= LAST_COL; c++) {
    const cell = row.getCell(c);
    const s = snap?.cells[c - 1];
    cell.value = null;
    cell.style = structuredClone(s?.style ?? {});
    const col = cell.address.replace(/\d+/g, "");
    const v = col in values ? values[col] : (s?.value ?? null);
    cell.value = v ?? null;
  }
}

function rowsOf(range: string): [number, number] {
  const [a, b] = range.match(/\d+/g)!.map(Number);
  return [a, b ?? a];
}

/**
 * Replace template rows [start, end] by `plan`, shifting everything below.
 * Single-row merges of a template row are repeated on every row cloned from
 * it; merges below the region move with it. Returns the row shift.
 */
function rebuildRegion(ws: ExcelJS.Worksheet, start: number, end: number, plan: OutRow[]): number {
  const printArea = ws.pageSetup.printArea ?? "";
  const printEnd = Number(/(\d+)$/.exec(printArea)?.[1] ?? 0);
  const maxRow = Math.max(ws.rowCount, printEnd);
  const snaps = new Map<number, RowSnap>();
  for (let r = start; r <= maxRow; r++) snaps.set(r, snapshotRow(ws, r));

  const merges = [...ws.model.merges];
  for (const m of merges) ws.unMergeCells(m);

  const delta = plan.length - (end - start + 1);
  plan.forEach((p, i) => writeRow(ws, start + i, snaps.get(p.tpl)!, p.values));
  for (let r = end + 1; r <= maxRow; r++) writeRow(ws, r + delta, snaps.get(r)!);
  for (let r = maxRow + delta + 1; r <= maxRow; r++) writeRow(ws, r, null);

  const rowMerges = new Map<number, string[]>(); // template row -> column ranges
  for (const m of merges) {
    const [top, bottom] = rowsOf(m);
    if (bottom < start) ws.mergeCellsWithoutStyle(m);
    else if (top > end) ws.mergeCellsWithoutStyle(m.replace(/\d+/g, (n) => String(Number(n) + delta)));
    else if (top === bottom) {
      const cols = m.replace(/\d+/g, "");
      rowMerges.set(top, [...(rowMerges.get(top) ?? []), cols]);
    }
  }
  plan.forEach((p, i) => {
    const r = start + i;
    for (const cols of [...(rowMerges.get(p.tpl) ?? []), ...(p.merges ?? [])]) {
      const [a, b] = cols.split(":");
      ws.mergeCellsWithoutStyle(`${a}${r}:${b}${r}`);
    }
  });

  if (printEnd) ws.pageSetup.printArea = printArea.replace(/\d+$/, String(printEnd + delta));
  // Pictures (logo, stamp) below the rebuilt rows move with them.
  for (const img of ws.getImages()) {
    const { tl, br } = img.range as unknown as { tl: { nativeRow: number }; br?: { nativeRow: number } };
    if (tl.nativeRow + 1 > end) {
      tl.nativeRow += delta;
      if (br) br.nativeRow += delta;
    }
  }
  return delta;
}

function markers(ws: ExcelJS.Worksheet): Map<string, number> {
  return new Map([...readMarkers(ws)].map(([k, rows]) => [k, rows[0]]));
}

function marker(m: Map<string, number>, key: string, sheet: string): number {
  const r = m.get(key);
  if (!r) throw new Error(`File mẫu HSTT thiếu dòng "${key}" ở sheet ${sheet}.`);
  return r;
}

// ───────────── Equipment table (Giá trị / Khối lượng) ─────────────

interface TableRows {
  /** First row of each item ... its "Cộng" row. */
  items: { first: number; cong: number }[];
  transport: number[];
  /** Last row before the totals (end of the SUBTOTAL ranges). */
  last: number;
}

function lineValues(l: RentLine, r: number, reason: string, withMoney: boolean): Values {
  const opening = l.kind === "ton-dau-ky";
  const h = `E${r}-D${r}+1${l.excludedDays ? `-${l.excludedDays}` : ""}`;
  const note = lineNote(l, reason);
  const v: Values = {
    D: excelDate(l.date),
    E: excelDate(l.endDate),
    F: opening ? (l.openingQty ?? l.qty) : null,
    G: opening ? { formula: `F${r}`, result: l.qty } : l.qty,
    H: { formula: h, result: l.days },
  };
  if (withMoney) {
    v.I = l.unitPrice;
    v.J = { formula: `I${r}*H${r}*G${r}`, result: l.amount };
    v.K = note;
  } else {
    v.I = note;
  }
  return v;
}

/** Plan of the equipment + transport rows, from the section-I row on. */
function tablePlan(
  ws: ExcelJS.Worksheet,
  input: HsttInput,
  withMoney: boolean,
): { plan: OutRow[]; rows: TableRows; m: Map<string, number> } {
  const m = markers(ws);
  const secI = marker(m, "section:thiet-bi", ws.name);
  const tplFirst = marker(m, "row:dong-dau", ws.name);
  const tplNext = marker(m, "row:dong-tiep", ws.name);
  const tplCong = marker(m, "row:cong", ws.name);
  const secII = marker(m, "section:van-chuyen", ws.name);
  const tplTransport = marker(m, "row:van-chuyen", ws.name);

  const plan: OutRow[] = [{ tpl: secI }];
  let r = secI + 1;
  const rows: TableRows = { items: [], transport: [], last: 0 };

  input.items.forEach((item, idx) => {
    const first = r;
    item.lines.forEach((l, n) => {
      plan.push({
        tpl: n === 0 ? tplFirst : tplNext,
        values: { A: n === 0 ? idx + 1 : null, B: item.name, C: item.unit, ...lineValues(l, r, input.excludedReason, withMoney) },
      });
      r++;
    });
    const last = r - 1;
    const cong: Values = {
      B: "Cộng",
      G: { formula: `SUM(G${first}:G${last})`, result: item.closingQty },
    };
    if (withMoney) cong.J = { formula: `SUBTOTAL(109,J${first}:J${last})`, result: item.amount };
    plan.push({ tpl: tplCong, values: cong });
    rows.items.push({ first, cong: r });
    r++;
  });

  plan.push({ tpl: secII });
  r++;
  input.transport.forEach((t, idx) => {
    const amount = transportAmount(t);
    const note = t.note.trim() || (t.chargeMode === "end_of_term" ? "Tính cuối kỳ" : null);
    const v: Values = { A: idx + 1, B: t.name, C: t.unit, F: t.cumulativeTrips, G: t.trips };
    if (withMoney) {
      v.I = t.unitPrice;
      v.J = amount === null ? null : { formula: `G${r}*I${r}`, result: amount };
      v.K = note;
    } else {
      v.I = note;
    }
    plan.push({ tpl: tplTransport, values: v });
    rows.transport.push(r);
    r++;
  });
  rows.last = r - 1;
  return { plan, rows, m };
}

function itemMerges(ws: ExcelJS.Worksheet, rows: TableRows) {
  for (const { first, cong } of rows.items) {
    ws.mergeCellsWithoutStyle(`A${first}:A${cong}`);
  }
}

/** Giá trị: table + totals. Returns the row of the after-tax total. */
function fillGiaTri(ws: ExcelJS.Worksheet, input: HsttInput, totals: HsttTotals): number {
  const { plan, rows, m } = tablePlan(ws, input, true);
  const secI = marker(m, "section:thiet-bi", ws.name);
  const tplBefore = marker(m, "total:truoc-thue", ws.name);
  const tplVat = marker(m, "total:vat", ws.name);
  const tplAfter = marker(m, "total:sau-thue", ws.name);

  const firstData = secI + 1;
  const range = `J${firstData}:J${rows.last}`;
  plan[0].values = { J: { formula: `SUBTOTAL(9,${range})`, result: totals.beforeTax } };

  let r = secI + plan.length;
  const before = r++;
  plan.push({ tpl: tplBefore, values: { J: { formula: `SUBTOTAL(9,${range})`, result: totals.beforeTax } } });
  const vat = r++;
  plan.push({
    tpl: tplVat,
    values: { J: { formula: `ROUND(J${before}*${String(input.contract.vatPercent)}%,0)`, result: totals.vat } },
  });
  const deductionRows: number[] = [];
  for (const d of input.deductions) {
    deductionRows.push(r++);
    plan.push({ tpl: tplVat, values: { A: d.label, J: d.amount } });
  }
  const after = r++;
  plan.push({
    tpl: tplAfter,
    values: {
      J: {
        formula: `J${before}+J${vat}${deductionRows.map((x) => `-J${x}`).join("")}`,
        result: totals.afterTax,
      },
    },
  });

  rebuildRegion(ws, secI, tplAfter, plan);
  itemMerges(ws, rows);
  return after;
}

function fillKhoiLuong(ws: ExcelJS.Worksheet, input: HsttInput) {
  const { plan, rows, m } = tablePlan(ws, input, false);
  rebuildRegion(ws, marker(m, "section:thiet-bi", ws.name), marker(m, "row:van-chuyen", ws.name), plan);
  itemMerges(ws, rows);
}

// ───────────── Xác nhận công nợ (XNCN) ─────────────

/**
 * XNCN: sections 1–3 get one row per ledger line (B date, C text, D amount),
 * cloned from the template's line rows; each section row sums its lines in D
 * and section 4 is D(2) - D(3).
 */
function fillXncn(ws: ExcelJS.Worksheet, ledger: XncnLedger, currentRef: ExcelJS.CellValue) {
  const m = markers(ws);
  const start = marker(m, "xn:dat-coc", ws.name);
  const sections: [string, string, LedgerLine[]][] = [
    ["xn:dat-coc", "xn:dong-dat-coc", ledger.advances],
    ["xn:tang", "xn:dong-tang", ledger.increases],
    ["xn:giam", "xn:dong-giam", ledger.decreases],
  ];
  const plan: OutRow[] = [];
  const totalRows: number[] = [];
  let r = start;
  for (const [head, line, lines] of sections) {
    const headRow = r++;
    totalRows.push(headRow);
    const total = ledgerTotal(lines);
    plan.push({
      tpl: marker(m, head, ws.name),
      values: { D: lines.length ? { formula: `SUM(D${headRow + 1}:D${headRow + lines.length})`, result: total } : 0 },
    });
    for (const l of lines) {
      plan.push({
        tpl: marker(m, line, ws.name),
        values: { B: l.date ? excelDate(l.date) : null, C: l.text, D: l.current ? currentRef : l.amount },
      });
      r++;
    }
  }
  plan.push({
    tpl: marker(m, "xn:con-lai", ws.name),
    values: { D: { formula: `D${totalRows[1]}-D${totalRows[2]}`, result: ledger.closing } },
  });
  rebuildRegion(ws, start, marker(m, "xn:con-lai", ws.name), plan);
}

/** 1679373734 -> "1.679.373.734". */
const groupDigits = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

// ───────────── Placeholders ─────────────

/** Address of the first cell holding exactly {{key}}, if any. */
function placeholderCell(ws: ExcelJS.Worksheet | undefined, key: string): string | null {
  let found: string | null = null;
  if (ws) {
    eachMasterCell(ws, (cell) => {
      if (!found && cellText(cell.value)?.trim() === `{{${key}}}`) found = cell.address;
    });
  }
  return found;
}

function replaceText(text: string, data: Record<string, string>, where: string): string {
  return text.replace(PLACEHOLDER_RE, (_, key: string) => {
    if (!(key in data)) throw new Error(`Placeholder không có dữ liệu: {{${key}}} (${where}).`);
    return data[key];
  });
}

/**
 * Replace the placeholders of a sheet. Returns the wrapped text cells whose
 * content came from the data (their row height must follow the text).
 */
function fillPlaceholders(
  ws: ExcelJS.Worksheet,
  text: Record<string, string>,
  cells: Record<string, ExcelJS.CellValue>,
): WrappedCell[] {
  const wrapped: WrappedCell[] = [];
  eachMasterCell(ws, (cell) => {
    const value = cell.value;
    const str = cellText(value);
    if (str === null || !str.includes("{{")) return;
    if (cell.alignment?.wrapText) wrapped.push({ cell, minLines: str.includes("{{can_cu_hd}}") ? 2 : 1 });
    const whole = /^\{\{([^{}]+)\}\}$/.exec(str.trim());
    if (whole && whole[1] in cells) {
      cell.value = cells[whole[1]];
      return;
    }
    const where = `${ws.name}!${cell.address}`;
    if (typeof value === "string") {
      cell.value = replaceText(value, text, where);
    } else {
      // Rich text (part of the cell formatted differently): replace run by run.
      const rich = value as ExcelJS.CellRichTextValue;
      cell.value = { richText: rich.richText.map((run) => ({ ...run, text: replaceText(run.text, text, where) })) };
    }
  });
  return wrapped;
}

// ───────────── Custom date range (A4) ─────────────

const MONTH_WORDS: [RegExp, string][] = [
  [/THÁNG\s+\{\{thang\}\}/g, "TỪ NGÀY {{ky.tu}} ĐẾN NGÀY {{ky.den}}"],
  [/Tháng\s+\{\{thang\}\}/g, "Từ ngày {{ky.tu}} đến ngày {{ky.den}}"],
  [/tháng\s+\{\{thang\}\}/g, "từ ngày {{ky.tu}} đến ngày {{ky.den}}"],
];

/**
 * A custom date range has no billing month: "Tháng {{thang}}" (titles, "Căn
 * cứ … tháng {{thang}}") becomes "Từ ngày {{ky.tu}} đến ngày {{ky.den}}",
 * filled like any placeholder afterwards. A {{thang}} left alone (other
 * wording, split across rich-text runs) gets "dd/mm/yyyy – dd/mm/yyyy".
 */
function rewriteMonthForRange(ws: ExcelJS.Worksheet): void {
  const fix = (s: string) => MONTH_WORDS.reduce((acc, [re, to]) => acc.replace(re, to), s);
  eachMasterCell(ws, (cell) => {
    const str = cellText(cell.value);
    if (str === null || !str.includes("{{thang}}")) return;
    if (typeof cell.value === "string") cell.value = fix(cell.value);
    else {
      const rich = cell.value as ExcelJS.CellRichTextValue;
      cell.value = { richText: rich.richText.map((run) => ({ ...run, text: fix(run.text) })) };
    }
  });
}

/** Number of a column letter ("A" = 1). */
const colNumber = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

/**
 * Write RANGE_NOTE on the first empty row within 3 rows under the sheet's
 * title (the largest font in its first 20 rows), small italic over the
 * title's columns: an empty row already merged from the title's first column
 * is used as it is, an unmerged one is merged like the title. In the
 * standard template that is the blank row under "Tháng …" (Giá trị, Khối
 * lượng) or under "GIẤY ĐỀ NGHỊ THANH TOÁN". A template with no such row gets
 * it in the page header instead. Returns where it went (tests).
 */
export function addRangeNote(ws: ExcelJS.Worksheet): string {
  let title: ExcelJS.Cell | null = null;
  eachMasterCell(ws, (cell) => {
    if (Number(cell.row) > 20 || !cellText(cell.value)?.trim()) return;
    if (!title || (cell.font?.size ?? 11) > (title.font?.size ?? 11)) title = cell;
  });
  const merges = ((ws.model as { merges?: string[] }).merges ?? []).flatMap((m) => {
    const x = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(m);
    return x ? [{ c1: colNumber(x[1]), r1: Number(x[2]), c2: colNumber(x[3]), r2: Number(x[4]) }] : [];
  });
  const t = title as ExcelJS.Cell | null;
  if (t) {
    const own = merges.find((m) => m.r1 === Number(t.row) && m.c1 === Number(t.col));
    const from = Number(t.col);
    const to = own ? own.c2 : from;
    for (let r = Number(t.row) + 1; r <= Number(t.row) + 3; r++) {
      let empty = true;
      ws.getRow(r).eachCell({ includeEmpty: false }, (c) => {
        if (Number(c.col) !== LAST_COL && c.value !== null && c.value !== "") empty = false;
      });
      const onRow = merges.filter((m) => m.r1 <= r && r <= m.r2);
      const usable = empty && (onRow.length === 0 || onRow.some((m) => m.r1 === r && m.c1 === from));
      if (!usable) continue;
      const merged = onRow.find((m) => m.c1 === from);
      if (!merged && to > from) ws.mergeCells(r, from, r, to);
      const wide = merged ? merged.c2 > from : to > from;
      const cell = ws.getCell(r, from);
      cell.value = RANGE_NOTE;
      cell.font = { name: t.font?.name ?? "Times New Roman", size: 11, italic: true };
      cell.alignment = { horizontal: wide ? "center" : (t.alignment?.horizontal ?? "left"), vertical: "middle" };
      return cell.address;
    }
  }
  const hf = ws.headerFooter ?? {};
  ws.headerFooter = { ...hf, oddHeader: `${hf.oddHeader ?? ""}&R&I${RANGE_NOTE}` };
  return "header";
}

// ───────────── Row heights of wrapped text ─────────────

interface WrappedCell {
  cell: ExcelJS.Cell;
  /** The "Căn cứ" sentence always gets at least 2 lines, like the hand-made files. */
  minLines: number;
}

/** Excel's row height (points) of one line of Times New Roman at a font size. */
const LINE_HEIGHT: Record<number, number> = { 10: 12.75, 11: 15, 12: 15.75, 13: 16.5, 14: 18.75, 16: 20.25 };
const lineHeight = (size: number) => LINE_HEIGHT[size] ?? Math.ceil(size * 1.3 * 4) / 4;

/** Pixel width of a column as Excel draws it (7px per unit of the default font + 5px padding). */
const columnPx = (width: number) => Math.trunc(width * 7 + 5);

/**
 * Approximate advance of Times New Roman, in em: capitals are wide, spaces
 * narrow, everything else (lower case, digits, punctuation) average. Errs on
 * the wide side so a line never overflows: cut text is worse than spare space.
 */
function textEm(text: string): number {
  let em = 0;
  for (const ch of text) em += ch === " " ? 0.25 : ch !== ch.toLowerCase() ? 0.7 : 0.45;
  return em;
}

/**
 * Estimated number of lines of `text` (wrapped, explicit line breaks kept) in
 * a cell or merge made of columns of the given widths, at a font size in pt.
 */
export function estimateLines(text: string, columnWidths: readonly number[], fontSize: number): number {
  const boxPx = columnWidths.reduce((s, w) => s + columnPx(w), 0) - 6; // cell margins
  const emPx = (fontSize * 96) / 72;
  return text
    .split("\n")
    .reduce((n, part) => n + Math.max(1, Math.ceil((textEm(part.trimEnd()) * emPx) / boxPx)), 0);
}

/**
 * Give each row holding data-driven wrapped text the height of its estimated
 * line count (never lower than the template's). Merges spanning several rows
 * already have room for their lines and are left alone.
 */
function fitWrappedRows(ws: ExcelJS.Worksheet, wrapped: WrappedCell[]) {
  const merges = ws.model.merges.map((m) => m.split(":").map((a) => ws.getCell(a)));
  const need = new Map<number, number>();
  for (const { cell, minLines } of wrapped) {
    const value = cellText(cell.value);
    if (value === null) continue;
    const m = merges.find(([tl]) => tl.address === cell.address);
    if (m && Number(m[1].row) !== Number(m[0].row)) continue;
    const widths: number[] = [];
    const lastCol = Number(m ? m[1].col : cell.col);
    for (let c = Number(cell.col); c <= lastCol; c++) widths.push(ws.getColumn(c).width ?? 8.43);
    const size = cell.font?.size ?? 11;
    const lines = Math.max(minLines, estimateLines(value, widths, size));
    const row = Number(cell.row);
    need.set(row, Math.max(need.get(row) ?? 0, lines * lineHeight(size)));
  }
  for (const [r, h] of need) {
    const row = ws.getRow(r);
    if (h > (row.height ?? 0)) row.height = h;
  }
}

/** Start the print area at the first row whose column A is `text`. */
function printFromRow(ws: ExcelJS.Worksheet, text: string) {
  let start = 0;
  ws.eachRow((row, r) => {
    if (!start && String(row.getCell(1).value ?? "").trim() === text) start = r;
  });
  const area = ws.pageSetup.printArea;
  if (start && area) ws.pageSetup.printArea = area.replace(/^([A-Z]+)\d+:/, `$1${start}:`);
}

function sumFormula(values: number[]): ExcelJS.CellValue {
  const total = values.reduce((s, v) => s + v, 0);
  if (values.length <= 1) return total;
  const formula = values.map((v, i) => (i === 0 ? String(v) : v < 0 ? `-${-v}` : `+${v}`)).join("");
  return { formula, result: total };
}

// ───────────── Entry point ─────────────

export async function buildHstt(
  input: HsttInput,
  template: Buffer | ArrayBuffer | Uint8Array,
  options: HsttOptions = {},
): Promise<HsttResult> {
  const equipment = input.items.reduce((s, i) => s + i.amount, 0);
  const totals = computeHsttTotals({
    equipment,
    transport: input.transport,
    vatPercent: input.contract.vatPercent,
    deductions: input.deductions,
  });
  const closing = closingDebt({ opening: input.debt.opening, incurred: totals.afterTax, paid: input.debt.paid });

  const wb = new ExcelJS.Workbook();
  const buf = Buffer.isBuffer(template) ? template : Buffer.from(template as ArrayBuffer);
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const { roles, guides, issues } = inspectWorkbook(wb);
  const errors = issues.filter((i) => i.level === "error");
  if (errors.length) throw new HsttTemplateError(errors);
  for (const ws of guides) wb.removeWorksheet(ws.id);
  const range = input.month === null;
  if (range) {
    // Outside the debt chain: no debt statement at all.
    for (const role of ["dccn", "xncn"] as const) {
      const ws = roles.get(role);
      if (ws) {
        wb.removeWorksheet(ws.id);
        roles.delete(role);
      }
    }
  } else if (options.debtForm) {
    const other: DebtForm = options.debtForm === "xncn" ? "dccn" : "xncn";
    const dropped = roles.get(other);
    if (!roles.has(options.debtForm) && dropped) throw new HsttDebtFormMissingError(options.debtForm);
    if (dropped) {
      wb.removeWorksheet(dropped.id);
      roles.delete(other);
    }
  }
  const sheet = (role: SheetRole) => roles.get(role);
  const dccn = sheet("dccn");
  const xncn = sheet("xncn");
  const giaTri = sheet("gia-tri");
  const khoiLuong = sheet("khoi-luong");

  if (range) for (const ws of roles.values()) rewriteMonthForRange(ws);
  const afterRow = giaTri ? fillGiaTri(giaTri, input, totals) : null;
  if (khoiLuong) fillKhoiLuong(khoiLuong, input);

  const { company: b, customer: a } = input;
  const text: Record<string, string> = {
    thang: input.month ? monthLabel(input.month) : `${dmy(input.period.from)} – ${dmy(input.period.to)}`,
    nam: (input.month ?? input.period.to).slice(0, 4),
    "ky.tu": dmy(input.period.from),
    "ky.den": dmy(input.period.to),
    can_cu_hd: canCuText(input),
    "du_an.ten": input.contract.duAnTen,
    "du_an.dia_chi": input.contract.duAnDiaChi,
    vat_phan_tram: String(input.contract.vatPercent).replace(".", ","),
    bang_chu: amountInWords(totals.afterTax),
    "a.ten_in_hoa": a.ten_in_hoa,
    "a.dia_chi": a.dia_chi,
    "a.dien_thoai": a.dien_thoai,
    "a.so_tk": a.so_tk,
    "a.ngan_hang": a.ngan_hang,
    "a.mst": a.mst,
    "a.dai_dien": a.dai_dien,
    "a.chuc_vu": a.chuc_vu,
    "b.ten_in_hoa": b.ten_in_hoa,
    "b.ten_2_dong": b.ten_2_dong,
    "b.ten_thuong": b.ten_thuong,
    "b.ten_thu_huong": b.ten_thu_huong,
    "b.dia_chi": b.dia_chi,
    "b.dia_chi_ngan": b.dia_chi_ngan,
    "b.dien_thoai": b.dien_thoai,
    "b.so_tk": b.so_tk,
    "b.ngan_hang": b.ngan_hang,
    "b.mst": b.mst,
    "b.dai_dien": b.dai_dien,
    "b.chuc_vu": b.chuc_vu,
    "b.noi_lap": b.noi_lap,
    "cn.tam_ung_so": groupDigits(input.debt.advances.reduce((s, v) => s + v, 0)),
    "cn.bang_chu": amountInWords(closing),
    "dntt.bang_chu": amountInWords(totals.afterTax),
  };
  // Without a Giá trị sheet the amounts are plain numbers instead of references.
  const afterRef: ExcelJS.CellValue =
    giaTri && afterRow ? { formula: `${quoteSheet(giaTri.name)}!J${afterRow}`, result: totals.afterTax } : totals.afterTax;

  const cells: Record<string, ExcelJS.CellValue> = {
    "cn.tam_ung": sumFormula(input.debt.advances),
    "cn.no_dau_ky": input.debt.opening,
    "cn.phat_sinh": afterRef,
    "cn.thanh_toan": input.debt.paid,
    "cn.no_cuoi_ky": closing,
    "dntt.so_tien": afterRef,
  };
  // ĐCCN: line 5 = line 2 + line 3 - line 4, by cell reference when all three are on that sheet.
  const noDau = placeholderCell(dccn, "cn.no_dau_ky");
  const phatSinh = placeholderCell(dccn, "cn.phat_sinh");
  const thanhToan = placeholderCell(dccn, "cn.thanh_toan");
  const tamUng = placeholderCell(dccn, "cn.tam_ung");
  const dccnCells: Record<string, ExcelJS.CellValue> =
    noDau && phatSinh && thanhToan
      ? { ...cells, "cn.no_cuoi_ky": { formula: `${noDau}+${phatSinh}-${thanhToan}`, result: closing } }
      : cells;

  if (xncn && input.month) {
    const ledger = xncnLedger({
      month: input.month,
      advances: input.debt.advances.map((amount, i) => ({ date: input.debt.advanceDates?.[i] ?? null, amount })),
      history: input.debt.history ?? {
        base: { kind: "override", month: input.month, amount: input.debt.opening },
        periods: [],
      },
      current: {
        afterTax: totals.afterTax,
        paid: input.debt.paid,
        invoiceNo: input.debt.invoiceNo,
        invoiceDate: input.debt.invoiceDate,
        payments: input.debt.payments,
      },
    });
    // Never print a statement that disagrees with the ĐCCN.
    if (ledger.closing !== closing) {
      throw new Error(`Sổ công nợ XNCN (${ledger.closing}) không khớp nợ cuối kỳ (${closing}).`);
    }
    fillXncn(xncn, ledger, afterRef);
  }

  const filled = [...roles.values()];
  for (const ws of filled) fitWrappedRows(ws, fillPlaceholders(ws, text, ws === dccn ? dccnCells : cells));
  // The hand-made Khối lượng prints from its "CỘNG HÒA…" line (no blank rows on top).
  if (khoiLuong) printFromRow(khoiLuong, "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM");
  if (dccn && tamUng && input.debt.advancesNote.trim()) {
    dccn.getCell(`I${rowsOf(tamUng)[0]}`).value = input.debt.advancesNote.trim();
  }

  if (range) for (const ws of filled) addRangeNote(ws);

  for (const ws of filled) {
    const z = ws.getColumn(LAST_COL);
    z.eachCell({ includeEmpty: false }, (cell) => {
      cell.value = null;
    });
    z.hidden = true;
  }
  wb.calcProperties = { ...wb.calcProperties, fullCalcOnLoad: true };

  const out = await wb.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(out as ArrayBuffer),
    totals,
    closingDebt: range ? null : closing,
    fileName: hsttFileName(input.month, input.customer.ten_rut_gon || input.customer.ten_in_hoa, input.period),
  };
}
