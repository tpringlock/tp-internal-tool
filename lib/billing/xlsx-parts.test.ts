import ExcelJS from "exceljs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { tidyGeneratedFile } from "./hstt-template";
import { absolutePrintAreas, hasDefaultCustomHeight, sheetPaths, withoutDefaultCustomHeight } from "./xlsx-parts";

describe("sheetPaths", () => {
  it("pairs each sheet with its part through the relationships", () => {
    const book = `<workbook><sheets><sheet name="Bìa &amp; TT" sheetId="1" r:id="rId2"/><sheet name="DNTT" sheetId="2" r:id="rId1"/></sheets></workbook>`;
    const rels = `<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet2.xml"/><Relationship Id="rId2" Type="x" Target="/xl/worksheets/sheet1.xml"/></Relationships>`;
    expect(sheetPaths(book, rels)).toEqual([
      { name: "Bìa & TT", path: "xl/worksheets/sheet1.xml" },
      { name: "DNTT", path: "xl/worksheets/sheet2.xml" },
    ]);
  });
});

describe("default row height flag", () => {
  it("reads and drops customHeight on sheetFormatPr only", () => {
    const xml = `<worksheet><sheetFormatPr defaultRowHeight="15.75" customHeight="1"/><row r="1" ht="30" customHeight="1"/></worksheet>`;
    expect(hasDefaultCustomHeight(xml)).toBe(true);
    const out = withoutDefaultCustomHeight(xml);
    expect(out).toBe(`<worksheet><sheetFormatPr defaultRowHeight="15.75"/><row r="1" ht="30" customHeight="1"/></worksheet>`);
    expect(hasDefaultCustomHeight(out)).toBe(false);
  });
});

describe("absolutePrintAreas", () => {
  it("makes print-area rows absolute and leaves other names alone", () => {
    const xml =
      `<definedName name="_xlnm.Print_Area" localSheetId="1">&apos;00-Bia (TT)&apos;!$A1:$J42</definedName>` +
      `<definedName name="_xlnm.Print_Titles" localSheetId="1">&apos;A&apos;!$12:$16</definedName>` +
      `<definedName name="Gia">A!$B1</definedName>`;
    expect(absolutePrintAreas(xml)).toBe(
      `<definedName name="_xlnm.Print_Area" localSheetId="1">&apos;00-Bia (TT)&apos;!$A$1:$J$42</definedName>` +
        `<definedName name="_xlnm.Print_Titles" localSheetId="1">&apos;A&apos;!$12:$16</definedName>` +
        `<definedName name="Gia">A!$B1</definedName>`,
    );
  });
});

describe("tidyGeneratedFile", () => {
  async function xlsx(sheets: string[], printArea?: string): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    for (const name of sheets) {
      const ws = wb.addWorksheet(name, { properties: { defaultRowHeight: 15.75 } });
      ws.getCell("A1").value = name;
      if (printArea) ws.pageSetup.printArea = printArea;
    }
    return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  }
  const part = async (buf: Buffer, path: string) => (await JSZip.loadAsync(buf)).file(path)!.async("string");

  it("gives auto-fitting sheets back their row auto-fit and fixes print areas", async () => {
    // A template written by Excel: no customHeight on the sheet defaults.
    const template = await JSZip.loadAsync(await xlsx(["TT", "Bìa"]));
    for (const p of ["xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]) {
      template.file(p, withoutDefaultCustomHeight(await template.file(p)!.async("string")));
    }
    const tpl = await template.generateAsync({ type: "nodebuffer" });
    const generated = await xlsx(["TT", "Bìa"], "A1:J42");
    expect(hasDefaultCustomHeight(await part(generated, "xl/worksheets/sheet1.xml"))).toBe(true);

    const out = await tidyGeneratedFile(generated, tpl);
    expect(hasDefaultCustomHeight(await part(out, "xl/worksheets/sheet1.xml"))).toBe(false);
    expect(hasDefaultCustomHeight(await part(out, "xl/worksheets/sheet2.xml"))).toBe(false);
    expect(await part(out, "xl/workbook.xml")).toContain("!$A$1:$J$42");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(out as unknown as ArrayBuffer);
    expect(wb.getWorksheet("Bìa")!.getCell("A1").value).toBe("Bìa");
  });

  it("keeps a sheet whose template fixed its row height, and returns an untouched file as is", async () => {
    const generated = await xlsx(["TT"]);
    const out = await tidyGeneratedFile(generated, await xlsx(["TT"]));
    expect(out).toBe(generated);
  });
});
