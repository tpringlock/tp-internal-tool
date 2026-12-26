import { describe, expect, it, vi } from "vitest";
import { computeRentFromLedger } from "./engine";
import { buildFakeMisaMonth, fakeMisaBuffer, type FakeMovement, type FakeWarehouse } from "./fake-misa";
import { applyVoucherDates, computeRentWithDates, MAX_DATE_LAG_DAYS, overrideLabel, type VoucherOverride } from "./ledger-dates";
import { mergeLedgers } from "./merge-ledgers";
import { lagMonths } from "./month-files";
import { parseMisaLedger } from "./misa-parser";
import type { ContractConfig, Ledger } from "./types";

vi.setConfig({ testTimeout: 30_000 });

const KHO = "TEST-KHO-09";
const PERIOD = { from: "2026-10-26", to: "2026-11-25" }; // 31 days
const contract: ContractConfig = {
  id: "test-09",
  customerName: "TEST",
  projectName: "TEST",
  contractNo: "TEST",
  misaKho: KHO,
  items: [{ name: "Giáo (TEST)", unit: "cây", unitPrice: 100, maHang: ["TVT-001"] }],
  excludedMaHang: [],
};

/** Oct + Nov + Dec files of one item (10 on site from before October) plus `movements`, parsed and merged. */
async function ledgerWith(movements: FakeMovement[]): Promise<Ledger> {
  const wh: FakeWarehouse[] = [
    { kho: KHO, name: "TEST", items: [{ maHang: "TVT-001", tenHang: "Giáo (TEST)", dvt: "cây", opening: 10, movements }] },
  ];
  const files = await Promise.all(
    ["2026-10", "2026-11", "2026-12"].map(async (m) => parseMisaLedger(await fakeMisaBuffer(buildFakeMisaMonth(m, wh)))),
  );
  return mergeLedgers(files);
}

describe("misa-parser: Ngày chứng từ", () => {
  it("reads the document date next to the posting date", async () => {
    const ledger = await ledgerWith([{ date: "2026-12-03", docDate: "2026-11-24", soCt: "G9", nhap: 10 }]);
    expect(ledger.movements.map((m) => [m.soCt, m.date, m.docDate])).toEqual([["G9", "2026-12-03", "2026-11-24"]]);
    expect(ledger.warnings).toEqual([]);
  });

  it("falls back to the posting date, with one warning, when the column is missing", async () => {
    const file = buildFakeMisaMonth("2026-11", [
      { kho: KHO, name: "TEST", items: [{ maHang: "TVT-001", tenHang: "X", dvt: "cây", opening: 0, movements: [{ date: "2026-11-03", soCt: "G1", nhap: 1 }] }] },
    ]);
    const ws = file.workbook.worksheets[0];
    ws.getCell(4, 4).value = "Cột khác";
    ws.getCell(5, 4).value = "Cột khác";
    const ledger = await parseMisaLedger(await fakeMisaBuffer(file));
    expect(ledger.movements[0]).toMatchObject({ date: "2026-11-03", docDate: "2026-11-03" });
    expect(ledger.warnings).toEqual(['File không có cột "Ngày chứng từ": dùng Ngày hạch toán thay cho ngày chứng từ.']);
  });
});

describe("applyVoucherDates / computeRentWithDates", () => {
  it("bills a voucher posted in the next month on its document date (A7)", async () => {
    const ledger = await ledgerWith([{ date: "2026-12-03", docDate: "2026-11-24", soCt: "G9", nhap: 10 }]);
    // Posting date: G9 is after the period, only the 10 already on site count.
    expect(computeRentWithDates(ledger, contract, PERIOD, { basis: "posting" }).totalAmount).toBe(10 * 31 * 100);
    const r = computeRentWithDates(ledger, contract, PERIOD, { basis: "document" });
    // + 10 × 2 days (24/11, 25/11).
    expect(r.totalAmount).toBe(10 * 31 * 100 + 10 * 2 * 100);
    const line = r.items[0].lines.find((l) => l.ref === "G9")!;
    expect(line).toMatchObject({ date: "2026-11-24", postingDate: "2026-12-03", days: 2 });
    expect(line.manualDate).toBeUndefined();
  });

  it("moves a voucher dated before the period into the opening stock", async () => {
    const ledger = await ledgerWith([{ date: "2026-10-27", docDate: "2026-10-20", soCt: "G8", nhap: 5 }]);
    expect(computeRentWithDates(ledger, contract, PERIOD, { basis: "posting" }).totalAmount).toBe(10 * 31 * 100 + 5 * 30 * 100);
    const r = computeRentWithDates(ledger, contract, PERIOD, { basis: "document" });
    expect(r.totalAmount).toBe(15 * 31 * 100);
    expect(r.items[0].lines.map((l) => l.kind)).toEqual(["ton-dau-ky"]);
  });

  it(`warns when the two dates are more than ${MAX_DATE_LAG_DAYS} days apart`, async () => {
    const ledger = await ledgerWith([
      { date: "2026-11-20", docDate: "2026-11-01", soCt: "G7", nhap: 1 },
      { date: "2026-11-15", docDate: "2026-11-01", soCt: "G6", nhap: 1 },
    ]);
    const r = computeRentWithDates(ledger, contract, PERIOD, { basis: "document" });
    expect(r.warnings.filter((w) => w.includes("quá 14 ngày"))).toEqual([
      "Phiếu G7: ngày chứng từ 01/11/2026 cách ngày hạch toán 20/11/2026 19 ngày (quá 14 ngày), kiểm tra lại ngày trên MISA.",
    ]);
    // Not a warning when billing by posting date.
    expect(computeRentWithDates(ledger, contract, PERIOD, { basis: "posting" }).warnings.some((w) => w.includes("quá 14"))).toBe(false);
  });

  it("applies a manual date (A2): return billed through 22/11 instead of 24/11", async () => {
    const ledger = await ledgerWith([{ date: "2026-11-25", soCt: "T1", xuat: 4 }]);
    const ov: VoucherOverride = { so_ct: "T1", original_date: "2026-11-25", new_date: "2026-11-23", direction: "tra", note: "Khách xin tính đến 22/11" };
    expect(overrideLabel(ov)).toBe("tính đến hết 22/11/2026");
    const plain = computeRentWithDates(ledger, contract, PERIOD, { basis: "document" });
    expect(plain.totalAmount).toBe(10 * 31 * 100 - 4 * 1 * 100);
    const r = computeRentWithDates(ledger, contract, PERIOD, { basis: "document", overrides: [ov] });
    expect(r.totalAmount).toBe(10 * 31 * 100 - 4 * 3 * 100);
    const line = r.items[0].lines.find((l) => l.ref === "T1")!;
    expect(line).toMatchObject({
      date: "2026-11-23",
      days: 3,
      manualDate: { originalDate: "2026-11-25", direction: "tra", note: "Khách xin tính đến 22/11" },
    });
    expect(line.voucherDate).toBe("2026-11-25");
    expect(line.postingDate).toBeUndefined(); // same as the voucher date
    expect(line.explain).toContain("(sửa tay: tính đến hết 22/11/2026)");
  });

  it("only re-dates the contract's warehouse, and reports overrides it can't find", async () => {
    const ledger = await ledgerWith([{ date: "2026-11-25", soCt: "T1", xuat: 4 }]);
    const t1: VoucherOverride = { so_ct: "T1", original_date: "2026-11-25", new_date: "2026-11-23", direction: "tra", note: "n" };
    const stale: VoucherOverride = { so_ct: "XX", original_date: "2026-11-10", new_date: "2026-11-12", direction: "giao", note: "n" };
    // Another contract's warehouse: T1 of this warehouse is not touched.
    const other = applyVoucherDates(ledger, { basis: "document", overrides: [t1], kho: "KHO-KHAC" });
    expect(other.adjustments).toEqual([]);
    expect(other.ledger.movements[0].date).toBe("2026-11-25");
    const mine = applyVoucherDates(ledger, { basis: "document", overrides: [stale], kho: KHO });
    expect(mine.warnings).toEqual([
      "Phiếu XX ngày 10/11/2026 có ngày sửa tay nhưng không còn trong file MISA, ngày sửa tay không được áp dụng.",
    ]);
  });

  it("is exactly the engine when billing by posting date without overrides (old calculations)", async () => {
    const ledger = await ledgerWith([
      { date: "2026-11-03", docDate: "2026-11-01", soCt: "G1", nhap: 7 },
      { date: "2026-11-18", soCt: "T1", xuat: 2 },
    ]);
    expect(computeRentWithDates(ledger, contract, PERIOD, { basis: "posting" })).toEqual(computeRentFromLedger(ledger, contract, PERIOD));
  });
});

describe("codes without a price row", () => {
  /** TVT-001 (priced) and TVT-002 (delivered on `date`, no price row). */
  async function ledgerWithUnpriced(m: FakeMovement): Promise<Ledger> {
    const wh: FakeWarehouse[] = [
      {
        kho: KHO,
        name: "TEST",
        items: [
          { maHang: "TVT-001", tenHang: "Giáo (TEST)", dvt: "cây", opening: 10, movements: [] },
          { maHang: "TVT-002", tenHang: "Kích (TEST)", dvt: "cái", opening: 0, movements: [m] },
        ],
      },
    ];
    const files = await Promise.all(
      ["2026-10", "2026-11", "2026-12"].map(async (mo) => parseMisaLedger(await fakeMisaBuffer(buildFakeMisaMonth(mo, wh)))),
    );
    return mergeLedgers(files);
  }

  it("bills them at 0đ and says so, instead of stopping", async () => {
    const ledger = await ledgerWithUnpriced({ date: "2026-11-05", soCt: "G1", nhap: 7 });
    const r = computeRentWithDates(ledger, contract, PERIOD, { basis: "document" });
    expect(r.totalAmount).toBe(10 * 31 * 100);
    expect(r.items.map((i) => i.name)).toEqual(["Giáo (TEST)"]);
    expect(r.unpricedCodes).toEqual([{ maHang: "TVT-002", tenHang: "Kích (TEST)" }]);
    expect(r.warnings[0]).toBe("1 mã chưa có đơn giá, đang tính 0đ: TVT-002 (Kích (TEST)). Thêm đơn giá rồi tính lại.");
    // The contract's own config is not touched.
    expect(contract.excludedMaHang).toEqual([]);
  });

  it("says nothing about a code with a deliberate 0đ row, or once it has a price", async () => {
    const ledger = await ledgerWithUnpriced({ date: "2026-11-05", soCt: "G1", nhap: 7 });
    const free = computeRentWithDates(ledger, { ...contract, excludedMaHang: ["TVT-002"] }, PERIOD, { basis: "document" });
    expect(free.unpricedCodes).toBeUndefined();
    expect(free.warnings).toEqual([]);
    const priced = { ...contract, items: [...contract.items, { name: "Kích (TEST)", unit: "cái", unitPrice: 50, maHang: ["TVT-002"] }] };
    const r = computeRentWithDates(ledger, priced, PERIOD, { basis: "document" });
    expect(r.unpricedCodes).toBeUndefined();
    expect(r.totalAmount).toBe(10 * 31 * 100 + 7 * 21 * 50);
  });

  it("goes by the billing date: posted after the period but dated in it", async () => {
    const ledger = await ledgerWithUnpriced({ date: "2026-12-03", docDate: "2026-11-24", soCt: "G9", nhap: 7 });
    expect(computeRentWithDates(ledger, contract, PERIOD, { basis: "document" }).unpricedCodes).toHaveLength(1);
    expect(computeRentWithDates(ledger, contract, PERIOD, { basis: "posting" }).unpricedCodes).toBeUndefined();
  });
});

describe("day rule of the contract (A3)", () => {
  const NEXT = { from: "2026-11-26", to: "2026-12-25" }; // 30 days
  const rules = (countDeliveryDay: boolean, countReturnDay: boolean) => ({ countDeliveryDay, countReturnDay });

  it.each([
    // delivery G1 03/11 × 7, return T1 18/11 × 2, 10 on site; period 26/10 → 25/11 (31 days)
    [true, false, 10 * 31 + 7 * 23 - 2 * 8],
    [false, false, 10 * 31 + 7 * 22 - 2 * 8],
    [true, true, 10 * 31 + 7 * 23 - 2 * 7],
    [false, true, 10 * 31 + 7 * 22 - 2 * 7],
  ])("delivery day %s, return day %s", async (delivery, ret, days) => {
    const ledger = await ledgerWith([
      { date: "2026-11-03", soCt: "G1", nhap: 7 },
      { date: "2026-11-18", soCt: "T1", xuat: 2 },
    ]);
    const r = computeRentWithDates(ledger, contract, PERIOD, { basis: "document", dayRules: rules(delivery, ret) });
    expect(r.totalAmount).toBe(days * 100);
    const [g1, t1] = ["G1", "T1"].map((ref) => r.items[0].lines.find((l) => l.ref === ref)!);
    expect(g1).toMatchObject(delivery ? { date: "2026-11-03" } : { date: "2026-11-04", voucherDate: "2026-11-03", dayRule: "next-day-delivery" });
    expect(t1).toMatchObject(ret ? { date: "2026-11-19", voucherDate: "2026-11-18", dayRule: "count-return-day" } : { date: "2026-11-18" });
    if (!delivery) expect(g1.explain).toContain("(không tính ngày giao)");
    if (ret) expect(t1.explain).toContain("(tính cả ngày trả)");
    if (delivery && !ret) {
      expect(r).toEqual(computeRentFromLedger(ledger, contract, PERIOD)); // the default is today's rule
    }
  });

  it("moves a delivery on the last day of the period into the next period, billed from its first day", async () => {
    const ledger = await ledgerWith([{ date: "2026-11-25", soCt: "G5", nhap: 3 }]);
    const noDelivery = rules(false, false);
    const nov = computeRentWithDates(ledger, contract, PERIOD, { basis: "document", dayRules: noDelivery });
    expect(nov.totalAmount).toBe(10 * 31 * 100);
    expect(nov.items[0].lines.some((l) => l.ref === "G5")).toBe(false);
    expect(nov.warnings).toContain(
      "Phiếu giao G5 ngày 25/11/2026 đúng ngày cuối kỳ: hợp đồng không tính ngày giao nên phiếu này tính tiền từ kỳ sau.",
    );
    const dec = computeRentWithDates(ledger, contract, NEXT, { basis: "document", dayRules: noDelivery });
    expect(dec.totalAmount).toBe(13 * 30 * 100);
    expect(dec.items[0].lines.find((l) => l.ref === "G5")).toMatchObject({ date: "2026-11-26", voucherDate: "2026-11-25", days: 30 });
    expect(dec.warnings).toContain(
      "Phiếu giao G5 ngày 25/11/2026 (cuối kỳ trước): hợp đồng không tính ngày giao nên phiếu này tính tiền từ ngày đầu kỳ này.",
    );
    // Over both periods, one day less than the default rule: exactly the delivery day.
    const byDefault = [PERIOD, NEXT].map((p) => computeRentWithDates(ledger, contract, p, { basis: "document" }).totalAmount);
    expect(nov.totalAmount + dec.totalAmount).toBe(byDefault[0] + byDefault[1] - 3 * 100);
  });

  it("bills a return on the last day of the period in full and deducts it from the next period", async () => {
    const ledger = await ledgerWith([{ date: "2026-11-25", soCt: "T5", xuat: 4 }]);
    const withReturn = rules(true, true);
    const nov = computeRentWithDates(ledger, contract, PERIOD, { basis: "document", dayRules: withReturn });
    expect(nov.totalAmount).toBe(10 * 31 * 100);
    expect(nov.warnings.some((w) => w.startsWith("Phiếu trả T5 ngày 25/11/2026 đúng ngày cuối kỳ"))).toBe(true);
    const dec = computeRentWithDates(ledger, contract, NEXT, { basis: "document", dayRules: withReturn });
    expect(dec.totalAmount).toBe(6 * 30 * 100);
    const byDefault = [PERIOD, NEXT].map((p) => computeRentWithDates(ledger, contract, p, { basis: "document" }).totalAmount);
    expect(nov.totalAmount + dec.totalAmount).toBe(byDefault[0] + byDefault[1] + 4 * 100);
  });

  it("never moves a voucher that has a manual date (A2 wins)", async () => {
    const ledger = await ledgerWith([{ date: "2026-11-03", soCt: "G1", nhap: 7 }]);
    const ov: VoucherOverride = { so_ct: "G1", original_date: "2026-11-03", new_date: "2026-11-05", direction: "giao", note: "n" };
    const r = computeRentWithDates(ledger, contract, PERIOD, { basis: "document", overrides: [ov], dayRules: rules(false, false) });
    const g1 = r.items[0].lines.find((l) => l.ref === "G1")!;
    expect(g1).toMatchObject({ date: "2026-11-05", voucherDate: "2026-11-03", days: 21 });
    expect(g1.dayRule).toBeUndefined();
    expect(g1.explain).not.toContain("không tính ngày giao");
  });

  it("only applies to the contract's warehouse", async () => {
    const ledger = await ledgerWith([{ date: "2026-11-03", soCt: "G1", nhap: 7 }]);
    const other = applyVoucherDates(ledger, { basis: "document", kho: "KHO-KHAC", dayRules: rules(false, false) });
    expect(other.ledger.movements[0].date).toBe("2026-11-03");
  });
});

describe("lagMonths", () => {
  it("lists the months next to the period a late voucher may be in", () => {
    expect(lagMonths(PERIOD, 14)).toEqual(["2026-12"]);
    expect(lagMonths({ from: "2026-11-05", to: "2026-11-25" }, 14)).toEqual(["2026-10", "2026-12"]);
    expect(lagMonths({ from: "2026-11-20", to: "2026-11-30" }, 14)).toEqual(["2026-12"]);
  });
});
