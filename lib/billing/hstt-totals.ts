/**
 * HSTT totals beyond the engine's equipment amount: transport (section II),
 * VAT, after-VAT deductions, and the debt reconciliation (ĐCCN).
 * Formulas of the hand-made file (docs/hstt/hstt-export-plan.md, section 1):
 *   before tax = equipment + transport
 *   VAT        = ROUND(before tax * rate, 0)
 *   after tax  = before tax + VAT - deductions
 *   closing    = opening + after tax - paid in the period
 */

export type HsttChargeMode = "now" | "end_of_term";

export interface HsttTransport {
  name: string;
  unit: string;
  unitPrice: number;
  /** Column G (trips this period); null = blank cell. */
  trips: number | null;
  /** Column F ("lũy kế"). */
  cumulativeTrips: number | null;
  /**
   * Trips of the confirmed web periods before this one (lot tables use it
   * when "lũy kế" is left empty). Hand-made periods are not in it.
   */
  previousTrips?: number;
  chargeMode: HsttChargeMode;
  note: string;
}

export interface HsttDeduction {
  label: string;
  amount: number;
}

export interface HsttTotals {
  equipment: number;
  transport: number;
  beforeTax: number;
  vat: number;
  deductions: number;
  afterTax: number;
}

/** Excel ROUND(x, 0): half away from zero. */
export function excelRound(x: number): number {
  return Math.sign(x) * Math.round(Math.abs(x));
}

/** Amount of a transport line, or null when column J stays blank. */
export function transportAmount(t: HsttTransport): number | null {
  if (t.chargeMode !== "now" || t.trips === null || t.trips === 0) return null;
  return t.trips * t.unitPrice;
}

export function computeHsttTotals(input: {
  equipment: number;
  transport: readonly HsttTransport[];
  vatPercent: number;
  deductions: readonly HsttDeduction[];
}): HsttTotals {
  const transport = input.transport.reduce((s, t) => s + (transportAmount(t) ?? 0), 0);
  const beforeTax = input.equipment + transport;
  const vat = excelRound((beforeTax * input.vatPercent) / 100);
  const deductions = input.deductions.reduce((s, d) => s + d.amount, 0);
  return {
    equipment: input.equipment,
    transport,
    beforeTax,
    vat,
    deductions,
    afterTax: beforeTax + vat - deductions,
  };
}

export function closingDebt(d: { opening: number; incurred: number; paid: number }): number {
  return d.opening + d.incurred - d.paid;
}

/** "2026-12" -> "2026-11". */
export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export interface ConfirmedPeriodDebt {
  /** "YYYY-MM". */
  month: string;
  afterTax: number;
  paid: number;
  /** Opening debt typed by hand for that period, if any. */
  openingOverride: number | null;
}

export type OpeningDebtResult =
  | { ok: true; value: number }
  /** missingMonth = the first unconfirmed month in the chain; null = no starting balance at all. */
  | { ok: false; missingMonth: string | null };

/** Where a debt chain starts: the debt at the END of a hand-made month, or a period's typed opening debt. */
export type DebtBase =
  | { kind: "balance"; month: string; amount: number }
  | { kind: "override"; month: string; amount: number };

export type DebtChainResult =
  | { ok: true; base: DebtBase; periods: ConfirmedPeriodDebt[] }
  | { ok: false; missingMonth: string | null };

/**
 * The confirmed periods before `month` that its opening debt is replayed
 * from, and where the replay starts: the contract's opening balance (debt at
 * the END of opening.month) or the latest confirmed period whose opening debt
 * was typed by hand (then that period is the first of `periods`). Every month
 * in between must be confirmed.
 *
 * Months up to opening.month were done by hand: their calculations (even
 * confirmed on the web) are ignored, the first month after it starts from
 * opening.amount, and a hand-made month itself has no chain.
 */
export function debtChain(input: {
  month: string;
  opening: { amount: number; month: string } | null;
  confirmed: readonly ConfirmedPeriodDebt[];
}): DebtChainResult {
  const handMade = (m: string) => input.opening !== null && m <= input.opening.month;
  if (handMade(input.month)) return { ok: false, missingMonth: null };
  const confirmed = input.confirmed.filter((p) => !handMade(p.month));
  const byMonth = new Map(confirmed.map((p) => [p.month, p]));
  const hasBase =
    input.opening !== null || confirmed.some((p) => p.month < input.month && p.openingOverride !== null);
  if (!hasBase) return { ok: false, missingMonth: null };

  const periods: ConfirmedPeriodDebt[] = [];
  for (let m = previousMonth(input.month); ; m = previousMonth(m)) {
    if (input.opening && m === input.opening.month) {
      return { ok: true, base: { kind: "balance", month: m, amount: input.opening.amount }, periods };
    }
    const p = byMonth.get(m);
    if (!p) return { ok: false, missingMonth: m };
    periods.unshift(p);
    if (p.openingOverride !== null) {
      return { ok: true, base: { kind: "override", month: m, amount: p.openingOverride }, periods };
    }
  }
}

/** Debt after replaying `periods` from `base` (a typed opening debt of a period replaces the running one). */
export function replayDebt(base: DebtBase, periods: readonly ConfirmedPeriodDebt[]): number {
  let debt = base.kind === "balance" ? base.amount : 0;
  for (const p of periods) {
    const opening = p.openingOverride ?? debt;
    debt = closingDebt({ opening, incurred: p.afterTax, paid: p.paid });
  }
  return debt;
}

/**
 * Opening debt of `month` from the chain of CONFIRMED periods only (see
 * debtChain). A typed opening debt for `month` itself is the caller's business.
 */
export function openingDebtFor(input: {
  month: string;
  opening: { amount: number; month: string } | null;
  confirmed: readonly ConfirmedPeriodDebt[];
}): OpeningDebtResult {
  const chain = debtChain(input);
  if (!chain.ok) return chain;
  return { ok: true, value: replayDebt(chain.base, chain.periods) };
}

// ───────────── Cumulative figures (A6: customer templates) ─────────────

/** "2026-12" -> "2027-01". */
export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** Value of one confirmed billing month (HSTT totals). */
export interface ConfirmedPeriodValue {
  month: string;
  beforeTax: number;
  afterTax: number;
}

export interface Cumulative {
  /** Number of this payment period: hand-made invoices + confirmed months before + 1. */
  periodNo: number;
  /** Value up to the end of the previous period. */
  previous: { beforeTax: number; afterTax: number };
}

export type CumulativeResult =
  | { ok: true; value: Cumulative }
  /** missingMonth = the first month before `month` without a confirmed calculation; null = a hand-made month. */
  | { ok: false; missingMonth: string | null };

/**
 * Period number and value up to the end of the previous period, for the
 * "lũy kế" columns of customer templates (Thacons):
 * - months up to `handMadeUntil` (opening_debt_month) were invoiced by hand:
 *   one period per invoice of billing_debt_history, their value before tax
 *   taken back from the after-tax amount (÷ (1 + VAT), rounded per invoice);
 * - every later month before `month` must be confirmed (like the debt chain);
 *   without `handMadeUntil` the chain starts at the first confirmed month.
 * The after-tax value is the HSTT's (after its deductions, if any).
 */
export function cumulativeFor(input: {
  month: string;
  handMadeUntil: string | null;
  handInvoices: readonly number[];
  confirmed: readonly ConfirmedPeriodValue[];
  vatPercent: number;
}): CumulativeResult {
  const { month, handMadeUntil } = input;
  if (handMadeUntil && month <= handMadeUntil) return { ok: false, missingMonth: null };
  const byMonth = new Map<string, ConfirmedPeriodValue>();
  for (const p of input.confirmed) {
    if (p.month < month && (!handMadeUntil || p.month > handMadeUntil) && !byMonth.has(p.month)) byMonth.set(p.month, p);
  }
  const first = handMadeUntil ? nextMonth(handMadeUntil) : [...byMonth.keys()].sort()[0];
  let beforeTax = 0;
  let afterTax = 0;
  let periods = 0;
  for (const amount of input.handInvoices) {
    afterTax += amount;
    beforeTax += excelRound((amount * 100) / (100 + input.vatPercent));
    periods++;
  }
  if (first) {
    for (let m = first; m < month; m = nextMonth(m)) {
      const p = byMonth.get(m);
      if (!p) return { ok: false, missingMonth: m };
      beforeTax += p.beforeTax;
      afterTax += p.afterTax;
      periods++;
    }
  }
  return { ok: true, value: { periodNo: periods + 1, previous: { beforeTax, afterTax } } };
}
