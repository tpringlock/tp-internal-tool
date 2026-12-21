/**
 * A6 P3: a sheet:theo-lo laid out like Thacons' "3-Xacdinh GT KLHT" (columns
 * B–P), filled with kỳ 02 (26/09→25/10/2026) must print the hand-made totals:
 * contract value 66.422.400, before tax 15.140.620 / 22.741.300 / 37.881.920,
 * after tax 16.351.870 (HĐ 303) / 24.560.604 / 40.912.474.
 */
import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";
import { HsttLotsMissingError, buildHstt, type HsttInput, type HsttLots } from "./hstt-export";
import { validateTemplate } from "./hstt-template";
import { lotTable } from "./lots";
import type { RentItemResult, RentLine } from "./types";

vi.setConfig({ testTimeout: 30_000 });

const standard = readFileSync(new URL("../../docs/hstt/hstt-template.xlsx", import.meta.url));
const t09 = JSON.parse(
  readFileSync(new URL("./__fixtures__/hstt-t09-2026-vietpanel.json", import.meta.url), "utf8"),
) as HsttInput;

const line = (over: Partial<RentLine>): RentLine => ({
  kind: "phat-sinh", date: "2026-08-30", endDate: "2026-09-25", openingQty: null, qty: 0, days: 0,
  excludedDays: 0, unitPrice: 0, amount: 0, ref: "", explain: "", ...over,
});
const item = (name: string, unitPrice: number, lines: RentLine[]): RentItemResult => ({
  name, unit: "Cây", unitPrice, lines,
  closingQty: lines.reduce((s, l) => s + l.qty, 0), amount: lines.reduce((s, l) => s + l.amount, 0),
});
// name, price, contract qty, delivered 29/08, delivered 07/10
const ITEMS: [string, number, number, number, number][] = [
  ["Cây chống 2,5m", 195, 1530, 260, 650],
  ["Cây chống 2,0m", 185, 2610, 200, 400],
  ["Cây chống 1,5m", 128, 2040, 700, 0],
  ["Cây chống 1,0m", 109, 40, 40, 0],
  ["Giằng 1,2m", 81, 11600, 2000, 2000],
  ["Giằng 0,6m", 67, 3400, 200, 0],
];
const ky1 = ITEMS.map(([n, p, , q]) =>
  item(n, p, [line({ qty: q, days: 27, unitPrice: p, amount: q * 27 * p, ref: "TC-TL-01", voucherDate: "2026-08-29" })]),
);
const ky2 = ITEMS.map(([n, p, , q, d]) =>
  item(n, p, [
    line({ kind: "ton-dau-ky", date: "2026-09-26", endDate: "2026-10-25", openingQty: q, qty: q, days: 30, unitPrice: p, amount: q * 30 * p }),
    ...(d ? [line({ date: "2026-10-08", endDate: "2026-10-25", qty: d, days: 18, unitPrice: p, amount: d * 18 * p, ref: "TC-TL-02", voucherDate: "2026-10-07" })] : []),
  ]),
);
const LOTS: HsttLots = {
  table: lotTable([{ month: "2026-09", from: "2026-08-26", items: ky1 }], { month: "2026-10", from: "2026-09-26", items: ky2 }),
  contractQty: Object.fromEntries(ITEMS.map(([n, , q]) => [n, q])),
  contractRentDays: 30,
};
const INPUT: HsttInput = {
  ...t09,
  month: "2026-10",
  period: { from: "2026-09-26", to: "2026-10-25" },
  items: ky2,
  deductions: [],
  transport: [
    { name: "Xe thùng 15 tấn", unit: "Chuyến", unitPrice: 5_500_000, trips: 1, cumulativeTrips: 2, chargeMode: "now", note: "" },
  ],
  contract: { ...t09.contract, vatPercent: 8 },
  cumulative: { periodNo: 2, previous: { beforeTax: 15_140_620, afterTax: 16_351_870 } },
  lots: LOTS,
};

/** The standard template plus a Thacons-like lot sheet. */
async function template(totals = true): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(standard as unknown as ArrayBuffer);
  const ws = wb.addWorksheet("3-Xacdinh GT KLHT");
  ws.getCell("Z1").value = "sheet:theo-lo";
  ws.getCell("A1").value = "Kỳ thanh toán: {{ky.so}}";
  const rows: [string, Record<string, string>][] = [
    ["section:thiet-bi", { A: "I", B: "Thuê giáo Ringlock" }],
    ["lo:mat-hang", { A: "{{tb.stt}}", B: "{{tb.ten}}", C: "{{tb.dvt}}", D: "{{hd.so_luong}}", E: "{{hd.so_ngay}}", L: "{{tb.don_gia}}", M: "{{hd.gia_tri}}", N: "{{mh.tien_truoc}}", O: "{{mh.tien_ky_nay}}", P: "{{mh.tien_luy_ke}}" }],
    ["lo:dong", { B: "{{lo.ten}}", F: "{{lo.sl_truoc}}", G: "{{lo.ngay_truoc}}", H: "{{lo.sl_ky_nay}}", I: "{{lo.ngay_ky_nay}}", J: "{{lo.sl_luy_ke}}", K: "{{lo.ngay_luy_ke}}", N: "{{lo.tien_truoc}}", O: "{{lo.tien_ky_nay}}", P: "{{lo.tien_luy_ke}}", Q: "{{lo.ghi_chu}}" }],
    ["section:van-chuyen", { A: "II", B: "Vận chuyển" }],
    ["lo:van-chuyen", { B: "{{vc.ten}}", C: "{{vc.dvt}}", F: "{{vc.chuyen_truoc}}", H: "{{vc.chuyen}}", J: "{{vc.chuyen_luy_ke}}", L: "{{vc.don_gia}}", N: "{{vc.tien_truoc}}", O: "{{vc.thanh_tien}}", P: "{{vc.tien_luy_ke}}" }],
    ...(totals
      ? ([
          ["total:truoc-thue", { B: "Tổng trước thuế" }],
          ["total:vat", { B: "Thuế VAT 8%" }],
          ["total:sau-thue", { B: "Tổng sau thuế" }],
        ] as [string, Record<string, string>][])
      : []),
  ];
  rows.forEach(([m, cells], i) => {
    const r = 10 + i;
    ws.getCell(`Z${r}`).value = m;
    for (const [c, v] of Object.entries(cells)) ws.getCell(`${c}${r}`).value = v;
  });
  ws.getCell(`B${10 + rows.length + 1}`).value = "ĐẠI DIỆN BÊN A";
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}
const result = (v: ExcelJS.CellValue): unknown =>
  v && typeof v === "object" && "result" in v ? (v as ExcelJS.CellFormulaValue).result : v;

async function filled(tpl: Buffer, input = INPUT) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildHstt(input, tpl)).buffer as unknown as ArrayBuffer);
  return wb.getWorksheet("3-Xacdinh GT KLHT")!;
}
const rowOf = (ws: ExcelJS.Worksheet, col: string, text: string) => {
  for (let r = 1; r <= ws.rowCount; r++) if (ws.getCell(`${col}${r}`).value === text) return r;
  throw new Error(`no row "${text}"`);
};

describe("sheet:theo-lo (A6 P3)", () => {
  it("passes the template check (several lot sheets allowed)", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await template()) as unknown as ArrayBuffer);
    const copy = wb.addWorksheet("4-Tonghop KLHT");
    const src = wb.getWorksheet("3-Xacdinh GT KLHT")!;
    src.eachRow((row, r) => row.eachCell((cell) => (copy.getCell(`${cell.address.replace(/\d+/, "")}${r}`).value = cell.value)));
    for (const r of [15, 16, 17]) for (const c of ["B", "Z"]) copy.getCell(`${c}${r}`).value = null;
    const report = await validateTemplate(Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer));
    expect(report.errors).toEqual([]);
    expect(report.sheets.filter((s) => s.role === "theo-lo").map((s) => s.name)).toEqual(["3-Xacdinh GT KLHT", "4-Tonghop KLHT"]);
  });

  it("prints the Thacons kỳ 02 lots and the hand-made totals", async () => {
    const ws = await filled(await template());
    const r1 = rowOf(ws, "B", "Cây chống 2,5m");
    expect([1, 2, 3, 4].map((i) => ws.getCell(`B${r1 + i}`).value)).toEqual([
      "- Lô giao 29/08 (TC-TL-01)", "- Lô giao 07/10 (TC-TL-02)", "Cây chống 2,0m", "- Lô giao 29/08 (TC-TL-01)",
    ]);
    const lot = r1 + 1;
    expect(["F", "G", "H", "I", "J", "K", "N", "O", "P"].map((c) => ws.getCell(`${c}${lot}`).value)).toEqual([
      260, 27, 260, 30, 260, 57, 1_368_900, 1_521_000, 2_889_900,
    ]);
    expect(["D", "E", "L", "M"].map((c) => ws.getCell(`${c}${r1}`).value)).toEqual([1530, 30, 195, 8_950_500]);
    expect(ws.getCell(`O${r1}`).value).toEqual({ formula: `SUBTOTAL(9,O${r1 + 1}:O${r1 + 2})`, result: 3_802_500 });

    const tr = rowOf(ws, "B", "Xe thùng 15 tấn");
    expect(["F", "H", "J", "N", "O", "P"].map((c) => result(ws.getCell(`${c}${tr}`).value))).toEqual([
      1, 1, 2, 5_500_000, 5_500_000, 11_000_000,
    ]);
    const before = rowOf(ws, "B", "Tổng trước thuế");
    const after = before + 2;
    expect(["M", "N", "O", "P"].map((c) => result(ws.getCell(`${c}${before}`).value))).toEqual([
      66_422_400, 15_140_620, 22_741_300, 37_881_920,
    ]);
    expect(["N", "O", "P"].map((c) => result(ws.getCell(`${c}${after}`).value))).toEqual([16_351_870, 24_560_604, 40_912_474]);
    expect(ws.getCell("A1").value).toBe("Kỳ thanh toán: 02");
    expect(ws.getCell(`B${after + 2}`).value).toBe("ĐẠI DIỆN BÊN A");
  });

  it("repeats a column placeholder used twice on a row; lot rows get the unit", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await template(false)) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("3-Xacdinh GT KLHT")!;
    // Thacons' quantity sheet prints the "thực hiện" columns again as "đề nghị thanh toán".
    ws.getCell("C12").value = "{{tb.dvt}}";
    ws.getCell("R12").value = "{{lo.sl_truoc}}";
    ws.getCell("S12").value = "{{lo.sl_luy_ke}}";
    ws.getCell("R14").value = "{{vc.chuyen}}";
    const tpl = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    expect((await validateTemplate(tpl)).errors).toEqual([]);
    const out = await filled(tpl);
    const lot = rowOf(out, "B", "Cây chống 2,5m") + 1;
    expect(["C", "F", "R", "J", "S"].map((c) => out.getCell(`${c}${lot}`).value)).toEqual(["Cây", 260, 260, 260, 260]);
    expect(out.getCell(`R${lot + 1}`).value).toBeNull();
    const tr = rowOf(out, "B", "Xe thùng 15 tấn");
    expect([out.getCell(`H${tr}`).value, out.getCell(`R${tr}`).value]).toEqual([1, 1]);
  });

  it("a quantity table without totals; refused when the lots are not loaded", async () => {
    const ws = await filled(await template(false));
    expect(() => rowOf(ws, "B", "Tổng trước thuế")).toThrow();
    const err = await buildHstt({ ...INPUT, lots: null }, await template()).catch((e) => e);
    expect(err).toBeInstanceOf(HsttLotsMissingError);
    // A custom date range drops the lot sheet.
    const range = await buildHstt({ ...INPUT, month: null, lots: null, cumulative: null }, await template());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(range.buffer as unknown as ArrayBuffer);
    expect(wb.getWorksheet("3-Xacdinh GT KLHT")).toBeUndefined();
  });

  it("fills earlier trips when lũy kế is empty, wraps long notes, forgets the sample's formula results", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await template()) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("3-Xacdinh GT KLHT")!;
    ws.getCell("A2").value = { formula: "TT!B9", result: "02" }; // the sample period, saved by Excel
    ws.getCell("Q14").value = "{{vc.ghi_chu}}";
    ws.getCell("Q14").alignment = { wrapText: true };
    ws.getColumn("Q").width = 12;
    const tpl = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    const note = "Xe thùng 15 tấn vận chuyển hàng ngày 29/8/2026";
    const transport = [{ ...INPUT.transport[0], cumulativeTrips: null, previousTrips: 1, note }];
    const out = await filled(tpl, { ...INPUT, transport });
    const tr = rowOf(out, "B", "Xe thùng 15 tấn");
    expect(["F", "H", "J", "N", "O", "P"].map((c) => result(out.getCell(`${c}${tr}`).value))).toEqual([
      1, 1, 2, 5_500_000, 5_500_000, 11_000_000,
    ]);
    expect(out.getCell(`Q${tr}`).value).toBe(note);
    expect(out.getRow(tr).height).toBeGreaterThanOrEqual(45);
    expect(out.getCell("A2").value).toEqual({ formula: "TT!B9" });
  });
});
