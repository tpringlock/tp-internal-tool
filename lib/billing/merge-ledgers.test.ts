import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseMisaLedger } from "./misa-parser";
import { MAX_OPENING_WARNINGS_PER_KHO, mergeLedgers } from "./merge-ledgers";
import { warningsForWarehouse } from "./ledger-checks";
import { computeRentFromLedger } from "./engine";
import { vietpanelSenci } from "./contracts/vietpanel-senci";
import type { Ledger } from "./types";

// Parses real MISA / Excel files, which is slow on a busy machine: this file
// gets its own timeout instead of raising the global one.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

/** Cắt 1 file thành 2 file liên tiếp (như tải tháng riêng lẻ), rồi ghép lại phải ra đúng như cũ. */
function split(l: Ledger, lastDayOfFirst: string): [Ledger, Ledger] {
  const bal = new Map(l.openings.map((o) => [`${o.kho}|${o.maHang}`, o.qty]));
  for (const m of l.movements) if (m.date <= lastDayOfFirst) bal.set(`${m.kho}|${m.maHang}`, (bal.get(`${m.kho}|${m.maHang}`) ?? 0) + m.nhap - m.xuat);
  const first: Ledger = { ...l, to: lastDayOfFirst, movements: l.movements.filter((m) => m.date <= lastDayOfFirst), warnings: [] };
  const second: Ledger = {
    ...l,
    from: "2026-09-16",
    openings: l.openings.map((o) => ({ ...o, qty: bal.get(`${o.kho}|${o.maHang}`)! })),
    movements: l.movements.filter((m) => m.date > lastDayOfFirst),
    warnings: [],
  };
  return [first, second];
}

describe("Ghép nhiều file MISA", () => {
  it("ghép 2 nửa tháng 9 cho kết quả giống hệt file gốc", async () => {
    const full = await parseMisaLedger(readFileSync(new URL("./__fixtures__/misa-2026-09-13cot.xlsx", import.meta.url)));
    const [a, b] = split(full, "2026-09-15");
    const merged = mergeLedgers([b, a]); // thứ tự tải lên không quan trọng
    expect(merged.warnings).toEqual([]);
    const period = { from: "2026-09-01", to: "2026-09-25" };
    expect(computeRentFromLedger(merged, vietpanelSenci, period).totalAmount).toBe(
      computeRentFromLedger(full, vietpanelSenci, period).totalAmount,
    );
  });

  it("báo lỗi khi file không nối tiếp, cảnh báo khi tồn đầu lệch", async () => {
    const full = await parseMisaLedger(readFileSync(new URL("./__fixtures__/misa-2026-09-13cot.xlsx", import.meta.url)));
    const [a, b] = split(full, "2026-09-15");
    expect(() => mergeLedgers([a, { ...b, from: "2026-09-17" }])).toThrow(/không nối tiếp/);
    const lech = { ...b, openings: b.openings.map((o, i) => (i === 0 ? { ...o, qty: o.qty + 1 } : o)) };
    expect(mergeLedgers([a, lech]).warnings.length).toBe(1);
  });

  // 10/2026: the September file was exported before MISA was corrected; 191 openings in
  // 34 warehouses no longer matched, and VIETPANEL-01 came 174th. With one cap for the
  // whole file its warning was dropped and the T10 calculation showed none.
  it("giới hạn cảnh báo tồn đầu theo từng kho, không để kho khác chiếm hết", () => {
    const opening = (kho: string, maHang: string, qty: number) => ({ kho, khoName: kho, maHang, tenHang: maHang, dvt: "cái", qty });
    const base = { layout: "13-cot" as const, movements: [], warehouses: {}, warnings: [] };
    const others = Array.from({ length: 30 }, (_, k) => Array.from({ length: 10 }, (_, m) => [`KHO-${k}`, `VT${m}`] as const)).flat();
    const sep: Ledger = {
      ...base,
      from: "2026-09-01",
      to: "2026-09-30",
      openings: [...others.map(([k, m]) => opening(k, m, 0)), opening("VIETPANEL-01", "VT0008", 14710)],
    };
    const oct: Ledger = {
      ...base,
      from: "2026-10-01",
      to: "2026-10-31",
      openings: [...others.map(([k, m]) => opening(k, m, 5)), opening("VIETPANEL-01", "VT0008", 13660)],
    };
    const merged = mergeLedgers([sep, oct]);
    expect(warningsForWarehouse(merged.warnings, "VIETPANEL-01")).toEqual([
      "Tồn đầu 01/10/2026 của VIETPANEL-01/VT0008 trong file sau là 13660, nhưng cộng từ file trước ra 14710.",
    ]);
    expect(warningsForWarehouse(merged.warnings, "KHO-0")).toHaveLength(10);

    const many: Ledger = { ...oct, openings: Array.from({ length: 25 }, (_, m) => opening("KHO-X", `VT${m}`, 1)) };
    expect(mergeLedgers([{ ...sep, openings: [] }, many]).warnings).toHaveLength(MAX_OPENING_WARNINGS_PER_KHO);
  });
});
