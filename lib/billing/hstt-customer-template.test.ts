/**
 * A6: customer templates. Column placeholders ({{tb.*}}, {{vc.*}}) place the
 * table data in the template's own columns; "sheet:chung" sheets and the
 * period number / cumulative placeholders cover the extra sheets of a
 * customer's file (Thacons). TEST templates are the standard one rearranged.
 */
import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";
import { HsttCumulativeMissingError, buildHstt, type HsttInput } from "./hstt-export";
import { readMarkers, validateTemplate, type TemplateReport } from "./hstt-template";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const standard = readFileSync(new URL("../../docs/hstt/hstt-template.xlsx", import.meta.url));
const t09 = JSON.parse(
  readFileSync(new URL("./__fixtures__/hstt-t09-2026-vietpanel.json", import.meta.url), "utf8"),
) as HsttInput;
const T09 = { equipment: 656_478_611, afterTax: 800_796_900 };

async function load(buf: Buffer | Uint8Array): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb;
}
async function variant(edit: (wb: ExcelJS.Workbook) => unknown): Promise<Buffer> {
  const wb = await load(standard);
  await edit(wb);
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}
const codes = (r: TemplateReport) => r.errors.map((i) => i.code);
const plain = (v: ExcelJS.CellValue): unknown =>
  v && typeof v === "object" && "result" in v ? (v as ExcelJS.CellFormulaValue).result : v;
const formula = (v: ExcelJS.CellValue): string | undefined =>
  v && typeof v === "object" && "formula" in v ? (v as ExcelJS.CellFormulaValue).formula : undefined;
const marker = (ws: ExcelJS.Worksheet, key: string) => readMarkers(ws).get(key)![0];

/** Clear columns A–K of a row and write `cells` ({ A: "{{tb.stt}}" }). */
function setRow(ws: ExcelJS.Worksheet, r: number, cells: Record<string, string>) {
  for (const col of "ABCDEFGHIJK") ws.getCell(`${col}${r}`).value = null;
  for (const [col, v] of Object.entries(cells)) ws.getCell(`${col}${r}`).value = v;
}

/**
 * Giá trị laid out like Đông Hòa's file: no opening-quantity column, the
 * amount in column I, notes in J. The totals rows are merged A:H (A:I in the
 * standard template) so column I stays free for the amounts.
 */
function dongHoaGiaTri(wb: ExcelJS.Workbook) {
  const ws = wb.getWorksheet("Giá trị")!;
  const line = {
    A: "{{tb.stt}}",
    B: "{{tb.ten}}",
    C: "{{tb.dvt}}",
    D: "{{tb.ngay_phieu}}",
    E: "{{tb.ngay_cuoi}}",
    F: "{{tb.so_ngay}}",
    G: "{{tb.sl}}",
    H: "{{tb.don_gia}}",
    I: "{{tb.thanh_tien}}",
    J: "{{tb.ghi_chu}}",
  };
  setRow(ws, marker(ws, "row:dong-dau"), line);
  setRow(ws, marker(ws, "row:dong-tiep"), { ...line, A: "", B: "" });
  setRow(ws, marker(ws, "row:cong"), { D: "Cộng", G: "{{tb.sl}}", I: "{{tb.thanh_tien}}" });
  const sec = marker(ws, "section:thiet-bi");
  ws.getCell(`I${sec}`).value = "{{tb.thanh_tien}}";
  setRow(ws, marker(ws, "row:van-chuyen"), {
    A: "{{vc.stt}}",
    B: "{{vc.ten}}",
    C: "{{vc.dvt}}",
    G: "{{vc.chuyen}}",
    H: "{{vc.don_gia}}",
    I: "{{vc.thanh_tien}}",
    J: "{{vc.ghi_chu}}",
  });
  for (const key of ["total:truoc-thue", "total:vat", "total:sau-thue"]) {
    const r = marker(ws, key);
    ws.unMergeCells(`A${r}:I${r}`);
    ws.mergeCells(`A${r}:H${r}`);
  }
}

describe("column placeholders (A6)", () => {
  it("TEST Đông Hòa layout passes the check", async () => {
    const r = await validateTemplate(await variant(dongHoaGiaTri));
    expect(r.errors).toEqual([]);
  });

  it("fills the data by the template's columns, same totals as the standard template", async () => {
    const tpl = await variant(dongHoaGiaTri);
    const res = await buildHstt(t09, tpl);
    expect(res.totals.equipment).toBe(T09.equipment);
    expect(res.totals.afterTax).toBe(T09.afterTax);

    const wb = await load(res.buffer);
    const ws = wb.getWorksheet("Giá trị")!;
    const first = t09.items[0];
    // First line of the first item, right under the section-I row (29).
    const r = 30;
    expect(ws.getCell(`A${r}`).value).toBe(1);
    expect(ws.getCell(`B${r}`).value).toBe(first.name);
    expect(plain(ws.getCell(`F${r}`).value)).toBe(first.lines[0].days);
    expect(formula(ws.getCell(`F${r}`).value)).toBe(`E${r}-D${r}+1${first.lines[0].excludedDays ? `-${first.lines[0].excludedDays}` : ""}`);
    expect(plain(ws.getCell(`G${r}`).value)).toBe(first.lines[0].qty);
    expect(ws.getCell(`H${r}`).value).toBe(first.lines[0].unitPrice);
    expect(formula(ws.getCell(`I${r}`).value)).toBe(`H${r}*F${r}*G${r}`);
    expect(plain(ws.getCell(`I${r}`).value)).toBe(first.lines[0].amount);
    // Its "Cộng" row sums column I of its lines.
    const cong = r + first.lines.length;
    expect(ws.getCell(`D${cong}`).value).toBe("Cộng");
    expect(formula(ws.getCell(`I${cong}`).value)).toBe(`SUBTOTAL(109,I${r}:I${cong - 1})`);
    expect(plain(ws.getCell(`I${cong}`).value)).toBe(first.amount);
    expect(plain(ws.getCell(`G${cong}`).value)).toBe(first.closingQty);
    // Column J holds the notes, not money.
    expect(typeof ws.getCell(`J${cong}`).value === "number").toBe(false);

    // Totals in column I; ĐNTT points to the after-tax cell in column I.
    let after = 0;
    ws.eachRow((row, n) => {
      if (String(row.getCell(1).value ?? "").startsWith("Tổng tiền thuê đã bao gồm")) after = n;
    });
    expect(plain(ws.getCell(`I${after}`).value)).toBe(T09.afterTax);
    const dntt = wb.getWorksheet("ĐNTT")!;
    let ref: string | undefined;
    dntt.eachRow((row) => row.eachCell((c) => {
      const f = formula(c.value);
      if (f?.includes("Giá trị")) ref = f;
    }));
    expect(ref).toBe(`'Giá trị'!I${after}`);
    // No placeholder left anywhere.
    for (const sheet of wb.worksheets) {
      sheet.eachRow((row) => row.eachCell((c) => expect(String(c.value ?? "")).not.toContain("{{tb.")));
    }
  });

  it("Khối lượng with movement type, voucher, received / returned and running quantity", async () => {
    const tpl = await variant((wb) => {
      const ws = wb.getWorksheet("Khối lượng")!;
      const line = {
        A: "{{tb.stt}}",
        B: "{{tb.ten}}",
        C: "{{tb.loai}}",
        D: "{{tb.so_phieu}}",
        E: "{{tb.sl_dau_ky}}",
        F: "{{tb.sl_tang}}",
        G: "{{tb.sl_giam}}",
        H: "{{tb.sl_cong_don}}",
        I: "{{tb.so_ngay}}",
      };
      setRow(ws, marker(ws, "row:dong-dau"), line);
      setRow(ws, marker(ws, "row:dong-tiep"), line);
      setRow(ws, marker(ws, "row:cong"), { B: "Cộng", E: "{{tb.sl_dau_ky}}", F: "{{tb.sl_tang}}", G: "{{tb.sl_giam}}", H: "{{tb.sl_cong_don}}", I: "{{tb.so_ngay}}" });
    });
    expect((await validateTemplate(tpl)).errors).toEqual([]);
    const res = await buildHstt(t09, tpl);
    const ws = (await load(res.buffer)).getWorksheet("Khối lượng")!;
    const start = 31;
    let r = start;
    for (const item of t09.items) {
      let running = 0;
      for (const l of item.lines) {
        running += l.qty;
        const opening = l.kind === "ton-dau-ky";
        expect(ws.getCell(`C${r}`).value).toBe(opening ? "Tồn đầu kỳ" : l.qty < 0 ? "Phát sinh giảm" : "Phát sinh tăng");
        expect(ws.getCell(`F${r}`).value ?? null).toBe(!opening && l.qty > 0 ? l.qty : null);
        expect(ws.getCell(`G${r}`).value ?? null).toBe(!opening && l.qty < 0 ? -l.qty : null);
        expect(ws.getCell(`H${r}`).value).toBe(running);
        r++;
      }
      expect(plain(ws.getCell(`H${r}`).value)).toBe(item.closingQty);
      expect(ws.getCell(`I${r}`).value).toBe(31); // days of the period 26/08–25/09
      r++;
    }
  });

  it("errors: placeholder off the table, not alone, wrong family, no line row, amounts in two columns, under a merge", async () => {
    const offTable = await validateTemplate(
      await variant((wb) => {
        wb.getWorksheet("Giá trị")!.getCell("B5").value = "{{tb.sl}}";
        wb.getWorksheet("ĐNTT")!.getCell("B5").value = "{{tb.sl}}";
      }),
    );
    expect(codes(offTable)).toEqual(["columnWrongRow", "columnWrongRow"]);

    const bad = await validateTemplate(
      await variant((wb) => {
        const ws = wb.getWorksheet("Khối lượng")!;
        ws.getCell(`B${marker(ws, "row:dong-tiep")}`).value = "Số lượng {{tb.sl}}";
        ws.getCell(`C${marker(ws, "row:dong-tiep")}`).value = "{{tb.dvt}}";
        ws.getCell(`B${marker(ws, "row:van-chuyen")}`).value = "{{tb.ten}}";
      }),
    );
    expect(codes(bad).sort()).toEqual(["columnMissingLine", "columnNotAlone", "columnWrongRow"]);

    const amounts = await validateTemplate(
      await variant((wb) => {
        const ws = wb.getWorksheet("Giá trị")!;
        setRow(ws, marker(ws, "row:dong-dau"), { B: "{{tb.ten}}", G: "{{tb.sl}}" });
      }),
    );
    expect(codes(amounts)).toEqual(["columnMissingAmount"]);

    const twoCols = await validateTemplate(
      await variant((wb) => {
        dongHoaGiaTri(wb);
        const ws = wb.getWorksheet("Giá trị")!;
        const r = marker(ws, "row:van-chuyen");
        ws.getCell(`I${r}`).value = null;
        ws.getCell(`K${r}`).value = "{{vc.thanh_tien}}";
      }),
    );
    expect(codes(twoCols)).toEqual(["columnAmountMismatch"]);

    // Standard totals rows are merged A:I: money in column I would be hidden.
    const merged = await validateTemplate(
      await variant((wb) => {
        dongHoaGiaTri(wb);
        const ws = wb.getWorksheet("Giá trị")!;
        const r = marker(ws, "total:vat");
        ws.unMergeCells(`A${r}:H${r}`);
        ws.mergeCells(`A${r}:I${r}`);
      }),
    );
    expect(codes(merged)).toEqual(["columnAmountMerged"]);
  });
});

/** A "sheet:chung" summary like Thacons' "Bảng tổng hợp giá trị đề nghị thanh toán". */
function summarySheet(wb: ExcelJS.Workbook) {
  const ws = wb.addWorksheet("Tổng hợp");
  ws.getCell("Z1").value = "sheet:chung";
  ws.getCell("A1").value = "Kỳ thanh toán: {{ky.so}} (từ ngày {{ky.tu_truoc}} đến ngày {{ky.den}})";
  ws.getCell("A2").value = "{{dat_coc.tong}}";
  ws.getCell("A3").value = "{{lk.truoc.sau_thue}}";
  ws.getCell("A4").value = "{{ky_nay.sau_thue}}";
  ws.getCell("A5").value = "{{lk.ky_nay.sau_thue}}";
  ws.getCell("A6").value = "{{lk.truoc.truoc_thue}}";
  ws.getCell("A7").value = "{{ky_nay.truoc_thue}}";
  ws.getCell("A8").value = "{{lk.ky_nay.truoc_thue}}";
  ws.getCell("A9").value = "{{ky_nay.vat}}";
  ws.getCell("A10").value = "{{khau_tru.tong}}";
  ws.getCell("A11").value = "{{b.ten_in_hoa}}";
}

const PREV = { beforeTax: 15_140_620, afterTax: 16_351_870 };

describe("common sheets and cumulative placeholders (A6)", () => {
  it("a sheet:chung sheet is checked, listed with its role and filled", async () => {
    const tpl = await variant(summarySheet);
    const report = await validateTemplate(tpl);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.sheets.at(-1)).toEqual({ name: "Tổng hợp", role: "chung" });

    const res = await buildHstt({ ...t09, cumulative: { periodNo: 2, previous: PREV } }, tpl);
    const wb = await load(res.buffer);
    const ws = wb.getWorksheet("Tổng hợp")!;
    expect(ws.getCell("A1").value).toBe("Kỳ thanh toán: 02 (từ ngày 25/08/2026 đến ngày 25/09/2026)");
    expect(ws.getCell("A2").value).toBe(t09.debt.advances.reduce((s, v) => s + v, 0));
    expect(ws.getCell("A3").value).toBe(PREV.afterTax);
    expect(plain(ws.getCell("A4").value)).toBe(T09.afterTax);
    expect(formula(ws.getCell("A4").value)).toMatch(/^'Giá trị'!J\d+$/);
    expect(plain(ws.getCell("A5").value)).toBe(PREV.afterTax + T09.afterTax);
    expect(formula(ws.getCell("A5").value)).toMatch(new RegExp(`^${PREV.afterTax}\\+'Giá trị'!J\\d+$`));
    expect(ws.getCell("A6").value).toBe(PREV.beforeTax);
    expect(plain(ws.getCell("A8").value)).toBe(PREV.beforeTax + res.totals.beforeTax);
    expect(plain(ws.getCell("A9").value)).toBe(res.totals.vat);
    expect(ws.getCell("A10").value).toBe(res.totals.deductions);
    expect(ws.getCell("A11").value).toBe(t09.company.ten_in_hoa);
    expect(ws.getCell("Z1").value).toBeNull();
    expect(ws.getColumn(26).hidden).toBe(true);
  });

  it("refuses a template printing cumulative values that are not known", async () => {
    const tpl = await variant(summarySheet);
    const err = await buildHstt({ ...t09, cumulative: null, cumulativeMissingMonth: "2026-08" }, tpl).catch((e) => e);
    expect(err).toBeInstanceOf(HsttCumulativeMissingError);
    expect((err as HsttCumulativeMissingError).missingMonth).toBe("2026-08");
    // A template without them does not need them.
    await expect(buildHstt({ ...t09, cumulative: null }, standard)).resolves.toBeTruthy();
  });

  it("a custom date range (A4) leaves the period number and cumulative values blank", async () => {
    const tpl = await variant(summarySheet);
    const res = await buildHstt({ ...t09, month: null, cumulative: null }, tpl);
    const ws = (await load(res.buffer)).getWorksheet("Tổng hợp")!;
    expect(ws.getCell("A1").value).toBe("Kỳ thanh toán:  (từ ngày 25/08/2026 đến ngày 25/09/2026)");
    // Blank (the range note may take the first empty row under the title).
    expect(typeof plain(ws.getCell("A3").value)).not.toBe("number");
    expect(typeof plain(ws.getCell("A5").value)).not.toBe("number");
    expect(plain(ws.getCell("A4").value)).toBe(T09.afterTax);
  });
});
