import { addDays } from "./dates";
import type { IsoDate, Period } from "./types";

/**
 * Rules of a manual voucher date (A2), shared by the "Sửa ngày" dialog and
 * the server action. Client-safe (no engine, no exceljs).
 *
 * The accountant enters the date the way the customer says it:
 *   - delivery ("giao"): "tính tiền từ ngày X"      -> engine date X;
 *   - return ("tra"):    "tính tiền đến hết ngày X" -> engine date X + 1
 *     (the engine bills the delivery day and not the return day).
 * The row stores the engine date (billing_voucher_overrides.new_date).
 */

export type VoucherDirection = "giao" | "tra";

export function directionOf(qty: number): VoucherDirection {
  return qty < 0 ? "tra" : "giao";
}

/** Engine date for the date the accountant entered. */
export function newDateFor(direction: VoucherDirection, chargeDate: IsoDate): IsoDate {
  return direction === "tra" ? addDays(chargeDate, 1) : chargeDate;
}

/** The date to show in the dialog for an engine date (inverse of newDateFor). */
export function chargeDateFor(direction: VoucherDirection, engineDate: IsoDate): IsoDate {
  return direction === "tra" ? addDays(engineDate, -1) : engineDate;
}

export type VoucherDateProblem = "outsidePeriod" | "sameAsOriginal" | "onVoucherDate";

/**
 * The entered date must stay in the period of the calculation it was set
 * from (the voucher's own period), and must actually change something:
 * differ from the engine date the contract's day rule gives (`ruleDate`, A3;
 * the voucher date itself by default). A manual date equal to the voucher
 * date is refused too ("onVoucherDate"): 0048 stores only new_date <>
 * original_date, which matters only when the day rule moved the voucher.
 */
export function checkVoucherDate(p: {
  period: Period;
  originalDate: IsoDate;
  direction: VoucherDirection;
  chargeDate: IsoDate;
  ruleDate?: IsoDate;
}): VoucherDateProblem | null {
  if (p.chargeDate < p.period.from || p.chargeDate > p.period.to) return "outsidePeriod";
  if (p.originalDate < p.period.from || p.originalDate > p.period.to) return "outsidePeriod";
  const newDate = newDateFor(p.direction, p.chargeDate);
  if (newDate === (p.ruleDate ?? p.originalDate)) return "sameAsOriginal";
  if (newDate === p.originalDate) return "onVoucherDate";
  return null;
}

/** A date inside a confirmed period of the contract cannot be changed (also a DB trigger, 0048). */
export function lockedByConfirmed(
  confirmed: readonly { period_from: IsoDate; period_to: IsoDate }[],
  dates: readonly IsoDate[],
): boolean {
  return confirmed.some((c) => dates.some((d) => d >= c.period_from && d <= c.period_to));
}
