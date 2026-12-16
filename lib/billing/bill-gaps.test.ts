import { describe, expect, it } from "vitest";
import { explainBillGap } from "./bill-gaps";
import type { RentItemResult, RentLine } from "./types";

const line = (over: Partial<RentLine>): RentLine => ({
  kind: "phat-sinh",
  date: "2026-10-08",
  endDate: "2026-10-25",
  openingQty: null,
  qty: 0,
  days: 0,
  excludedDays: 0,
  unitPrice: 0,
  amount: 0,
  ref: "",
  explain: "",
  ...over,
});
// Thacons kỳ 02 (26/09→25/10/2026) as the engine computes it: opening stock
// 30 days, voucher TC-TL-02 of 07/10 18 days (count delivery day = No).
const item = (name: string, price: number, opening: number, delivered: number): RentItemResult => {
  const lines = [
    line({ kind: "ton-dau-ky", date: "2026-09-26", openingQty: opening, qty: opening, days: 30, unitPrice: price, amount: opening * 30 * price }),
    ...(delivered ? [line({ qty: delivered, days: 18, unitPrice: price, amount: delivered * 18 * price, ref: "TC-TL-02", voucherDate: "2026-10-07" })] : []),
  ];
  return { name, unit: "Cây", unitPrice: price, lines, closingQty: opening + delivered, amount: lines.reduce((s, l) => s + l.amount, 0) };
};
const KY2 = [
  item("VT0022", 195, 260, 650),
  item("VT0023", 185, 200, 400),
  item("VT0020", 128, 700, 0),
  item("VT0021", 109, 40, 0),
  item("VT0064", 81, 2000, 2000),
  item("VT0008", 67, 200, 0),
];
const TRANSPORT = [
  { name: "Xe sơ mi 30 tấn", trips: 0, unitPrice: 7_500_000 },
  { name: "Xe cẩu 15 tấn", trips: 0, unitPrice: 6_000_000 },
  { name: "Xe thùng 15 tấn", trips: 1, unitPrice: 5_500_000 },
];

describe("explainBillGap", () => {
  it("matches the hand-made HSTT kỳ 02 (24.560.604đ)", () => {
    const gap = explainBillGap({ items: KY2, transport: TRANSPORT, vatPercent: 8, invoiceAfterTax: 24_560_604 });
    expect(gap.formulaBeforeTax).toBe(22_741_300);
    expect(gap.cases).toEqual([]);
  });

  it("explains invoice 329 (24.174.979đ): the opening stock billed 29 days instead of 30", () => {
    const gap = explainBillGap({ items: KY2, transport: TRANSPORT, vatPercent: 8, invoiceAfterTax: 24_174_979 });
    expect([gap.invoiceBeforeTax, gap.gapBeforeTax, gap.gapAfterTax]).toEqual([22_384_240, 357_060, 385_625]);
    expect(gap.cases).toEqual([{ kind: "opening-days", days: 1, perDay: 357_060, edit: "excluded-range" }]);
  });

  it("a hand-made period with no trip entered: one trip more on the invoice + one day less", () => {
    const noTrips = TRANSPORT.map((t) => ({ ...t, trips: 0 }));
    const gap = explainBillGap({ items: KY2, transport: noTrips, vatPercent: 8, invoiceAfterTax: 24_174_979 });
    expect(gap.cases).toEqual([
      { kind: "transport-trips", name: "Xe thùng 15 tấn", trips: -1, unitPrice: 5_500_000, edit: "transport-trips" },
      { kind: "opening-days", days: 1, perDay: 357_060, edit: "excluded-range" },
    ]);
  });

  it("explains a voucher billed for fewer days", () => {
    const perDay = 650 * 195 + 400 * 185 + 2000 * 81;
    const formula = 22_741_300 - 2 * perDay;
    const gap = explainBillGap({ items: KY2, transport: TRANSPORT, vatPercent: 8, invoiceAfterTax: formula + Math.round(formula * 0.08) });
    expect(gap.cases).toEqual([{ kind: "voucher-days", ref: "TC-TL-02", date: "2026-10-07", days: 2, perDay, edit: "voucher-date" }]);
  });

  it("explains a missing trip, and says when nothing fits", () => {
    const noTrip = 22_741_300 - 5_500_000;
    expect(
      explainBillGap({ items: KY2, transport: TRANSPORT, vatPercent: 8, invoiceAfterTax: noTrip + Math.round(noTrip * 0.08) }).cases,
    ).toEqual([{ kind: "transport-trips", name: "Xe thùng 15 tấn", trips: 1, unitPrice: 5_500_000, edit: "transport-trips" }]);
    expect(explainBillGap({ items: KY2, transport: TRANSPORT, vatPercent: 8, invoiceAfterTax: 24_000_000 }).cases).toEqual([
      { kind: "unknown", edit: "deduction" },
    ]);
  });
});
