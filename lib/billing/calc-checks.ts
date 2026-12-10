import { buildAlerts, type AlertContract, type BillingAlert } from "./alerts";
import { applyVoucherDates } from "./ledger-dates";
import { normalizeCode } from "./misa-parser";
import type { MisaCatalog } from "./misa-catalog";
import type { Ledger, Period } from "./types";

// A5: the alert-center checks for ONE contract, shown on the calculation
// screen ("Cần kiểm tra") and before calculating. Same rules as
// /billing/alerts (alerts.ts), limited to the contract's own warehouse:
//   negative_stock  its codes below 0 on some day of the period;
//   missing_price   codes with stock or movements and no price row (the
//                   calculation stops on these: checked before calculating);
//   not_in_misa /   its warehouse or priced codes missing from MISA, names
//   name_mismatch   or units different from MISA.
// "no_contract" never applies (the warehouse has this contract). Server-side
// only (alerts.ts pulls in the MISA parser). Checks only remind: they never
// block confirming (decided 10/12/2026).

export interface ContractChecksInput {
  /** Merged MISA ledger as parsed (dates by Ngày hạch toán). */
  ledger: Ledger;
  period: Period;
  contract: AlertContract;
  /** MISA catalog to compare names with, or null to skip those checks. */
  catalog: MisaCatalog | null;
}

/** The alerts of one contract's warehouse over a period, by Ngày chứng từ like the bills (A7). */
export function contractChecks(input: ContractChecksInput): BillingAlert[] {
  const kho = normalizeCode(input.contract.contract.misa_kho);
  return buildAlerts({
    // Manual dates (A2) are a billing agreement, not stock movements: as on /billing/alerts.
    ledger: applyVoucherDates(input.ledger, { basis: "document" }).ledger,
    period: input.period,
    contracts: [input.contract],
    catalog: input.catalog,
  }).filter((a) => a.kho === kho && a.kind !== "no_contract");
}
