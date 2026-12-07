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
    expect(line.postingDate).toBe("2026-11-25");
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

describe("lagMonths", () => {
  it("lists the months next to the period a late voucher may be in", () => {
    expect(lagMonths(PERIOD, 14)).toEqual(["2026-12"]);
    expect(lagMonths({ from: "2026-11-05", to: "2026-11-25" }, 14)).toEqual(["2026-10", "2026-12"]);
    expect(lagMonths({ from: "2026-11-20", to: "2026-11-30" }, 14)).toEqual(["2026-12"]);
  });
});
