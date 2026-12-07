import { describe, expect, it } from "vitest";
import { chargeDateFor, checkVoucherDate, directionOf, lockedByConfirmed, newDateFor } from "./voucher-overrides";

const period = { from: "2026-10-26", to: "2026-11-25" };

describe("voucher date rules (A2)", () => {
  it("stores the engine date: a return billed through 22/11 is dated 23/11", () => {
    expect(newDateFor("tra", "2026-11-22")).toBe("2026-11-23");
    expect(newDateFor("giao", "2026-11-05")).toBe("2026-11-05");
    expect(chargeDateFor("tra", "2026-11-23")).toBe("2026-11-22");
    expect(directionOf(-4)).toBe("tra");
    expect(directionOf(4)).toBe("giao");
  });

  it("keeps the date inside the period and refuses a change that changes nothing", () => {
    const base = { period, originalDate: "2026-11-25", direction: "tra" as const };
    expect(checkVoucherDate({ ...base, chargeDate: "2026-11-22" })).toBeNull();
    // Billing a return through the last day is allowed (engine date = next period's first day).
    expect(checkVoucherDate({ ...base, chargeDate: "2026-11-25" })).toBeNull();
    expect(checkVoucherDate({ ...base, chargeDate: "2026-11-26" })).toBe("outsidePeriod");
    expect(checkVoucherDate({ ...base, chargeDate: "2026-11-24" })).toBe("sameAsOriginal");
    expect(checkVoucherDate({ period, originalDate: "2026-11-05", direction: "giao", chargeDate: "2026-11-05" })).toBe("sameAsOriginal");
    expect(checkVoucherDate({ period, originalDate: "2026-10-20", direction: "giao", chargeDate: "2026-10-27" })).toBe("outsidePeriod");
    // Day rule (A3): the contract bills deliveries from the next day.
    const moved = { period, originalDate: "2026-11-05", direction: "giao" as const, ruleDate: "2026-11-06" };
    expect(checkVoucherDate({ ...moved, chargeDate: "2026-11-06" })).toBe("sameAsOriginal");
    expect(checkVoucherDate({ ...moved, chargeDate: "2026-11-05" })).toBe("onVoucherDate");
    expect(checkVoucherDate({ ...moved, chargeDate: "2026-11-08" })).toBeNull();
  });

  it("is locked when one of the dates is in a confirmed period", () => {
    const confirmed = [{ period_from: "2026-09-26", period_to: "2026-10-25" }];
    expect(lockedByConfirmed(confirmed, ["2026-10-27", "2026-10-30"])).toBe(false);
    expect(lockedByConfirmed(confirmed, ["2026-10-27", "2026-10-25"])).toBe(true);
  });
});
