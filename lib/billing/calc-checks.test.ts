import { describe, expect, it } from "vitest";
import { contractChecks } from "./calc-checks";
import { attentionCount, groupCalcChecks } from "./alert-list";
import type { AlertContract } from "./alerts";
import type { MisaCatalog } from "./misa-catalog";
import type { Ledger, LedgerMovement, LedgerOpening } from "./types";

const period = { from: "2026-08-26", to: "2026-09-25" };
let row = 0;
const open = (kho: string, maHang: string, qty: number): LedgerOpening => ({
  kho,
  khoName: kho,
  maHang,
  tenHang: `Tên ${maHang}`,
  dvt: "Cái",
  qty,
});
const mov = (kho: string, maHang: string, date: string, nhap: number, xuat: number, soCt: string, docDate?: string): LedgerMovement => ({
  kho,
  maHang,
  tenHang: `Tên ${maHang}`,
  date,
  docDate: docDate ?? date,
  soCt,
  dienGiai: "",
  nhap,
  xuat,
  sourceRow: ++row,
});

const ledger: Ledger = {
  from: "2026-08-01",
  to: "2026-09-30",
  layout: "13-cot",
  warehouses: { "VP-01": "VIỆT PANEL", "OTHER-01": "Dự án khác" },
  openings: [open("VP-01", "VT1", 10), open("VP-01", "VT3", -2), open("OTHER-01", "VT1", 1)],
  movements: [
    // VT1 goes below 0 on 29/08 at VP-01.
    mov("VP-01", "VT1", "2026-08-29", 0, 12, "PX01"),
    // Posted after the period, but its document date is in it (A7): counts.
    mov("VP-01", "VT2", "2026-09-30", 0, 4, "PX02", "2026-09-20"),
    // Another warehouse going negative: not this contract's business.
    mov("OTHER-01", "VT1", "2026-09-01", 0, 5, "PX09"),
  ],
  warnings: [],
};

const line = (ma_vt: string, ten_vt = `Tên ${ma_vt}`) => ({
  id: `vp-${ma_vt}`,
  contract_id: "vp",
  ma_vt,
  ten_vt,
  dvt: "Cái",
  unit_price: 100,
  print_name: null,
  print_dvt: null,
  note: "",
  sort_order: 0,
});
const vp: AlertContract = {
  contract: { id: "vp", misa_kho: "VP-01", misa_kho_name: "", contract_no: "", customer_name: "VP", is_demo: false },
  label: "Việt Panel",
  lines: [line("VT1"), line("VT2", "Tên lạ"), line("VT3"), line("GONE")],
};
const catalog: MisaCatalog = {
  warehouses: { "VP-01": "VIỆT PANEL", "OTHER-01": "Dự án khác" },
  items: { VT1: { name: "Tên VT1", dvt: "Cái" }, VT2: { name: "Tên VT2", dvt: "Cái" }, VT3: { name: "Tên VT3", dvt: "Cái" } },
  pairs: [],
};

describe("contractChecks", () => {
  const checks = contractChecks({ ledger, period, contract: vp, catalog });

  it("only looks at the contract's own warehouse", () => {
    expect(checks.every((a) => a.kho === "VP-01")).toBe(true);
    expect(checks.some((a) => a.kind === "no_contract")).toBe(false);
  });

  it("negative stock in the period, by document date", () => {
    const neg = checks.filter((a) => a.kind === "negative_stock");
    expect(neg.find((a) => a.maVt === "VT1")).toMatchObject({ negativeGroup: "new", date: "2026-08-29", balance: -2, refs: ["PX01"] });
    expect(neg.find((a) => a.maVt === "VT2")).toMatchObject({ negativeGroup: "new", date: "2026-09-20", balance: -4 });
    expect(neg.find((a) => a.maVt === "VT3")).toMatchObject({ negativeGroup: "opening", openingBalance: -2 });
  });

  it("priced codes missing from MISA and name differences", () => {
    expect(checks.find((a) => a.kind === "not_in_misa")?.maVt).toBe("GONE");
    expect(checks.find((a) => a.kind === "name_mismatch")?.maVt).toBe("VT2");
  });

  it("skips the MISA comparison without a catalog", () => {
    const bare = contractChecks({ ledger, period, contract: vp, catalog: null });
    expect(bare.some((a) => a.kind === "not_in_misa" || a.kind === "name_mismatch")).toBe(false);
  });

  it("reports a code with movements and no price row", () => {
    const noVt2 = { ...vp, lines: vp.lines.filter((l) => l.ma_vt !== "VT2") };
    const missing = contractChecks({ ledger, period, contract: noVt2, catalog }).filter((a) => a.kind === "missing_price");
    expect(missing.map((a) => a.maVt)).toEqual(["VT2"]);
  });

  it("groups for the panel and counts what needs a look", () => {
    const g = groupCalcChecks(checks);
    expect(g.negativeNew.map((a) => a.maVt)).toEqual(["VT1", "VT2"]);
    expect(g.negativeOpening.map((a) => a.maVt)).toEqual(["VT3"]);
    expect(g.misa.map((a) => a.kind).sort()).toEqual(["name_mismatch", "not_in_misa"]);
    expect(g.missingPrice).toEqual([]);
    // Opening negatives are not counted; engine warnings are.
    expect(attentionCount(checks, ["Phiếu X lệch 20 ngày"])).toBe(5);
    expect(attentionCount(undefined, [])).toBe(0);
  });
});
