import ExcelJS from "exceljs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { loadTemplateWorkbook } from "./hstt-template";
import { formulaTokens, pruneDefinedNames, sheetRefs } from "./xlsx-defined-names";

const book = (names: string) =>
  `<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets><definedNames>${names}</definedNames><calcPr/></workbook>`;
const def = (name: string, value: string, extra = "") => `<definedName name="${name}"${extra}>${value}</definedName>`;

describe("formulaTokens", () => {
  it("leaves out string literals and quoted sheet names", () => {
    expect(formulaTokens(`SUM(DonGia)*'Bảng giá'!B2&amp;"TongTien"`)).toEqual(["sum", "dongia", "b2"]);
  });
});

describe("sheetRefs", () => {
  it("reads quoted and plain sheet references", () => {
    expect(sheetRefs("&apos;Bảng giá&apos;!$B$2+TT!B6+'It''s'!A1")).toEqual(["bảng giá", "tt", "it's"]);
    expect(sheetRefs("$S$1")).toEqual([]);
  });
});

describe("pruneDefinedNames", () => {
  it("keeps print settings and names used by formulas, drops the rest", () => {
    const xml = book(
      def("_xlnm.Print_Area", "'A'!$A$1:$K$40", ' localSheetId="0"') +
        def("DonGia", "'A'!$C$5") +
        def("인원증감", "$G$32:$BSC$2001") +
        def("_____tu4", "$S$1"),
    );
    const r = pruneDefinedNames(xml, ['<sheetData><row r="1"><c r="A1"><f>dongia*2</f></c></row></sheetData>']);
    expect(r).toMatchObject({ kept: 2, removed: 2 });
    expect(r.xml).toContain("_xlnm.Print_Area");
    expect(r.xml).toContain('name="DonGia"');
    expect(r.xml).not.toContain("인원증감");
    expect(r.xml).not.toContain("tu4");
  });

  it("keeps a name another kept name refers to, and names in data validations", () => {
    const xml = book(def("Tong", "Gia*SoLuong") + def("Gia", "$B$1") + def("SoLuong", "$C$1") + def("DanhSach", "$D$1:$D$9"));
    const sheet = '<dataValidations><dataValidation><formula1>DanhSach</formula1></dataValidation></dataValidations><f>Tong</f>';
    expect(pruneDefinedNames(xml, [sheet])).toMatchObject({ kept: 4, removed: 0 });
  });

  it("drops names pointing at a sheet the workbook no longer has (a renamed sheet's filter)", () => {
    const xml = book(
      def("_xlnm._FilterDatabase", "&apos;KL T10.26&apos;!$A$9:$H$33", ' localSheetId="0" hidden="1"') +
        def("_xlnm.Print_Area", "'A'!$A$1:$K$40", ' localSheetId="0"'),
    );
    const r = pruneDefinedNames(xml, []);
    expect(r).toMatchObject({ kept: 1, removed: 1 });
    expect(r.xml).not.toContain("KL T10.26");
  });

  it("removes the container when no name is left, and leaves a clean file untouched", () => {
    const r = pruneDefinedNames(book(def("junk", "$A:$XFD")), ["<f>1+1</f>"]);
    expect(r.removed).toBe(1);
    expect(r.xml).toBe("<workbook><sheets><sheet name=\"A\" sheetId=\"1\" r:id=\"rId1\"/></sheets><calcPr/></workbook>");
    const clean = book(def("_xlnm.Print_Titles", "'A'!$1:$3"));
    expect(pruneDefinedNames(clean, []).xml).toBe(clean);
  });
});

describe("loadTemplateWorkbook", () => {
  it("loads a workbook whose leftover names cover whole sheets (Thacons: out of memory before)", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("A");
    ws.getCell("B1").value = 7;
    ws.getCell("A1").value = { formula: "Gia*2" };
    wb.definedNames.add("A!$B$1", "Gia");
    const zip = await JSZip.loadAsync(Buffer.from(await wb.xlsx.writeBuffer()));
    const xml = await zip.file("xl/workbook.xml")!.async("string");
    // 6 names of 17 billion cells each: ExcelJS would build every cell.
    const junk = ["a", "b", "c", "d", "e", "f"].map((n) => def(`junk_${n}`, "'A'!$A$1:$XFD$1048576")).join("");
    zip.file("xl/workbook.xml", xml.replace("</definedNames>", `${junk}</definedNames>`));
    const buf = await zip.generateAsync({ type: "nodebuffer" });

    const loaded = await loadTemplateWorkbook(buf);
    expect(loaded.definedNames.model.map((n) => n.name)).toEqual(["Gia"]);
    expect(loaded.getWorksheet("A")!.getCell("A1").formula).toBe("Gia*2");
  });
});
