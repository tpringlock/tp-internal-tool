import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";
import {
  CUSTOMER_COLUMNS,
  CUSTOMER_SHEET,
  GUIDE_SHEET,
  PARTNER_SHEETS,
  SITE_COLUMNS,
  SITE_SHEET,
  SUPPLIER_COLUMNS,
  SUPPLIER_SHEET,
  VALIDATION_ROWS,
} from "./partner-sheet";
import { HEADER_FILL, columnLetter, partnerTemplateBuffer } from "./partner-template";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const TEMPLATE = new URL("../../docs/mau-danh-muc-doi-tac.xlsx", import.meta.url);
const LAST_ROW = VALIDATION_ROWS + 1;

function cellValues(ws: ExcelJS.Worksheet): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  ws.eachRow((row) =>
    row.eachCell((cell) => {
      if (cell.value !== null && cell.value !== "") out[cell.address] = cell.value;
    }),
  );
  return out;
}

async function loadBook(buf: Buffer | ArrayBuffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as ArrayBuffer);
  return wb;
}

const generated = async () => loadBook(await partnerTemplateBuffer());
const letterOf = (columns: readonly { key: string }[], key: string) =>
  columnLetter(columns.findIndex((c) => c.key === key) + 1);

describe("columnLetter", () => {
  it("maps column numbers to Excel letters", () => {
    expect([1, 26, 27, 52, 53].map(columnLetter)).toEqual(["A", "Z", "AA", "AZ", "BA"]);
  });
});

describe("partner catalogue template (docs/mau-danh-muc-doi-tac.xlsx)", () => {
  it("the committed file has the same content as make-partner-template.mts produces", async () => {
    const committed = await loadBook(readFileSync(TEMPLATE));
    const fresh = await generated();
    const names = [GUIDE_SHEET, CUSTOMER_SHEET, SITE_SHEET, SUPPLIER_SHEET];
    expect(committed.worksheets.map((w) => w.name)).toEqual(names);
    expect(fresh.worksheets.map((w) => w.name)).toEqual(names);
    for (const name of names) {
      expect(cellValues(fresh.getWorksheet(name)!), name).toEqual(cellValues(committed.getWorksheet(name)!));
    }
  });

  it("every data sheet has its headers, widths, frozen header and filter, and no data rows", async () => {
    const wb = await generated();
    for (const sheet of PARTNER_SHEETS) {
      const ws = wb.getWorksheet(sheet.name)!;
      expect(ws.getRow(1).values, sheet.name).toEqual([undefined, ...sheet.columns.map((c) => c.header)]);
      expect(ws.columns.map((c) => c.width), sheet.name).toEqual(sheet.columns.map((c) => c.width));
      expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
      expect(ws.autoFilter).toBeTruthy();
      expect(ws.actualRowCount, sheet.name).toBe(1);
    }
  });

  it("colours required headers dark and optional headers light", async () => {
    const wb = await generated();
    for (const sheet of PARTNER_SHEETS) {
      const ws = wb.getWorksheet(sheet.name)!;
      sheet.columns.forEach((c, i) => {
        const fill = (ws.getRow(1).getCell(i + 1).fill as ExcelJS.FillPattern).fgColor?.argb;
        expect(fill, `${sheet.name} ${c.header}`).toBe(c.required ? HEADER_FILL.required : HEADER_FILL.optional);
      });
    }
  });

  it("codes, names and tax codes are required where the import needs them", () => {
    const required = (cols: readonly { key: string; required: boolean }[]) => cols.filter((c) => c.required).map((c) => c.key);
    expect(required(CUSTOMER_COLUMNS)).toEqual(["ma", "ten_in_hoa"]);
    expect(required(SUPPLIER_COLUMNS)).toEqual(["ma", "ten_in_hoa"]);
    expect(required(SITE_COLUMNS)).toEqual(["ma_kh", "ma_cong_trinh", "ten_cong_trinh"]);
  });

  it("keeps column keys unique within each sheet", () => {
    for (const sheet of PARTNER_SHEETS) {
      const keys = sheet.columns.map((c) => c.key);
      expect(new Set(keys).size, sheet.name).toBe(keys.length);
    }
  });

  it("stores tax codes, phones and bank accounts as text so leading zeros survive", async () => {
    const ws = (await generated()).getWorksheet(CUSTOMER_SHEET)!;
    for (const key of ["ma", "mst", "dien_thoai", "so_tk", "lien_he_sdt"]) {
      const letter = letterOf(CUSTOMER_COLUMNS, key);
      expect(ws.getCell(`${letter}2`).numFmt, key).toBe("@");
      // The header row keeps the General format (read back as undefined).
      expect(ws.getCell(`${letter}1`).numFmt, `${key} header`).not.toBe("@");
    }
  });

  it("rejects duplicate codes in every sheet, down to the last covered row", async () => {
    const wb = await generated();
    const cases: [string, readonly { key: string }[], string][] = [
      [CUSTOMER_SHEET, CUSTOMER_COLUMNS, "ma"],
      [SITE_SHEET, SITE_COLUMNS, "ma_cong_trinh"],
      [SUPPLIER_SHEET, SUPPLIER_COLUMNS, "ma"],
    ];
    for (const [name, cols, key] of cases) {
      const ws = wb.getWorksheet(name)!;
      const l = letterOf(cols, key);
      for (const row of [2, LAST_ROW]) {
        expect(ws.getCell(`${l}${row}`).dataValidation, `${name} ${l}${row}`).toMatchObject({
          type: "custom",
          formulae: [`COUNTIF($${l}$2:$${l}$${LAST_ROW},${l}2)=1`],
        });
      }
    }
  });

  it("site sheet: customer code from the customer list, dates, period day and dropdowns", async () => {
    const ws = (await generated()).getWorksheet(SITE_SHEET)!;
    const cell = (key: string, row = 2) => ws.getCell(`${letterOf(SITE_COLUMNS, key)}${row}`);
    expect(cell("ma_kh").dataValidation).toMatchObject({ type: "list", formulae: [`${CUSTOMER_SHEET}!$A$2:$A$${LAST_ROW}`] });
    for (const key of ["ngay_ky", "ngay_bat_dau"]) {
      expect(cell(key).dataValidation, key).toMatchObject({ type: "date" });
      expect(cell(key).numFmt, key).toBe("dd/mm/yyyy");
    }
    expect(cell("ngay_dau_ky").dataValidation).toMatchObject({ type: "whole", operator: "between", formulae: [2, 28] });
    expect(cell("tinh_ngay_giao").dataValidation).toMatchObject({ type: "list", formulae: ['"Có,Không"'] });
    expect(cell("tinh_ngay_tra", LAST_ROW).dataValidation).toMatchObject({ type: "list", formulae: ['"Có,Không"'] });
    expect(cell("trang_thai").dataValidation).toMatchObject({ type: "list", formulae: ['"Đang thuê,Đã kết thúc"'] });
  });

  it("supplier sheet: one yes/no column per relationship with TP", async () => {
    const ws = (await generated()).getWorksheet(SUPPLIER_SHEET)!;
    for (const key of ["cho_tp_thue", "thue_cua_tp", "mua_ban"]) {
      expect(ws.getCell(`${letterOf(SUPPLIER_COLUMNS, key)}2`).dataValidation, key).toMatchObject({
        type: "list",
        formulae: ['"Có,Không"'],
      });
    }
  });

  it("guide sheet starts with its title and mentions every data sheet", async () => {
    const ws = (await generated()).getWorksheet(GUIDE_SHEET)!;
    expect(ws.getCell("A1").value).toBe("HƯỚNG DẪN ĐIỀN FILE DANH MỤC ĐỐI TÁC");
    const text = Object.values(cellValues(ws)).join("\n");
    for (const name of [CUSTOMER_SHEET, SITE_SHEET, SUPPLIER_SHEET]) expect(text).toContain(name);
  });
});
