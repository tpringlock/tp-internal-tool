import { describe, expect, it } from "vitest";
import { DEFAULT_DAY_RULES, dayRuleDate, dayRuleShift, dayRulesOf, isDefaultDayRules } from "./day-rules";

describe("day rules (A3)", () => {
  it("defaults to today's rule: delivery day billed, return day not", () => {
    expect(DEFAULT_DAY_RULES).toEqual({ countDeliveryDay: true, countReturnDay: false });
    expect(dayRulesOf({})).toEqual(DEFAULT_DAY_RULES);
    expect(dayRulesOf({ count_delivery_day: null, count_return_day: null })).toEqual(DEFAULT_DAY_RULES);
    expect(dayRulesOf({ count_delivery_day: false, count_return_day: true })).toEqual({ countDeliveryDay: false, countReturnDay: true });
    expect(isDefaultDayRules(DEFAULT_DAY_RULES)).toBe(true);
    expect(isDefaultDayRules({ countDeliveryDay: true, countReturnDay: true })).toBe(false);
  });

  it("moves a voucher to the next day only when its own day changes", () => {
    const all = { countDeliveryDay: false, countReturnDay: true };
    expect(dayRuleShift(5, DEFAULT_DAY_RULES)).toBeNull();
    expect(dayRuleShift(-5, DEFAULT_DAY_RULES)).toBeNull();
    expect(dayRuleShift(5, all)).toBe("next-day-delivery");
    expect(dayRuleShift(-5, all)).toBe("count-return-day");
    expect(dayRuleShift(0, all)).toBeNull();
    expect(dayRuleDate("2026-11-30", 5, all)).toBe("2026-12-01");
    expect(dayRuleDate("2026-11-30", -5, DEFAULT_DAY_RULES)).toBe("2026-11-30");
  });
});
