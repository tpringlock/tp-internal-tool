/**
 * Gap between an invoice made by hand and the formula (docs/billing-rules.md
 * section 7c). The formula is the default; when an invoice differs, this
 * says which known case explains it, so the accountant knows whether the
 * invoice was a deliberate concession (a "flexible" case, reproduced with an
 * existing direct edit) or a mistake.
 *
 * A case explains the gap when the before-tax gap is a whole number of
 * "units" of it: N days of the opening stock, N days of one voucher, N days
 * of every line, N trips of one vehicle. The invoice's before-tax value is
 * taken back from its after-tax amount, so ±1đ is tolerated.
 */
import { excelRound } from "./hstt-totals";
import type { IsoDate, RentItemResult } from "./types";

export interface GapTransport {
  name: string;
  trips: number;
  unitPrice: number;
}

export interface BillGapInput {
  /** Engine result of the period (the formula). */
  items: readonly RentItemResult[];
  transport: readonly GapTransport[];
  vatPercent: number;
  /** After-tax amount of the invoice. */
  invoiceAfterTax: number;
}

/** What a direct edit in the app changes to reproduce the case. */
export type GapEdit = "excluded-range" | "voucher-date" | "transport-trips" | "deduction";

export type GapCase =
  /** The opening stock billed for `days` fewer days (negative: more). */
  | { kind: "opening-days"; days: number; perDay: number; edit: GapEdit }
  /** One voucher billed for `days` fewer days (negative: more). */
  | { kind: "voucher-days"; ref: string; date: IsoDate; days: number; perDay: number; edit: GapEdit }
  /** Every line billed for `days` fewer days (a shorter period, days off). */
  | { kind: "period-days"; days: number; perDay: number; edit: GapEdit }
  /** `trips` fewer trips of one vehicle (negative: more). */
  | { kind: "transport-trips"; name: string; trips: number; unitPrice: number; edit: GapEdit }
  /** No known case: a discount given by hand, or a mistake. */
  | { kind: "unknown"; edit: GapEdit };

export interface BillGap {
  formulaBeforeTax: number;
  formulaAfterTax: number;
  invoiceBeforeTax: number;
  /** Formula − invoice, before tax (positive: the invoice is lower). */
  gapBeforeTax: number;
  gapAfterTax: number;
  /** Empty when the invoice matches the formula. */
  cases: GapCase[];
}

const MAX_DAYS = 31;
const MAX_TRIPS = 10;

/** N in [-max, max] \ {0} with |gap − N × unit| ≤ 1, or null. */
function multipleOf(gap: number, unit: number, max: number): number | null {
  if (unit === 0) return null;
  const n = Math.round(gap / unit);
  if (n === 0 || Math.abs(n) > max) return null;
  return Math.abs(gap - n * unit) <= 1 ? n : null;
}

/** Amount one day adds for a line: quantity on site × unit price. */
const dayValue = (qty: number, unitPrice: number) => qty * unitPrice;

export function explainBillGap(input: BillGapInput): BillGap {
  const equipment = input.items.reduce((s, i) => s + i.amount, 0);
  const transport = input.transport.reduce((s, t) => s + t.trips * t.unitPrice, 0);
  const formulaBeforeTax = excelRound(equipment + transport);
  const formulaAfterTax = formulaBeforeTax + excelRound((formulaBeforeTax * input.vatPercent) / 100);
  const invoiceBeforeTax = excelRound((input.invoiceAfterTax * 100) / (100 + input.vatPercent));
  const gapBeforeTax = formulaBeforeTax - invoiceBeforeTax;
  const gapAfterTax = formulaAfterTax - input.invoiceAfterTax;
  const base = { formulaBeforeTax, formulaAfterTax, invoiceBeforeTax, gapBeforeTax, gapAfterTax };
  if (gapAfterTax === 0 || Math.abs(gapBeforeTax) <= 1) return { ...base, cases: [] };

  let opening = 0;
  let every = 0;
  const vouchers = new Map<string, { ref: string; date: IsoDate; perDay: number }>();
  for (const item of input.items) {
    for (const l of item.lines) {
      const v = dayValue(l.qty, item.unitPrice);
      every += v;
      if (l.kind === "ton-dau-ky") {
        opening += v;
        continue;
      }
      const date = l.voucherDate ?? l.date;
      const key = `${l.ref}|${date}`;
      const cur = vouchers.get(key) ?? { ref: l.ref, date, perDay: 0 };
      cur.perDay += v;
      vouchers.set(key, cur);
    }
  }

  /** Day cases explaining `gap` (opening stock, one voucher, every line). */
  const dayCases = (gap: number): GapCase[] => {
    const out: GapCase[] = [];
    const days = multipleOf(gap, opening, MAX_DAYS);
    if (days !== null) out.push({ kind: "opening-days", days, perDay: opening, edit: "excluded-range" });
    for (const v of vouchers.values()) {
      const n = multipleOf(gap, v.perDay, MAX_DAYS);
      if (n !== null) out.push({ kind: "voucher-days", ref: v.ref, date: v.date, days: n, perDay: v.perDay, edit: "voucher-date" });
    }
    if (every !== opening) {
      const n = multipleOf(gap, every, MAX_DAYS);
      if (n !== null) out.push({ kind: "period-days", days: n, perDay: every, edit: "excluded-range" });
    }
    return out;
  };
  const tripCase = (t: GapTransport, trips: number): GapCase => ({
    kind: "transport-trips",
    name: t.name,
    trips,
    unitPrice: t.unitPrice,
    edit: "transport-trips",
  });

  const cases: GapCase[] = dayCases(gapBeforeTax);
  for (const t of input.transport) {
    const n = multipleOf(gapBeforeTax, t.unitPrice, MAX_TRIPS);
    if (n !== null) cases.push(tripCase(t, n));
  }
  // Two causes at once: N trips of one vehicle + a day case (a hand-made
  // period with no trip entered yet and one day less, like invoice 329).
  if (cases.length === 0) {
    search: for (const t of input.transport) {
      // Fewest trips first: ±1, ±2, …
      for (const n of Array.from({ length: MAX_TRIPS * 2 }, (_, i) => (i % 2 ? 1 : -1) * (Math.floor(i / 2) + 1))) {
        if (t.unitPrice === 0) continue;
        const rest = gapBeforeTax - n * t.unitPrice;
        const days = Math.abs(rest) <= 1 ? [] : dayCases(rest);
        if (Math.abs(rest) <= 1 || days.length) {
          cases.push(tripCase(t, n), ...days);
          break search;
        }
      }
    }
  }
  if (cases.length === 0) cases.push({ kind: "unknown", edit: "deduction" });
  return { ...base, cases };
}
