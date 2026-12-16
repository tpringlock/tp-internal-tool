import { describe, expect, it } from "vitest";
import { LotMismatchError, lotLabel, lotTable, returnLabel, splitPeriod } from "./lots";
import type { RentItemResult, RentLine } from "./types";

const line = (over: Partial<RentLine>): RentLine => ({
  kind: "phat-sinh",
  date: "2026-08-30",
  endDate: "2026-09-25",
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
const item = (name: string, unitPrice: number, lines: RentLine[]): RentItemResult => ({
  name,
  unit: "Cây",
  unitPrice,
  lines,
  closingQty: lines.reduce((s, l) => s + l.qty, 0),
  amount: lines.reduce((s, l) => s + l.amount, 0),
});

// Thacons, engine lines on the real MISA files (count delivery day = No),
// as printed by the hand-made HSTT đợt 2 ("3-Xacdinh GT KLHT").
const k1 = (name: string, price: number, qty: number) =>
  item(name, price, [
    line({ qty, days: 27, unitPrice: price, amount: qty * 27 * price, ref: "THACONS-01-01", voucherDate: "2026-08-29" }),
  ]);
const k2 = (name: string, price: number, opening: number, delivered: number) =>
  item(name, price, [
    line({ kind: "ton-dau-ky", date: "2026-09-26", endDate: "2026-10-25", openingQty: opening, qty: opening, days: 30, unitPrice: price, amount: opening * 30 * price, ref: "Tồn đầu kỳ" }),
    ...(delivered
      ? [line({ date: "2026-10-08", endDate: "2026-10-25", qty: delivered, days: 18, unitPrice: price, amount: delivered * 18 * price, ref: "TC-TL-02", voucherDate: "2026-10-07" })]
      : []),
  ]);
const KY1 = { month: "2026-09", from: "2026-08-26", items: [k1("Cây chống 2,5m", 195, 260), k1("Cây chống 1,5m", 128, 700), k1("Giằng 1,2m", 81, 2000)] };
const KY2 = { month: "2026-10", from: "2026-09-26", items: [k2("Cây chống 2,5m", 195, 260, 650), k2("Cây chống 1,5m", 128, 700, 0), k2("Giằng 1,2m", 81, 2000, 2000)] };

describe("lotTable", () => {
  it("reproduces the Thacons kỳ 02 lots of the hand-made file", () => {
    const [cay25, cay15, giang] = lotTable([KY1], KY2);
    expect(cay25.lots.map((l) => [lotLabel(l), l.truoc, l.kyNay, l.luyKe, l.firstMonth])).toEqual([
      ["- Lô giao 29/08 (THACONS-01-01)", { qty: 260, days: 27, amount: 1368900 }, { qty: 260, days: 30, amount: 1521000 }, { qty: 260, days: 57, amount: 2889900 }, "2026-09"],
      ["- Lô giao 07/10 (TC-TL-02)", { qty: 0, days: 0, amount: 0 }, { qty: 650, days: 18, amount: 2281500 }, { qty: 650, days: 18, amount: 2281500 }, "2026-10"],
    ]);
    // Item totals: N18 / O18 / P18 of the hand-made sheet.
    expect([cay25.truocAmount, cay25.kyNayAmount, cay25.luyKeAmount]).toEqual([1368900, 3802500, 5171400]);
    expect([cay15.truocAmount, cay15.kyNayAmount, cay15.luyKeAmount]).toEqual([2419200, 2688000, 5107200]);
    expect(cay15.lots).toHaveLength(1);
    expect([giang.truocAmount, giang.kyNayAmount, giang.luyKeAmount]).toEqual([4374000, 7776000, 12150000]);
  });

  it("first period: everything is kỳ này", () => {
    const [cay25] = lotTable([], KY1);
    expect(cay25.lots.map((l) => [l.truoc, l.kyNay, l.luyKe])).toEqual([
      [{ qty: 0, days: 0, amount: 0 }, { qty: 260, days: 27, amount: 1368900 }, { qty: 260, days: 27, amount: 1368900 }],
    ]);
  });

  it("returns come off the oldest lot first, as separate rows", () => {
    const ky3 = {
      month: "2026-11",
      from: "2026-10-26",
      items: [
        item("Cây chống 2,5m", 195, [
          line({ kind: "ton-dau-ky", date: "2026-10-26", endDate: "2026-11-25", openingQty: 910, qty: 910, days: 31, unitPrice: 195, amount: 910 * 31 * 195 }),
          // 300 returned on 16/11: 260 from lot 29/08, 40 from lot 07/10.
          line({ date: "2026-11-16", endDate: "2026-11-25", qty: -300, days: -10, unitPrice: 195, amount: -300 * 10 * 195, ref: "TL-03" }),
        ]),
      ],
    };
    const [cay25] = lotTable([KY1, KY2], ky3);
    const [lo1, lo2] = cay25.lots;
    expect(lo1.returns.map((r) => [returnLabel(r), r.qty, r.amount])).toEqual([["- Trả 16/11 (TL-03)", -260, -507000]]);
    expect(lo2.returns.map((r) => [r.qty, r.amount])).toEqual([[-40, -78000]]);
    expect([lo1.kyNay, lo1.luyKe.qty]).toEqual([{ qty: 260, days: 31, amount: 260 * 31 * 195 - 507000 }, 0]);
    expect(lo2.luyKe.qty).toBe(610);
    expect(cay25.kyNayAmount).toBe(ky3.items[0].amount);
  });

  it("opening stock with no known delivery becomes an untracked lot", () => {
    const [cay25] = lotTable([], KY2);
    expect(cay25.lots.map((l) => [lotLabel(l), l.kyNay.qty])).toEqual([
      ["- Tồn đầu kỳ 26/09", 260],
      ["- Lô giao 07/10 (TC-TL-02)", 650],
    ]);
  });

  it("refuses an item whose lots do not add up", () => {
    const broken = { ...KY1, items: [{ ...KY1.items[0], amount: 1 }] };
    expect(() => lotTable([], broken)).toThrow(LotMismatchError);
  });

  it("splitPeriod does not change the carried balances", () => {
    const carried = [{ key: "a", date: "2026-08-29", ref: "X", qty: 260, firstMonth: "2026-09" }];
    splitPeriod(KY2.items[0], carried, KY2);
    expect(carried[0].qty).toBe(260);
  });
});
