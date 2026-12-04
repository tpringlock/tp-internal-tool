import { describe, expect, it, vi } from "vitest";
import { buildRentInput, calculateRent } from "./engine";
import { DEV_PRICES, DEV_WAREHOUSES, buildFakeMisaMonth, devMisaSeries, fakeMisaBuffer, monthRange } from "./fake-misa";
import { mergeLedgers } from "./merge-ledgers";
import { checkMonthFile } from "./month-files";
import { parseMisaLedger } from "./misa-parser";
import { readMisaTitle } from "./misa-title";
import type { ContractConfig } from "./types";

vi.setConfig({ testTimeout: 30_000 });

const series = devMisaSeries("2026-11");

async function parsedMonth(month: string, layout: "13-cot" | "16-cot" = "13-cot") {
  const buf = await fakeMisaBuffer(buildFakeMisaMonth(month, series.warehouses, layout));
  return { buf, ledger: await parseMisaLedger(buf) };
}

function devContract(kho: string): ContractConfig {
  const codes = Object.keys(DEV_PRICES);
  return {
    id: `test-${kho}`,
    customerName: "TEST",
    projectName: "TEST",
    contractNo: "TEST",
    misaKho: kho,
    items: codes
      .filter((c) => DEV_PRICES[c] > 0)
      .map((c) => ({ name: c, unit: "cây", unitPrice: DEV_PRICES[c], maHang: [c] })),
    excludedMaHang: codes.filter((c) => DEV_PRICES[c] === 0),
  };
}

describe("monthRange", () => {
  it("gives the first and last day of a month", () => {
    expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(() => monthRange("2026-1")).toThrow();
  });
});

describe("fake MISA month files", () => {
  it("covers the requested month and the one before it", () => {
    expect(series.months).toEqual(["2026-10", "2026-11"]);
    expect(devMisaSeries("2027-01").months).toEqual(["2026-12", "2027-01"]);
  });

  for (const layout of ["13-cot", "16-cot"] as const) {
    it(`is read by the real parser (${layout}) without warnings`, async () => {
      const { ledger } = await parsedMonth("2026-11", layout);
      expect(ledger.layout).toBe(layout);
      expect(ledger.from).toBe("2026-11-01");
      expect(ledger.to).toBe("2026-11-30");
      expect(ledger.warnings).toEqual([]);
      expect(Object.keys(ledger.warehouses).sort()).toEqual([DEV_WAREHOUSES.alpha, DEV_WAREHOUSES.beta]);
      // Opening on 01/11 = series opening + October movements.
      const opening = ledger.openings.find((o) => o.kho === DEV_WAREHOUSES.alpha && o.maHang === "TVT-001");
      expect(opening?.qty).toBe(400 + 200 + 100);
      const moves = ledger.movements.filter((m) => m.kho === DEV_WAREHOUSES.alpha && m.maHang === "TVT-001");
      expect(moves.map((m) => [m.date, m.soCt, m.nhap, m.xuat])).toEqual([
        ["2026-11-10", "ALP-T01", 0, 150],
        ["2026-11-25", "ALP-T02", 0, 50],
      ]);
    });
  }

  it("passes the month file check used on upload", async () => {
    const { buf, ledger } = await parsedMonth("2026-11");
    const title = await readMisaTitle(buf);
    expect(checkMonthFile({ title, from: ledger.from, to: ledger.to })).toMatchObject({ ok: true, month: "2026-11" });
  });

  it("chains months: the second file's opening matches the first file's closing", async () => {
    const [oct, nov] = await Promise.all(series.months.map((m) => parsedMonth(m)));
    const merged = mergeLedgers([oct.ledger, nov.ledger]);
    expect(merged.warnings).toEqual([]);
    expect(merged.from).toBe("2026-10-01");
    expect(merged.to).toBe("2026-11-30");
  });

  it("gives the rent worked out by hand for period 26/10 -> 25/11", async () => {
    const [oct, nov] = await Promise.all(series.months.map((m) => parsedMonth(m)));
    const ledger = mergeLedgers([oct.ledger, nov.ledger]);
    const period = { from: "2026-10-26", to: "2026-11-25" };
    // TVT-001: (600×31 + 100×29 − 150×16 − 50×1) × 150 = 2.857.500
    // TVT-002: (300×31 + 80×29 + 60×23 − 40×8) × 120   = 1.521.600
    // TVT-003: (500×31 + 120×14) × 90                   = 1.546.200
    // TVT-004: (100×31 − 30×6) × 200                    =   584.000
    // TVT-PALLET: not billed.
    const alpha = calculateRent(buildRentInput(ledger, devContract(DEV_WAREHOUSES.alpha), period));
    expect(alpha.totalAmount).toBe(6_509_300);
    // Beta has every quantity doubled.
    const beta = calculateRent(buildRentInput(ledger, devContract(DEV_WAREHOUSES.beta), period));
    expect(beta.totalAmount).toBe(13_018_600);
  });

  it("writes the document date when it differs from the posting date", async () => {
    const wb = buildFakeMisaMonth("2026-11", [
      {
        kho: "TEST-KHO-09",
        name: "TEST",
        items: [{ maHang: "X", tenHang: "X", dvt: "cái", opening: 0, movements: [{ date: "2026-11-03", docDate: "2026-10-30", soCt: "X-1", nhap: 5 }] }],
      },
    ]).workbook;
    const row = wb.worksheets[0].getRow(9);
    expect([row.getCell(3).value, row.getCell(4).value]).toEqual([new Date(Date.UTC(2026, 10, 3)), new Date(Date.UTC(2026, 9, 30))]);
  });
});
