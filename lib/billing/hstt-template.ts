/**
 * HSTT template check: does an uploaded .xlsx follow the template convention
 * (hstt-placeholders.ts) well enough for buildHstt? Errors block saving the
 * template; warnings are shown and the template can still be saved.
 * Also builds the "editable standard template" (markers visible + a guide
 * sheet listing the placeholders) offered for download.
 */
import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { pruneDefinedNames } from "./xlsx-defined-names";
import { absolutePrintAreas, hasDefaultCustomHeight, sheetPaths, withoutDefaultCustomHeight } from "./xlsx-parts";
import {
  COLUMN_KEYS,
  COMMON_ROLE,
  CUMULATIVE_PLACEHOLDERS,
  EQUIPMENT_COLUMNS,
  GUIDE_ROLE,
  MARKERS,
  MARKER_COLUMN,
  NUMBER_PLACEHOLDERS,
  PLACEHOLDERS,
  PLACEHOLDER_KEYS,
  PLACEHOLDER_RE,
  ROLE_EXPECTED_PLACEHOLDERS,
  ROLE_LABELS,
  ROLE_MARKERS,
  ROLE_OPTIONAL_MARKERS,
  ROLE_PREFIX,
  SHEET_ROLES,
  TRANSPORT_COLUMNS,
  columnAllowed,
  MULTI_SHEET_ROLES,
  columnRowOf,
  parseRole,
  placeholderKeys,
  type MarkerKey,
  type SheetRole,
} from "./hstt-placeholders";

export const MAX_TEMPLATE_BYTES = 2 * 1024 * 1024;

/** Every issue code; messages: HsttTemplates.issue.<code>. */
export const TEMPLATE_ISSUE_CODES = [
  // errors
  "tooLarge",
  "notXlsx",
  "macro",
  "externalLink",
  "externalFormula",
  "noRoleSheet",
  "unknownRole",
  "duplicateRole",
  "unknownPlaceholder",
  "numberNotAlone",
  "placeholderSplit",
  "missingMarker",
  "duplicateMarker",
  "markerGap",
  // Column placeholders (A6)
  "columnNotAlone",
  "columnWrongRow",
  "columnMissingLine",
  "columnMissingAmount",
  "columnAmountMismatch",
  "columnAmountMerged",
  // Dropped by exceljs: logo and stamp must be pictures placed over the cells.
  "chartLost",
  "shapeLost",
  "headerImageLost",
  // warnings
  "unmarkedPlaceholders",
  "unknownMarker",
  "brokenPlaceholder",
  "missingPlaceholder",
  "missingSheetRef",
] as const;
export type TemplateIssueCode = (typeof TEMPLATE_ISSUE_CODES)[number];

export interface TemplateIssue {
  level: "error" | "warning";
  code: TemplateIssueCode;
  sheet?: string;
  cell?: string;
  values?: Record<string, string>;
}

export interface TemplateSheetInfo {
  name: string;
  /** null = no role (copied untouched). */
  role: SheetRole | typeof GUIDE_ROLE | typeof COMMON_ROLE | null;
}

export interface TemplateReport {
  ok: boolean;
  size: number;
  sha256: string;
  sheets: TemplateSheetInfo[];
  errors: TemplateIssue[];
  warnings: TemplateIssue[];
}

/** Thrown by buildHstt when a template has errors (validate before saving one). */
export class HsttTemplateError extends Error {
  constructor(readonly issues: TemplateIssue[]) {
    super(`File mẫu HSTT không hợp lệ: ${issues.map((i) => [i.code, i.sheet, i.cell].filter(Boolean).join(" ")).join("; ")}`);
    this.name = "HsttTemplateError";
  }
}

// ───────────── Cell helpers ─────────────

/** Text of a string / rich-text cell value, else null. */
export function cellText(v: ExcelJS.CellValue): string | null {
  if (typeof v === "string") return v;
  if (v && typeof v === "object" && "richText" in v) return v.richText.map((t) => t.text).join("");
  return null;
}

export function eachMasterCell(ws: ExcelJS.Worksheet, fn: (cell: ExcelJS.Cell) => void) {
  ws.eachRow({ includeEmpty: false }, (row) =>
    row.eachCell({ includeEmpty: false }, (cell) => {
      if (cell.isMerged && cell.master.address !== cell.address) return;
      fn(cell);
    }),
  );
}

/** Sheet name as written in a formula: 'Giá trị'. */
export const quoteSheet = (name: string) => `'${name.replace(/'/g, "''")}'`;

function formulaOf(v: ExcelJS.CellValue): string | null {
  if (v && typeof v === "object") {
    if ("formula" in v && typeof v.formula === "string") return v.formula;
    if ("sharedFormula" in v && typeof v.sharedFormula === "string") return null; // the master holds the text
  }
  return null;
}

/** Sheet names referenced by a formula ('Giá trị'!J82, Sheet1!A1). */
function sheetRefs(formula: string): string[] {
  const out: string[] = [];
  for (const m of formula.matchAll(/'((?:[^']|'')+)'!|([A-Za-z_À-ỹ][\wÀ-ỹ.]*)!/g)) {
    out.push(m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2]);
  }
  return out;
}

// ───────────── Workbook inspection (shared with buildHstt) ─────────────

export interface WorkbookRoles {
  roles: Map<SheetRole, ExcelJS.Worksheet>;
  /** "sheet:chung" sheets: placeholders only. */
  common: ExcelJS.Worksheet[];
  /** "sheet:theo-lo" sheets (several allowed; `roles` holds the first). */
  lotSheets: ExcelJS.Worksheet[];
  guides: ExcelJS.Worksheet[];
  sheets: TemplateSheetInfo[];
  issues: TemplateIssue[];
}

/** Row of each marker in column Z (rows 2+). */
export function readMarkers(ws: ExcelJS.Worksheet): Map<string, number[]> {
  const out = new Map<string, number[]>();
  ws.getColumn(MARKER_COLUMN).eachCell({ includeEmpty: false }, (cell, r) => {
    if (r === 1) return;
    const v = cellText(cell.value)?.trim();
    if (v) out.set(v, [...(out.get(v) ?? []), r]);
  });
  return out;
}

function checkPlaceholders(ws: ExcelJS.Worksheet, issues: TemplateIssue[]): Set<string> {
  const found = new Set<string>();
  eachMasterCell(ws, (cell) => {
    const text = cellText(cell.value);
    if (text === null || (!text.includes("{{") && !text.includes("}}"))) return;
    const at = { sheet: ws.name, cell: cell.address };
    const keys = placeholderKeys(text);
    for (const key of keys) {
      found.add(key);
      if (COLUMN_KEYS.has(key)) {
        // Checked with the table rows (checkColumns).
      } else if (!PLACEHOLDER_KEYS.has(key)) {
        issues.push({ level: "error", code: "unknownPlaceholder", ...at, values: { key } });
      } else if (NUMBER_PLACEHOLDERS.has(key) && text.trim() !== `{{${key}}}`) {
        issues.push({ level: "error", code: "numberNotAlone", ...at, values: { key } });
      }
    }
    const rest = text.replace(PLACEHOLDER_RE, "");
    if (rest.includes("{{") || rest.includes("}}")) {
      issues.push({ level: "warning", code: "brokenPlaceholder", ...at, values: { text: text.slice(0, 80) } });
    }
    const v = cell.value;
    if (v && typeof v === "object" && "richText" in v) {
      const inRuns = v.richText.reduce((n, run) => n + placeholderKeys(run.text).length, 0);
      if (inRuns < keys.length) issues.push({ level: "error", code: "placeholderSplit", ...at });
    }
  });
  return found;
}

// ───────────── Column placeholders (A6) ─────────────

/** Column letters of a cell address ("AB12" -> "AB"). */
const colOf = (address: string) => address.replace(/\d+/g, "");

/**
 * Column placeholders of a table sheet: for each marked table row, the column
 * of each {{tb.*}} / {{vc.*}} it holds. Empty map = the sheet keeps the fixed
 * columns A–K.
 */
export function columnMap(ws: ExcelJS.Worksheet): Map<number, Map<string, string>> {
  const out = new Map<number, Map<string, string>>();
  eachMasterCell(ws, (cell) => {
    const text = cellText(cell.value)?.trim();
    const whole = text ? /^\{\{([^{}]+)\}\}$/.exec(text) : null;
    if (!whole || !COLUMN_KEYS.has(whole[1])) return;
    const r = Number(cell.row);
    const row = out.get(r) ?? new Map<string, string>();
    if (!row.has(whole[1])) row.set(whole[1], colOf(cell.address));
    out.set(r, row);
  });
  return out;
}

/**
 * Extra columns of a column placeholder used twice on one row (Thacons prints
 * the "thực hiện" quantities again as "đề nghị thanh toán"): row -> [copy, first].
 * columnMap keeps the first column; the copies get the same value.
 */
export function columnCopies(ws: ExcelJS.Worksheet): Map<number, [string, string][]> {
  const map = columnMap(ws);
  const out = new Map<number, [string, string][]>();
  eachMasterCell(ws, (cell) => {
    const text = cellText(cell.value)?.trim();
    const whole = text ? /^\{\{([^{}]+)\}\}$/.exec(text) : null;
    if (!whole) return;
    const r = Number(cell.row);
    const first = map.get(r)?.get(whole[1]);
    const col = colOf(cell.address);
    if (first && first !== col) out.set(r, [...(out.get(r) ?? []), [col, first]]);
  });
  return out;
}

/**
 * Column placeholders: alone in their cell, on a marked table row of their
 * family (tb on the equipment rows, vc on the transport row), and once a
 * sheet uses them: the first line row has some, and on Giá trị every amount
 * (equipment, transport, totals) is in one column, the one of {{tb.thanh_tien}}.
 */
function checkColumns(ws: ExcelJS.Worksheet, role: SheetRole | null, issues: TemplateIssue[]) {
  const table = role === "gia-tri" || role === "khoi-luong" || role === "theo-lo";
  const rowMarker = new Map<number, string>();
  if (table) for (const [m, rows] of readMarkers(ws)) for (const r of rows) rowMarker.set(r, m);
  let used = false;
  eachMasterCell(ws, (cell) => {
    const text = cellText(cell.value);
    if (text === null || !text.includes("{{")) return;
    const keys = placeholderKeys(text).filter((k) => COLUMN_KEYS.has(k));
    if (!keys.length) return;
    const at = { sheet: ws.name, cell: cell.address };
    if (text.trim() !== `{{${keys[0]}}}`) {
      issues.push({ level: "error", code: "columnNotAlone", ...at, values: { key: keys[0] } });
      return;
    }
    const row = table ? columnRowOf(rowMarker.get(Number(cell.row))) : null;
    if (!row || !columnAllowed(row, keys[0])) {
      issues.push({ level: "error", code: "columnWrongRow", ...at, values: { key: keys[0] } });
    } else used = true;
  });
  if (!table || !used || role === "theo-lo") return;
  const markers = readMarkers(ws);
  const map = columnMap(ws);
  const lineRow = markers.get("row:dong-dau")?.[0];
  const line = lineRow ? map.get(lineRow) : undefined;
  if (lineRow && !line) {
    issues.push({ level: "error", code: "columnMissingLine", sheet: ws.name, cell: `Z${lineRow}` });
    return;
  }
  if (role !== "gia-tri" || !lineRow) return;
  const money = line?.get("tb.thanh_tien");
  if (!money) {
    issues.push({ level: "error", code: "columnMissingAmount", sheet: ws.name, cell: `Z${lineRow}` });
    return;
  }
  // The totals are written in that column: it must not be hidden under a merge.
  for (const key of ["section:thiet-bi", "total:truoc-thue", "total:vat", "total:sau-thue"] as const) {
    const r = markers.get(key)?.[0];
    const cell = r ? ws.getCell(`${money}${r}`) : null;
    if (cell?.isMerged && cell.master.address !== cell.address) {
      issues.push({
        level: "error",
        code: "columnAmountMerged",
        sheet: ws.name,
        cell: cell.address,
        values: { marker: key, column: money },
      });
    }
  }
  for (const [r, cols] of map) {
    for (const key of ["tb.thanh_tien", "vc.thanh_tien"]) {
      const col = cols.get(key);
      if (col && col !== money) {
        issues.push({
          level: "error",
          code: "columnAmountMismatch",
          sheet: ws.name,
          cell: `${col}${r}`,
          values: { key, column: money },
        });
      }
    }
  }
}

function checkMarkers(ws: ExcelJS.Worksheet, role: SheetRole, issues: TemplateIssue[]) {
  const markers = readMarkers(ws);
  const required = ROLE_MARKERS[role];
  const allowed = new Set<string>([...required, ...ROLE_OPTIONAL_MARKERS[role]]);
  for (const [value, rows] of markers) {
    if (!allowed.has(value)) {
      issues.push({ level: "warning", code: "unknownMarker", sheet: ws.name, cell: `Z${rows[0]}`, values: { marker: value } });
    } else if (rows.length > 1) {
      issues.push({
        level: "error",
        code: "duplicateMarker",
        sheet: ws.name,
        values: { marker: value, rows: rows.join(", ") },
      });
    }
  }
  // A lot table either has the three total rows or none (a quantity table).
  if (role === "theo-lo") {
    const totals = ROLE_OPTIONAL_MARKERS[role];
    if (totals.some((m) => markers.has(m))) {
      for (const m of totals.filter((x) => !markers.has(x))) {
        issues.push({ level: "error", code: "missingMarker", sheet: ws.name, values: { marker: m } });
      }
    }
  }
  const missing = required.filter((m) => !markers.has(m));
  for (const m of missing) issues.push({ level: "error", code: "missingMarker", sheet: ws.name, values: { marker: m } });
  if (missing.length) return;
  for (let i = 0; i + 1 < required.length; i++) {
    const a = markers.get(required[i])![0];
    const b = markers.get(required[i + 1])![0];
    if (b !== a + 1) {
      issues.push({
        level: "error",
        code: "markerGap",
        sheet: ws.name,
        values: { from: required[i], to: required[i + 1], fromRow: String(a), toRow: String(b) },
      });
    }
  }
}

function checkFormulas(ws: ExcelJS.Worksheet, names: Set<string>, issues: TemplateIssue[]) {
  const missingRefs = new Set<string>();
  eachMasterCell(ws, (cell) => {
    const f = formulaOf(cell.value);
    if (!f) return;
    if (/\[[^\]]*\]/.test(f)) {
      issues.push({ level: "error", code: "externalFormula", sheet: ws.name, cell: cell.address, values: { formula: f.slice(0, 80) } });
      return;
    }
    for (const ref of sheetRefs(f)) if (!names.has(ref)) missingRefs.add(ref);
  });
  for (const ref of missingRefs) issues.push({ level: "warning", code: "missingSheetRef", sheet: ws.name, values: { ref } });
}

/** Roles of the sheets of a loaded template, and every structural issue. */
export function inspectWorkbook(wb: ExcelJS.Workbook): WorkbookRoles {
  const roles = new Map<SheetRole, ExcelJS.Worksheet>();
  const common: ExcelJS.Worksheet[] = [];
  const lotSheets: ExcelJS.Worksheet[] = [];
  const guides: ExcelJS.Worksheet[] = [];
  const sheets: TemplateSheetInfo[] = [];
  const issues: TemplateIssue[] = [];
  const names = new Set(wb.worksheets.map((w) => w.name));

  for (const ws of wb.worksheets) {
    const z1 = ws.getCell(1, MARKER_COLUMN).value;
    const role = parseRole(cellText(z1));
    checkFormulas(ws, names, issues);
    if (role === GUIDE_ROLE) {
      guides.push(ws);
      sheets.push({ name: ws.name, role });
      continue;
    }
    if (role === "unknown") {
      issues.push({ level: "error", code: "unknownRole", sheet: ws.name, cell: "Z1", values: { value: cellText(z1) ?? "" } });
      sheets.push({ name: ws.name, role: null });
      continue;
    }
    if (role === COMMON_ROLE) {
      common.push(ws);
      sheets.push({ name: ws.name, role });
      checkPlaceholders(ws, issues);
      checkColumns(ws, null, issues);
      continue;
    }
    if (role === null) {
      const local: TemplateIssue[] = [];
      const found = checkPlaceholders(ws, local);
      if (found.size) issues.push({ level: "warning", code: "unmarkedPlaceholders", sheet: ws.name, values: { count: String(found.size) } });
      sheets.push({ name: ws.name, role: null });
      continue;
    }
    sheets.push({ name: ws.name, role });
    const other = roles.get(role);
    if (MULTI_SHEET_ROLES.has(role)) lotSheets.push(ws);
    if (other && !MULTI_SHEET_ROLES.has(role)) {
      issues.push({ level: "error", code: "duplicateRole", sheet: ws.name, values: { role, other: other.name } });
      continue;
    }
    if (!other) roles.set(role, ws);
    const found = checkPlaceholders(ws, issues);
    checkMarkers(ws, role, issues);
    checkColumns(ws, role, issues);
    for (const key of ROLE_EXPECTED_PLACEHOLDERS[role]) {
      if (!found.has(key)) issues.push({ level: "warning", code: "missingPlaceholder", sheet: ws.name, values: { key } });
    }
  }
  if (roles.size === 0) issues.push({ level: "error", code: "noRoleSheet" });
  return { roles, common, lotSheets, guides, sheets, issues };
}

// ───────────── Package-level checks ─────────────

export type ZipFiles = Record<string, { content?: Uint8Array | string }>;

function zipEntries(buf: Buffer): ZipFiles | null {
  try {
    const wb = XLSX.read(buf, { type: "buffer", bookFiles: true }) as unknown as { files?: ZipFiles };
    const files = wb.files ?? null;
    return files && "[Content_Types].xml" in files ? files : null;
  } catch {
    return null;
  }
}

const entryText = (f: ZipFiles[string] | undefined) =>
  !f?.content ? "" : typeof f.content === "string" ? f.content : Buffer.from(f.content).toString("utf8");

/** Issues visible in the package itself (macro, external links, drawings exceljs drops). All errors. */
export function packageIssues(files: ZipFiles): TemplateIssue[] {
  const names = Object.keys(files);
  const issues: TemplateIssue[] = [];
  const contentTypes = entryText(files["[Content_Types].xml"]);
  if (names.some((n) => /vbaProject\.bin$/i.test(n)) || /macroEnabled/i.test(contentTypes)) {
    issues.push({ level: "error", code: "macro" });
  }
  if (names.some((n) => n.startsWith("xl/externalLinks/"))) issues.push({ level: "error", code: "externalLink" });
  if (names.some((n) => n.startsWith("xl/charts/"))) issues.push({ level: "error", code: "chartLost" });
  if (names.some((n) => /^xl\/drawings\/drawing\d+\.xml$/.test(n) && /<xdr:sp[\s>]/.test(entryText(files[n])))) {
    issues.push({ level: "error", code: "shapeLost" });
  }
  if (names.some((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n) && /<legacyDrawingHF[\s/>]/.test(entryText(files[n])))) {
    issues.push({ level: "error", code: "headerImageLost" });
  }
  return issues;
}

function report(size: number, sha256: string, sheets: TemplateSheetInfo[], issues: TemplateIssue[]): TemplateReport {
  const errors = issues.filter((i) => i.level === "error");
  return { ok: errors.length === 0, size, sha256, sheets, errors, warnings: issues.filter((i) => i.level === "warning") };
}

/**
 * Load a template with ExcelJS, after dropping the defined names nothing
 * uses (xlsx-defined-names.ts): ExcelJS expands every name into cells, and
 * the leftovers of a hand-made customer file run a server out of memory.
 * Every template read goes through here (check, editable copy, buildHstt).
 */
export async function loadTemplateWorkbook(input: Buffer | ArrayBuffer | Uint8Array): Promise<ExcelJS.Workbook> {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input as ArrayBuffer);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await withoutUnusedNames(buf)) as unknown as ArrayBuffer);
  return wb;
}

async function withoutUnusedNames(buf: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buf);
  const book = zip.file("xl/workbook.xml");
  if (!book) return buf;
  const sheets = await Promise.all(zip.file(/^xl\/worksheets\/[^/]+\.xml$/).map((f) => f.async("string")));
  const pruned = pruneDefinedNames(await book.async("string"), sheets);
  if (pruned.removed === 0) return buf;
  zip.file("xl/workbook.xml", pruned.xml);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

async function sheetParts(zip: JSZip): Promise<{ name: string; path: string }[]> {
  const book = await zip.file("xl/workbook.xml")?.async("string");
  const rels = await zip.file("xl/_rels/workbook.xml.rels")?.async("string");
  return book && rels ? sheetPaths(book, rels) : [];
}

/**
 * Undo what ExcelJS changes when it writes a generated file (xlsx-parts.ts):
 * - print areas get absolute rows again;
 * - a sheet the template left auto-fitting its rows gets that back (ExcelJS
 *   marks every default row height as custom). Sheets are matched by name.
 */
export async function tidyGeneratedFile(generated: Buffer, template: Buffer | ArrayBuffer | Uint8Array): Promise<Buffer> {
  const src = await JSZip.loadAsync(Buffer.isBuffer(template) ? template : Buffer.from(template as ArrayBuffer));
  const autoFit = new Set<string>();
  for (const { name, path } of await sheetParts(src)) {
    const xml = await src.file(path)?.async("string");
    if (xml !== undefined && !hasDefaultCustomHeight(xml)) autoFit.add(name);
  }
  const zip = await JSZip.loadAsync(generated);
  let changed = false;
  const book = await zip.file("xl/workbook.xml")?.async("string");
  if (book !== undefined) {
    const fixed = absolutePrintAreas(book);
    if (fixed !== book) {
      zip.file("xl/workbook.xml", fixed);
      changed = true;
    }
  }
  for (const { name, path } of await sheetParts(zip)) {
    const file = zip.file(path);
    if (!file || !autoFit.has(name)) continue;
    const xml = await file.async("string");
    if (!hasDefaultCustomHeight(xml)) continue;
    zip.file(path, withoutDefaultCustomHeight(xml));
    changed = true;
  }
  return changed ? zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }) : generated;
}

/** Full check of an uploaded template file. Never throws. */
export async function validateTemplate(input: Buffer | ArrayBuffer | Uint8Array): Promise<TemplateReport> {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input as ArrayBuffer);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  if (buf.length > MAX_TEMPLATE_BYTES) {
    return report(buf.length, sha256, [], [
      { level: "error", code: "tooLarge", values: { size: String(buf.length), max: String(MAX_TEMPLATE_BYTES) } },
    ]);
  }
  const files = zipEntries(buf);
  if (!files) return report(buf.length, sha256, [], [{ level: "error", code: "notXlsx" }]);
  const issues = packageIssues(files);
  if (issues.some((i) => i.code === "macro")) return report(buf.length, sha256, [], issues);

  let wb: ExcelJS.Workbook;
  try {
    wb = await loadTemplateWorkbook(buf);
  } catch {
    return report(buf.length, sha256, [], [...issues, { level: "error", code: "notXlsx" }]);
  }
  const inspected = inspectWorkbook(wb);
  return report(buf.length, sha256, inspected.sheets, [...issues, ...inspected.issues]);
}

// ───────────── Editable standard template ─────────────

export const GUIDE_SHEET_NAME = "HUONG_DAN";

const ROLE_SHORT: Record<SheetRole, string> = {
  dntt: "ĐNTT",
  dccn: "Đối chiếu công nợ",
  xncn: "Xác nhận công nợ",
  "gia-tri": "Giá trị",
  "khoi-luong": "Khối lượng",
  "theo-lo": "Theo lô",
};

/** Whether a template uses placeholders that need the cumulative figures. */
export function usesCumulative(wb: ExcelJS.Workbook): boolean {
  let found = false;
  for (const ws of wb.worksheets) {
    eachMasterCell(ws, (cell) => {
      const text = cellText(cell.value);
      if (!found && text?.includes("{{") && placeholderKeys(text).some((k) => CUMULATIVE_PLACEHOLDERS.has(k))) found = true;
    });
  }
  return found;
}

/**
 * The standard template prepared for editing: column Z (roles + row markers)
 * visible on the role sheets, plus a HUONG_DAN sheet (role "huong-dan", left
 * out of generated files) listing the convention and every placeholder.
 */
export async function buildEditableTemplate(standard: Buffer | ArrayBuffer | Uint8Array): Promise<Buffer> {
  const wb = await loadTemplateWorkbook(standard);
  const { roles } = inspectWorkbook(wb);
  for (const ws of roles.values()) {
    const col = ws.getColumn(MARKER_COLUMN);
    col.hidden = false;
    col.width = 20;
  }

  const old = wb.getWorksheet(GUIDE_SHEET_NAME);
  if (old) wb.removeWorksheet(old.id);
  const g = wb.addWorksheet(GUIDE_SHEET_NAME);
  g.getCell(1, MARKER_COLUMN).value = `${ROLE_PREFIX}${GUIDE_ROLE}`;
  g.getColumn(1).width = 26;
  g.getColumn(2).width = 24;
  g.getColumn(3).width = 52;
  g.getColumn(4).width = 52;
  const bold = { name: "Times New Roman", size: 12, bold: true };
  const normal = { name: "Times New Roman", size: 12 };
  let r = 1;
  const line = (values: string[], font: Partial<ExcelJS.Font> = normal) => {
    const row = g.getRow(r++);
    values.forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.value = v;
      cell.font = font;
      cell.alignment = { vertical: "top", wrapText: true };
    });
  };
  line(["HƯỚNG DẪN LÀM MẪU HSTT (sheet này không có trong file gửi khách)"], { ...bold, size: 14 });
  line(["Chi tiết: docs/hstt/cach-tu-lam-mau.md. Sửa chữ, font, màu, logo thoải mái; giữ các ô {{…}} và cột Z."]);
  r++;
  line(["1. VAI TRÒ SHEET (ô Z1)"], bold);
  line(["Giá trị ô Z1", "Biểu"], bold);
  for (const role of SHEET_ROLES) line([`${ROLE_PREFIX}${role}`, ROLE_LABELS[role]]);
  line([`${ROLE_PREFIX}${COMMON_ROLE}`, "Sheet chỉ điền ô dữ liệu {{…}} (bìa, danh mục hồ sơ, công văn…); có thể có nhiều sheet"]);
  line([`${ROLE_PREFIX}${GUIDE_ROLE}`, "Sheet hướng dẫn, bị bỏ khi xuất file"]);
  line(["(trống)", "Sheet giữ nguyên, không điền dữ liệu"]);
  r++;
  line(["2. DẤU DÒNG (cột Z, biểu Giá trị, Khối lượng và Xác nhận công nợ; các dòng phải liền nhau, đúng thứ tự)"], bold);
  line(["Dấu", "Biểu", "Ý nghĩa"], bold);
  for (const [key, meaning] of Object.entries(MARKERS) as [MarkerKey, string][]) {
    const where = SHEET_ROLES.filter((role) => ROLE_MARKERS[role].includes(key)).map((role) => ROLE_SHORT[role]);
    line([key, where.length ? where.join(", ") : "Giá trị (không bắt buộc)", meaning]);
  }
  r++;
  line(["3. Ô DỮ LIỆU {{…}} (gõ đúng chữ thường, không dấu cách)"], bold);
  line(["Ô dữ liệu", "Nhóm", "Ý nghĩa", "Ví dụ"], bold);
  for (const ph of PLACEHOLDERS) {
    line([`{{${ph.key}}}`, ph.group, ph.kind === "number" ? `${ph.label} – phải đứng một mình trong ô` : ph.label, ph.example]);
  }
  r++;
  line(["4. CỘT TỰ CHỌN (chỉ khi mẫu xếp cột khác mẫu TP)"], bold);
  line([
    "Đặt ô {{tb.…}} vào đúng cột trên các dòng có dấu section:thiet-bi, row:dong-dau, row:dong-tiep, row:cong; ô {{vc.…}} trên dòng row:van-chuyen. Mỗi ô đứng một mình. Biểu Giá trị phải có {{tb.thanh_tien}} ở dòng row:dong-dau; mọi tiền (thiết bị, vận chuyển, tổng) nằm ở cột đó. Sheet không có ô nào kiểu này thì giữ cột cố định A–K.",
  ]);
  line(["Ô cột", "Dòng", "Ý nghĩa"], bold);
  for (const col of [...EQUIPMENT_COLUMNS, ...TRANSPORT_COLUMNS]) {
    line([`{{${col.key}}}`, col.key.startsWith("vc.") ? "row:van-chuyen" : "Dòng thiết bị", col.label]);
  }
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}
