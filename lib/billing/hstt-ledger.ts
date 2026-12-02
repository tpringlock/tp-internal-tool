/**
 * Lines of the "Biên bản xác nhận công nợ" (XNCN, sheet role xncn): the debt
 * since the start of the chain, one line per period (client-safe, no exceljs).
 *
 *   1. Số tiền đặt cọc       every advance of the contract (shown, never deducted)
 *   2. Số phát sinh tăng     starting balance + after-tax rent of each period
 *   3. Số phát sinh giảm     payments of each period
 *   4. Công nợ còn lại       (2) - (3) = closing debt of the ĐCCN
 *
 * A period prints its invoice (number + date) when entered, and each payment
 * row (0046); a period saved without rows prints one line of paid_in_period
 * with a blank date. The hand-kept debt before the app (opening_debt) prints
 * line by line when its invoices and payments are entered (0047, baseLines),
 * otherwise as one line "Công nợ đến hết tháng …".
 */
import type { DebtBase } from "./hstt-totals";
import { monthLabel } from "./hstt-text";
import type { IsoDate } from "./types";

export interface LedgerLine {
  date: IsoDate | null;
  text: string;
  amount: number;
  /** The rent of the period being exported (written as a reference to the Giá trị sheet). */
  current?: boolean;
}

export interface XncnLedger {
  advances: LedgerLine[];
  increases: LedgerLine[];
  decreases: LedgerLine[];
  /** Σ increases - Σ decreases. */
  closing: number;
}

export interface LedgerPayment {
  date: IsoDate | null;
  /** "" = default text. */
  text: string;
  amount: number;
}

export interface LedgerPeriod {
  /** "YYYY-MM". */
  month: string;
  afterTax: number;
  /** paid_in_period (= Σ payments when the period has payment rows). */
  paid: number;
  invoiceNo?: string;
  invoiceDate?: IsoDate | null;
  payments?: readonly LedgerPayment[];
}

/** One hand-kept line of the debt before the app (billing_debt_history, 0047). */
export interface DebtHistoryLine {
  kind: "invoice" | "payment";
  date: IsoDate | null;
  /** Invoice number ("00000360"); "" for a payment. */
  docNo: string;
  /** "" = default text. */
  text: string;
  amount: number;
}

/** Confirmed periods before the exported one, from the chain's base (debtChain). */
export interface DebtHistory {
  base: DebtBase;
  periods: readonly LedgerPeriod[];
  /**
   * The lines behind a "balance" base (opening_debt): printed instead of the
   * one total. Σ invoices - Σ payments must equal base.amount.
   */
  baseLines?: readonly DebtHistoryLine[];
}

/** Σ invoices - Σ payments: must equal the opening debt it details. */
export const debtHistoryTotal = (lines: readonly Pick<DebtHistoryLine, "kind" | "amount">[]) =>
  lines.reduce((s, l) => s + (l.kind === "invoice" ? l.amount : -l.amount), 0);

/** The hand-kept lines do not add up to the opening debt they replace. */
export class DebtHistoryMismatchError extends Error {
  constructor(
    readonly total: number,
    readonly expected: number,
  ) {
    super(`Lịch sử công nợ (${total}) không khớp nợ đầu (${expected}).`);
  }
}

export const rentLineText = (month: string, invoiceNo?: string) =>
  invoiceNo?.trim() ? `Giá trị cho thuê theo hóa đơn số ${invoiceNo.trim()}` : `Giá trị cho thuê tháng ${monthLabel(month)}`;
export const paymentLineText = (month: string) => `Thanh toán tiền thuê kỳ tháng ${monthLabel(month)}`;
export const invoiceLineText = (docNo: string) =>
  docNo.trim() ? `Giá trị cho thuê theo hóa đơn số ${docNo.trim()}` : "Giá trị cho thuê";
export const HISTORY_PAYMENT_TEXT = "Thanh toán tiền thuê";

const sum = (lines: readonly LedgerLine[]) => lines.reduce((s, l) => s + l.amount, 0);

export function xncnLedger(p: {
  /** "YYYY-MM" of the exported period. */
  month: string;
  advances: readonly { date: IsoDate | null; amount: number }[];
  history: DebtHistory;
  current: Omit<LedgerPeriod, "month">;
}): XncnLedger {
  const advances = p.advances.map((a, i) => ({
    date: a.date,
    text: a.amount < 0 ? "Hoàn trả đặt cọc" : `Đặt cọc lần ${i + 1}`,
    amount: a.amount,
  }));
  const increases: LedgerLine[] = [];
  const decreases: LedgerLine[] = [];

  const { base, baseLines } = p.history;
  if (base.kind === "balance" && baseLines?.length) {
    const total = debtHistoryTotal(baseLines);
    if (total !== base.amount) throw new DebtHistoryMismatchError(total, base.amount);
    for (const l of baseLines) {
      if (l.kind === "invoice") increases.push({ date: l.date, text: l.text.trim() || invoiceLineText(l.docNo), amount: l.amount });
      else decreases.push({ date: l.date, text: l.text.trim() || HISTORY_PAYMENT_TEXT, amount: l.amount });
    }
  } else if (base.amount > 0) {
    const text =
      base.kind === "balance"
        ? `Công nợ đến hết tháng ${monthLabel(base.month)}`
        : `Công nợ đầu kỳ tháng ${monthLabel(base.month)}`;
    increases.push({ date: null, text, amount: base.amount });
  } else if (base.amount < 0) {
    const text =
      base.kind === "balance"
        ? `Bên A trả trước đến hết tháng ${monthLabel(base.month)}`
        : `Bên A trả trước đầu kỳ tháng ${monthLabel(base.month)}`;
    decreases.push({ date: null, text, amount: -base.amount });
  }

  const periods: LedgerPeriod[] = [...p.history.periods, { month: p.month, ...p.current }];
  periods.forEach((period, i) => {
    const current = i === periods.length - 1;
    if (current || period.afterTax !== 0) {
      increases.push({
        date: period.invoiceDate ?? null,
        text: rentLineText(period.month, period.invoiceNo),
        amount: period.afterTax,
        ...(current ? { current } : {}),
      });
    }
    if (period.payments?.length) {
      for (const pay of period.payments) {
        decreases.push({ date: pay.date, text: pay.text.trim() || paymentLineText(period.month), amount: pay.amount });
      }
    } else if (period.paid !== 0) {
      decreases.push({ date: null, text: paymentLineText(period.month), amount: period.paid });
    }
  });

  return { advances, increases, decreases, closing: sum(increases) - sum(decreases) };
}

/** Total of a ledger section. */
export const ledgerTotal = sum;
