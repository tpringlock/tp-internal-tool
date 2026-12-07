import { addDays } from "./dates";
import type { IsoDate } from "./types";

/**
 * Per-contract day rule (A3): whether the delivery day and the return day of
 * a voucher are billed. Client-safe (no engine, no exceljs).
 *
 * The engine bills a delivery from its date and stops billing a return ON its
 * date (the return day is not billed). Other rules are applied by moving the
 * voucher's date before the engine runs (ledger-dates.ts):
 *   - delivery day not billed: the delivery is billed from the next day;
 *   - return day billed:       the return is deducted from the next day.
 * A voucher on the last day of the period moves into the next period, which
 * then bills it from its first day.
 *
 * Default = how it has always been billed (Việt Panel): delivery day billed,
 * return day not.
 */
export interface DayRules {
  countDeliveryDay: boolean;
  countReturnDay: boolean;
}

export const DEFAULT_DAY_RULES: DayRules = { countDeliveryDay: true, countReturnDay: false };

/** What a day rule did to one voucher. */
export type DayRuleShift = "next-day-delivery" | "count-return-day";

/** The rules stored on a contract or a calculation (rows from before 0048 have none: the default). */
export function dayRulesOf(row: { count_delivery_day?: boolean | null; count_return_day?: boolean | null }): DayRules {
  return {
    countDeliveryDay: row.count_delivery_day ?? DEFAULT_DAY_RULES.countDeliveryDay,
    countReturnDay: row.count_return_day ?? DEFAULT_DAY_RULES.countReturnDay,
  };
}

export function isDefaultDayRules(r: DayRules): boolean {
  return r.countDeliveryDay === DEFAULT_DAY_RULES.countDeliveryDay && r.countReturnDay === DEFAULT_DAY_RULES.countReturnDay;
}

/** The shift a voucher of net quantity `qty` (+ delivery, − return) gets, if any. */
export function dayRuleShift(qty: number, rules: DayRules): DayRuleShift | null {
  if (qty > 0 && !rules.countDeliveryDay) return "next-day-delivery";
  if (qty < 0 && rules.countReturnDay) return "count-return-day";
  return null;
}

/** Engine date of a voucher dated `date` under the rules. */
export function dayRuleDate(date: IsoDate, qty: number, rules: DayRules): IsoDate {
  return dayRuleShift(qty, rules) ? addDays(date, 1) : date;
}
