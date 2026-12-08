import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";
import { readPartnerSheet } from "./partner-import";
import { partnerTemplateBuffer } from "./partner-template";

vi.setConfig({ testTimeout: 30_000 });

async function book(build: (wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  build(wb);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("readPartnerSheet", () => {
  it("reads the customer sheet of the template layout: headers by text, text cells, empty rows skipped", async () => {
    const buf = await book((wb) => {
      const ws = wb.addWorksheet("KHACH_HANG");
      ws.addRow(["Mã KH", "Tên công ty (in hoa)", "  mã số thuế ", "Cột lạ", "Địa chỉ"]);
      ws.addRow(["VP", "CÔNG TY  VIỆT PANEL", "2300856941", "x", ""]);
      ws.addRow([]);
      ws.addRow([{ richText: [{ text: "AB" }, { text: "C" }] }, "CÔNG TY ABC", 101162254, null, "Hà Nội"]);
    });
    const s = await readPartnerSheet(buf, "KHACH_HANG");
    expect(s.errors).toEqual([]);
    expect(s.fields).toEqual(["code", "name", "tax_code", "address"]);
    expect(s.unknownHeaders).toEqual(["Cột lạ"]);
    expect(s.rows).toEqual([
      { row: 2, values: { code: "VP", name: "CÔNG TY VIỆT PANEL", tax_code: "2300856941", address: "" } },
      { row: 4, values: { code: "ABC", name: "CÔNG TY ABC", tax_code: "101162254", address: "Hà Nội" } },
    ]);
  });

  it("missing sheet, missing required column, duplicate column are file errors", async () => {
    const noSheet = await book((wb) => wb.addWorksheet("Sheet1").addRow(["x"]));
    expect((await readPartnerSheet(noSheet, "KHACH_HANG")).errors[0]).toContain("KHACH_HANG");

    const bad = await book((wb) => {
      const ws = wb.addWorksheet("KHACH_HANG");
      ws.addRow(["Mã KH", "Địa chỉ", "dia_chi"]);
      ws.addRow(["A", "B", "C"]);
    });
    const s = await readPartnerSheet(bad, "KHACH_HANG");
    expect(s.errors).toEqual([
      'Cột "Địa chỉ" xuất hiện 2 lần ở dòng tiêu đề.',
      'Thiếu cột bắt buộc "Tên công ty (in hoa)".',
    ]);
  });

  it("the empty template reads with every customer column and no data rows", async () => {
    const s = await readPartnerSheet(await partnerTemplateBuffer(), "KHACH_HANG");
    expect(s.fields).toHaveLength(16);
    expect(s.unknownHeaders).toEqual([]);
    expect(s.errors).toEqual(["Sheet KHACH_HANG chưa có dòng dữ liệu nào."]);
  });

  it("reads the supplier sheet: Mã NCC is the code, relation columns are kept as text", async () => {
    const buf = await book((wb) => {
      const ws = wb.addWorksheet("NHA_CUNG_CAP");
      ws.addRow(["Mã NCC", "Tên công ty (in hoa)", "Cho TP thuê", "Thuê của TP", "Mua bán"]);
      ws.addRow(["NCC0088", "CÔNG TY NCC", "Có", "", "Không"]);
    });
    const s = await readPartnerSheet(buf, "NHA_CUNG_CAP");
    expect(s.errors).toEqual([]);
    expect(s.fields).toEqual(["code", "name", "rents_to_tp", "rents_from_tp", "trades_with_tp"]);
    expect(s.rows[0].values).toEqual({
      code: "NCC0088",
      name: "CÔNG TY NCC",
      rents_to_tp: "Có",
      rents_from_tp: "",
      trades_with_tp: "Không",
    });
  });

  it("a file that is not xlsx is a file error", async () => {
    const s = await readPartnerSheet(Buffer.from("not a workbook"), "KHACH_HANG");
    expect(s.errors[0]).toContain("Không đọc được file");
  });
});
