import { describe, expect, it } from "vitest";
import { periodPaid } from "./hstt-data";
import { DebtHistoryMismatchError, debtHistoryTotal, ledgerTotal, xncnLedger } from "./hstt-ledger";
import { VIETPANEL_HISTORY } from "./__fixtures__/vietpanel-debt-history";
import { debtChain, openingDebtFor, replayDebt, type ConfirmedPeriodDebt } from "./hstt-totals";

const opening = { amount: 2_906_447_532, month: "2026-08" };
const confirmed: ConfirmedPeriodDebt[] = [
  { month: "2026-09", afterTax: 800_796_900, paid: 1_550_000_000, openingOverride: null },
  { month: "2026-10", afterTax: 364_179_262, paid: 938_779_764, openingOverride: null },
];

describe("debtChain", () => {
  it("starts from the opening balance and lists the confirmed periods in order", () => {
    expect(debtChain({ month: "2026-11", opening, confirmed })).toEqual({
      ok: true,
      base: { kind: "balance", month: "2026-08", amount: 2_906_447_532 },
      periods: confirmed,
    });
    expect(debtChain({ month: "2026-09", opening, confirmed })).toEqual({
      ok: true,
      base: { kind: "balance", month: "2026-08", amount: 2_906_447_532 },
      periods: [],
    });
  });

  it("stops at the latest period with a typed opening debt", () => {
    const typed = [confirmed[0], { ...confirmed[1], openingOverride: 1_000 }];
    expect(debtChain({ month: "2026-11", opening, confirmed: typed })).toEqual({
      ok: true,
      base: { kind: "override", month: "2026-10", amount: 1_000 },
      periods: [typed[1]],
    });
  });

  it("replays to the same opening debt as openingDebtFor", () => {
    const chain = debtChain({ month: "2026-11", opening, confirmed });
    if (!chain.ok) throw new Error("chain");
    expect(replayDebt(chain.base, chain.periods)).toBe(
      (openingDebtFor({ month: "2026-11", opening, confirmed }) as { value: number }).value,
    );
  });

  it("fails like openingDebtFor when a month is missing", () => {
    expect(debtChain({ month: "2026-11", opening, confirmed: [confirmed[1]] })).toEqual({
      ok: false,
      missingMonth: "2026-09",
    });
  });
});

describe("xncnLedger", () => {
  const advances = [
    { date: "2025-12-11", amount: 1_255_054_014 },
    { date: "2026-04-20", amount: 424_319_720 },
  ];

  it("T09/2026: balance + this period, closing = ĐCCN closing debt", () => {
    const l = xncnLedger({
      month: "2026-09",
      advances,
      history: { base: { kind: "balance", month: "2026-08", amount: opening.amount }, periods: [] },
      current: { afterTax: 800_796_900, paid: 1_550_000_000 },
    });
    expect(l.advances).toEqual([
      { date: "2025-12-11", text: "Đặt cọc lần 1", amount: 1_255_054_014 },
      { date: "2026-04-20", text: "Đặt cọc lần 2", amount: 424_319_720 },
    ]);
    expect(l.increases).toEqual([
      { date: null, text: "Công nợ đến hết tháng 08/2026", amount: 2_906_447_532 },
      { date: null, text: "Giá trị cho thuê tháng 09/2026", amount: 800_796_900, current: true },
    ]);
    expect(l.decreases).toEqual([{ date: null, text: "Thanh toán tiền thuê kỳ tháng 09/2026", amount: 1_550_000_000 }]);
    expect(l.closing).toBe(2_157_244_432);
  });

  it("T11/2026: one line per confirmed period", () => {
    const l = xncnLedger({
      month: "2026-11",
      advances: [],
      history: {
        base: { kind: "balance", month: "2026-08", amount: opening.amount },
        periods: confirmed,
      },
      current: { afterTax: 198_447_205, paid: 0 },
    });
    expect(l.increases.map((x) => x.text)).toEqual([
      "Công nợ đến hết tháng 08/2026",
      "Giá trị cho thuê tháng 09/2026",
      "Giá trị cho thuê tháng 10/2026",
      "Giá trị cho thuê tháng 11/2026",
    ]);
    expect(l.decreases.map((x) => x.text)).toEqual([
      "Thanh toán tiền thuê kỳ tháng 09/2026",
      "Thanh toán tiền thuê kỳ tháng 10/2026",
    ]);
    const chain = debtChain({ month: "2026-11", opening, confirmed });
    if (!chain.ok) throw new Error("chain");
    expect(l.closing).toBe(replayDebt(chain.base, chain.periods) + 198_447_205);
    expect(ledgerTotal(l.increases) - ledgerTotal(l.decreases)).toBe(l.closing);
  });

  it("typed opening debt, overpaid balance, zero rent of this period", () => {
    const typed = xncnLedger({
      month: "2026-10",
      advances: [{ date: null, amount: -5 }],
      history: { base: { kind: "override", month: "2026-10", amount: 100 }, periods: [] },
      current: { afterTax: 0, paid: 0 },
    });
    expect(typed.advances).toEqual([{ date: null, text: "Hoàn trả đặt cọc", amount: -5 }]);
    expect(typed.increases).toEqual([
      { date: null, text: "Công nợ đầu kỳ tháng 10/2026", amount: 100 },
      { date: null, text: "Giá trị cho thuê tháng 10/2026", amount: 0, current: true },
    ]);
    expect(typed.closing).toBe(100);

    const overpaid = xncnLedger({
      month: "2026-09",
      advances: [],
      history: { base: { kind: "balance", month: "2026-08", amount: -300 }, periods: [] },
      current: { afterTax: 1_000, paid: 0 },
    });
    expect(overpaid.decreases).toEqual([{ date: null, text: "Bên A trả trước đến hết tháng 08/2026", amount: 300 }]);
    expect(overpaid.closing).toBe(700);
  });

  it("an earlier period without rent nor payment prints no line", () => {
    const l = xncnLedger({
      month: "2026-10",
      advances: [],
      history: { base: { kind: "balance", month: "2026-08", amount: 0 }, periods: [{ month: "2026-09", afterTax: 0, paid: 0 }] },
      current: { afterTax: 10, paid: 0 },
    });
    expect(l.increases).toEqual([{ date: null, text: "Giá trị cho thuê tháng 10/2026", amount: 10, current: true }]);
    expect(l.decreases).toEqual([]);
  });
});

describe("xncnLedger – invoices and payment rows (0046)", () => {
  const base = { kind: "balance" as const, month: "2026-08", amount: 2_906_447_532 };

  it("prints the invoice number + date and each payment, like the hand-made T11", () => {
    const l = xncnLedger({
      month: "2026-10",
      advances: [],
      history: {
        base,
        periods: [
          {
            month: "2026-09",
            afterTax: 800_796_900,
            paid: 1_550_000_000,
            invoiceNo: "00000301",
            invoiceDate: "2026-09-30",
            payments: [],
          },
        ],
      },
      current: {
        afterTax: 364_179_262,
        paid: 538_779_764,
        invoiceNo: " 00000332 ",
        invoiceDate: "2026-10-30",
        payments: [
          { date: "2026-10-06", text: "Việt Panel thanh toán tiền thuê TBXD", amount: 300_000_000 },
          { date: "2026-10-08", text: "", amount: 68_779_764 },
          { date: null, text: "Việt Panel thanh toán tiền thuê TBXD", amount: 170_000_000 },
        ],
      },
    });
    expect(l.increases.slice(1)).toEqual([
      { date: "2026-09-30", text: "Giá trị cho thuê theo hóa đơn số 00000301", amount: 800_796_900 },
      { date: "2026-10-30", text: "Giá trị cho thuê theo hóa đơn số 00000332", amount: 364_179_262, current: true },
    ]);
    expect(l.decreases).toEqual([
      // A period saved before payment rows existed: one line of its total.
      { date: null, text: "Thanh toán tiền thuê kỳ tháng 09/2026", amount: 1_550_000_000 },
      { date: "2026-10-06", text: "Việt Panel thanh toán tiền thuê TBXD", amount: 300_000_000 },
      { date: "2026-10-08", text: "Thanh toán tiền thuê kỳ tháng 10/2026", amount: 68_779_764 },
      { date: null, text: "Việt Panel thanh toán tiền thuê TBXD", amount: 170_000_000 },
    ]);
    expect(l.closing).toBe(2_906_447_532 + 800_796_900 - 1_550_000_000 + 364_179_262 - 538_779_764);
  });
});

describe("xncnLedger – debt kept by hand before the app (0047)", () => {
  const base = { kind: "balance" as const, month: "2026-08", amount: 2_906_447_532 };
  const t10 = {
    month: "2026-10",
    advances: [],
    history: {
      base,
      baseLines: VIETPANEL_HISTORY,
      periods: [{ month: "2026-09", afterTax: 800_796_900, paid: 0, invoiceNo: "00000301", invoiceDate: "2026-09-30" }],
    },
    current: {
      afterTax: 364_179_262,
      paid: 938_779_764,
      invoiceNo: "00000346",
      invoiceDate: "2026-10-31",
      payments: [
        { date: "2026-10-06", text: "Việt Panel thanh toán tiền thuê TBXD", amount: 300_000_000 },
        { date: "2026-10-08", text: "Việt Panel thanh toán tiền thuê TBXD", amount: 68_779_764 },
        { date: "2026-10-08", text: "Việt Panel thanh toán tiền thuê TBXD", amount: 170_000_000 },
        { date: "2026-10-09", text: "Việt Panel thanh toán tiền thuê TBXD", amount: 400_000_000 },
      ],
    },
  };

  it("the hand-kept lines add up to the opening debt", () => {
    expect(debtHistoryTotal(VIETPANEL_HISTORY)).toBe(2_906_447_532);
  });

  it("T10/2026 prints every invoice and payment like the hand-made sheet DCCN", () => {
    const l = xncnLedger(t10);
    expect(l.increases).toHaveLength(11);
    expect(l.decreases).toHaveLength(17);
    expect(ledgerTotal(l.increases)).toBe(9_802_362_707);
    expect(ledgerTotal(l.decreases)).toBe(6_669_718_777);
    expect(l.closing).toBe(3_132_643_930);
    expect(l.increases[0]).toEqual({ date: "2025-05-15", text: "Giá trị cho thuê theo hóa đơn số 00000360", amount: 30_768_025 });
    expect(l.increases[9]).toEqual({ date: "2026-09-30", text: "Giá trị cho thuê theo hóa đơn số 00000301", amount: 800_796_900 });
    expect(l.increases[10]).toMatchObject({ date: "2026-10-31", text: "Giá trị cho thuê theo hóa đơn số 00000346", current: true });
    expect(l.decreases[12]).toEqual({ date: "2026-08-26", text: "Việt Panel thanh toán tiền thuê TBXD", amount: 900_000_000 });
    expect(l.increases.some((x) => x.text.startsWith("Công nợ"))).toBe(false);
  });

  it("refuses lines that do not add up to the opening debt", () => {
    const history = { ...t10.history, baseLines: VIETPANEL_HISTORY.slice(1) };
    expect(() => xncnLedger({ ...t10, history })).toThrow(DebtHistoryMismatchError);
  });

  it("prints the one-line total without lines, and ignores lines on a typed opening debt", () => {
    expect(xncnLedger({ ...t10, history: { ...t10.history, baseLines: [] } }).increases[0].text).toBe(
      "Công nợ đến hết tháng 08/2026",
    );
    const override = { kind: "override" as const, month: "2026-10", amount: 3_707_244_432 };
    const l = xncnLedger({ ...t10, history: { base: override, periods: [], baseLines: VIETPANEL_HISTORY } });
    expect(l.increases[0].text).toBe("Công nợ đầu kỳ tháng 10/2026");
    expect(l.closing).toBe(3_132_643_930);
  });
});

describe("periodPaid", () => {
  it("XNCN rows win; ĐCCN keeps saved rows; otherwise the typed total", () => {
    expect(periodPaid({ sent: 999, rows: [{ amount: 10 }, { amount: 5 }], savedRows: [{ amount: 1 }] })).toBe(15);
    expect(periodPaid({ sent: 999, rows: [], savedRows: [{ amount: 1 }] })).toBe(0);
    expect(periodPaid({ sent: 999, rows: undefined, savedRows: [{ amount: 7 }, { amount: 3 }] })).toBe(10);
    expect(periodPaid({ sent: 999, rows: undefined, savedRows: [] })).toBe(999);
  });
});
