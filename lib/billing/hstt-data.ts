/**
 * HSTT data rules shared by the pages, the server actions and the download
 * route (client-safe: no exceljs, no Supabase).
 *   - periodEditBlock: who/when the per-period inputs may be edited (lock);
 *   - confirmedDebts / openingDebtInfo: opening debt from confirmed periods;
 *   - hsttTransportRows: transport lines printed on the HSTT;
 *   - hsttMissing: what is missing before an HSTT can be generated.
 */
import type { BillingCalcStatus, BillingTransportPrice, BillingTransportChargeMode } from "@/lib/db/types";
import { toAmount } from "./amounts";
import {
  computeHsttTotals,
  openingDebtFor,
  previousMonth,
  type ConfirmedPeriodDebt,
  type ConfirmedPeriodValue,
  type HsttTransport,
} from "./hstt-totals";

/**
 * "1.550.000.000" / "1 550 000 000" / "1,550,000,000" -> 1550000000.
 * Dots, commas and spaces are thousand separators (amounts are whole VND).
 * Empty -> null; anything else that is not a whole number -> NaN.
 */
export function parseMoney(text: string): number | null {
  const s = text.replace(/[\s.,]/g, "");
  if (s === "") return null;
  return /^-?\d+$/.test(s) ? Number(s) : Number.NaN;
}

/**
 * paid_in_period to save. XNCN flow sends the payment rows: their sum. ĐCCN
 * flow sends one total, but a period that already has rows keeps their sum
 * (rows are only edited in the XNCN flow).
 */
export function periodPaid(p: {
  sent: number;
  rows: readonly { amount: number }[] | undefined;
  savedRows: readonly { amount: number }[];
}): number {
  const sum = (rs: readonly { amount: number }[]) => rs.reduce((s, r) => s + r.amount, 0);
  if (p.rows) return sum(p.rows);
  return p.savedRows.length ? sum(p.savedRows) : p.sent;
}

export type PeriodEditBlock = "viewer" | "notMonth" | "demo" | "voided" | "locked";

/**
 * Why the period inputs (transport, deductions, payment, opening debt) of a
 * calculation cannot be edited, or null when they can. Once ANY calculation
 * of the period is confirmed the period is locked; voiding that confirmation
 * (admin) unlocks it.
 */
export function periodEditBlock(p: {
  canEdit: boolean;
  status: BillingCalcStatus;
  periodMonth: string | null;
  isDemo: boolean;
  /** A confirmed calculation exists for this contract + period start. */
  confirmedForPeriod: boolean;
}): PeriodEditBlock | null {
  if (!p.canEdit) return "viewer";
  if (!p.periodMonth) return "notMonth";
  if (p.isDemo) return "demo";
  if (p.status === "voided") return "voided";
  if (p.confirmedForPeriod || p.status === "confirmed") return "locked";
  return null;
}

/** Saved transport row of a period, as stored (billing_period_transport). */
export interface SavedPeriodTransport {
  transport_price_id: string;
  trips: number | null;
  cumulative_trips: number | null;
  unit_price: number;
  charge_mode: BillingTransportChargeMode;
  note: string;
}

export interface HsttTransportRow extends HsttTransport {
  priceId: string;
}

/**
 * Transport lines of a period: every ACTIVE vehicle of the contract's price
 * list (a vehicle without data prints an empty line, like the hand-made file),
 * plus inactive ones that have data for the period. Price-list order; a saved
 * row keeps the price it was entered with.
 */
export function hsttTransportRows(
  prices: readonly BillingTransportPrice[],
  saved: readonly SavedPeriodTransport[],
  previousTrips: ReadonlyMap<string, number> = new Map(),
): HsttTransportRow[] {
  const byPrice = new Map(saved.map((s) => [s.transport_price_id, s]));
  return [...prices]
    .filter((p) => p.active || byPrice.has(p.id))
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "vi"))
    .map((p) => {
      const s = byPrice.get(p.id);
      return {
        priceId: p.id,
        name: p.name,
        unit: p.unit,
        unitPrice: s ? s.unit_price : p.unit_price,
        trips: s?.trips ?? null,
        cumulativeTrips: s?.cumulative_trips ?? null,
        previousTrips: previousTrips.get(p.id) ?? 0,
        chargeMode: s?.charge_mode ?? "now",
        note: s?.note ?? "",
      };
    });
}

/**
 * Trips per vehicle (transport price id) of the confirmed billing periods
 * before `periodFrom`, hand-made months (<= handMadeUntil) left out.
 */
export function previousTripsByPrice(p: {
  periodFrom: string;
  handMadeUntil: string | null;
  confirmed: readonly { period_month: string | null; period_from: string }[];
  inputs: readonly {
    period_from: string;
    transport: readonly Pick<SavedPeriodTransport, "transport_price_id" | "trips">[];
  }[];
}): Map<string, number> {
  const counted = new Set(
    p.confirmed
      .filter((c) => c.period_month && c.period_from < p.periodFrom)
      .filter((c) => !p.handMadeUntil || c.period_month! > p.handMadeUntil)
      .map((c) => c.period_from),
  );
  const out = new Map<string, number>();
  for (const i of p.inputs) {
    if (!counted.has(i.period_from)) continue;
    for (const t of i.transport) out.set(t.transport_price_id, (out.get(t.transport_price_id) ?? 0) + (t.trips ?? 0));
  }
  return out;
}

interface ConfirmedCalcsInput {
  vatPercent: number;
  calcs: readonly { period_month: string | null; period_from: string; total_amount: number | string }[];
  inputs: readonly {
    period_from: string;
    paid_in_period: number;
    opening_debt_override: number | null;
    transport: readonly Pick<SavedPeriodTransport, "trips" | "unit_price" | "charge_mode">[];
    deductions: readonly { amount: number }[];
  }[];
}

/** HSTT totals of each confirmed billing-month calculation, with its period input. */
function confirmedPeriods(p: ConfirmedCalcsInput) {
  const inputs = new Map(p.inputs.map((i) => [i.period_from, i]));
  return p.calcs
    .filter((c): c is typeof c & { period_month: string } => !!c.period_month)
    .map((c) => {
      const i = inputs.get(c.period_from);
      const totals = computeHsttTotals({
        equipment: toAmount(c.total_amount),
        transport: (i?.transport ?? []).map((t) => ({
          name: "",
          unit: "",
          unitPrice: t.unit_price,
          trips: t.trips,
          cumulativeTrips: null,
          chargeMode: t.charge_mode,
          note: "",
        })),
        vatPercent: p.vatPercent,
        deductions: (i?.deductions ?? []).map((d) => ({ label: "", amount: d.amount })),
      });
      return { month: c.period_month, totals, input: i };
    });
}

/**
 * Confirmed calculations of a contract (billing months) + their period inputs
 * -> the debt chain entries (after-tax total, payment, typed opening debt).
 */
export function confirmedDebts(p: ConfirmedCalcsInput): ConfirmedPeriodDebt[] {
  return confirmedPeriods(p).map(({ month, totals, input }) => ({
    month,
    afterTax: totals.afterTax,
    paid: input?.paid_in_period ?? 0,
    openingOverride: input?.opening_debt_override ?? null,
  }));
}

/** Same calculations -> their value before / after tax, for the cumulative figures (A6). */
export function confirmedValues(p: ConfirmedCalcsInput): ConfirmedPeriodValue[] {
  return confirmedPeriods(p).map(({ month, totals }) => ({
    month,
    beforeTax: totals.beforeTax,
    afterTax: totals.afterTax,
  }));
}

/**
 * The contract's advances an HSTT may show: those paid by the end of its
 * period (an undated advance always counts). A tranche paid later belongs to
 * a later HSTT (Thacons: 40.000.000 on 28/08 for kỳ 01, 76.000.000 on 08/10
 * from kỳ 02 on).
 */
export function advancesUpTo<T extends { paid_on: string | null }>(advances: readonly T[], periodTo: string): T[] {
  return advances.filter((a) => a.paid_on === null || a.paid_on <= periodTo);
}

export type OpeningDebtSource =
  | { kind: "override" }
  /** Closing debt of the confirmed calculation of `month`. */
  | { kind: "previous"; month: string }
  /** The contract's opening balance, at the end of `month`. */
  | { kind: "initial"; month: string }
  /** `month` = first unconfirmed month of the chain; null = no starting balance. */
  | { kind: "missing"; month: string | null }
  /** A month done by hand (up to the contract's opening month `month`): no HSTT. */
  | { kind: "manual"; month: string };

export function openingDebtInfo(p: {
  month: string;
  override: number | null;
  opening: { amount: number; month: string } | null;
  confirmed: readonly ConfirmedPeriodDebt[];
}): { value: number | null; source: OpeningDebtSource } {
  if (p.override !== null) return { value: p.override, source: { kind: "override" } };
  if (p.opening && p.month <= p.opening.month) {
    return { value: null, source: { kind: "manual", month: p.opening.month } };
  }
  const r = openingDebtFor({ month: p.month, opening: p.opening, confirmed: p.confirmed });
  if (!r.ok) return { value: null, source: { kind: "missing", month: r.missingMonth } };
  // The month after the opening month always starts from the opening balance.
  const prev = previousMonth(p.month);
  const afterOpening = !p.opening || prev > p.opening.month;
  return {
    value: r.value,
    source: afterOpening && p.confirmed.some((c) => c.month === prev)
      ? { kind: "previous", month: prev }
      : { kind: "initial", month: p.opening!.month },
  };
}

export interface HsttContextData {
  calcStatus: BillingCalcStatus;
  periodMonth: string | null;
  isDemo: boolean;
  company: { ten_in_hoa: string; mst: string; so_tk: string; dai_dien: string } | null;
  hstt: { contract_date: string | null; du_an_ten: string } | null;
  contractNo: string;
  customer: { ten_in_hoa: string; ten_thuong: string; mst: string } | null;
  openingValue: number | null;
  openingSource: OpeningDebtSource;
  /** The contract's opening_debt_month: months up to it were done by hand. */
  openingMonth: string | null;
}

/** A missing piece, as a key of the "Hstt.missing" messages (+ values). */
export interface HsttMissing {
  key: string;
  values?: Record<string, string>;
}

const COMPANY_REQUIRED = ["ten_in_hoa", "mst", "so_tk", "dai_dien"] as const;
const CUSTOMER_REQUIRED = ["ten_in_hoa", "ten_thuong"] as const;

/**
 * Everything that stops an HSTT from being generated, in display order.
 *
 * A calculation over a custom date range (no billing month, A4) gets an HSTT
 * without the debt statement: it is never confirmed (only billing months
 * are) and stays out of the debt chain, so it only needs not to be voided,
 * and no opening debt.
 */
export function hsttMissing(d: HsttContextData): HsttMissing[] {
  const range = !d.periodMonth;
  // A month done by hand already has its HSTT: nothing else matters.
  if (d.periodMonth && d.openingMonth && d.periodMonth <= d.openingMonth) {
    return [{ key: "manualPeriod", values: { month: d.periodMonth } }];
  }
  const out: HsttMissing[] = [];
  if (range) {
    if (d.calcStatus === "voided") out.push({ key: "voided" });
  } else if (d.calcStatus !== "confirmed") {
    out.push({ key: "notConfirmed" });
  }
  if (d.isDemo) out.push({ key: "demo" });

  if (!d.company) out.push({ key: "company" });
  else {
    for (const f of COMPANY_REQUIRED) if (!d.company[f].trim()) out.push({ key: "companyField", values: { field: f } });
  }

  if (!d.hstt) out.push({ key: "contractHstt" });
  else {
    if (!d.hstt.contract_date) out.push({ key: "contractDate" });
    if (!d.hstt.du_an_ten.trim()) out.push({ key: "projectName" });
  }
  if (!d.contractNo.trim()) out.push({ key: "contractNo" });

  if (!d.customer) out.push({ key: "customer" });
  else {
    for (const f of CUSTOMER_REQUIRED) if (!d.customer[f].trim()) out.push({ key: "customerField", values: { field: f } });
  }

  if (!range && d.openingValue === null) {
    const m = d.openingSource.kind === "missing" ? d.openingSource.month : null;
    out.push(m ? { key: "openingMissingMonth", values: { month: m } } : { key: "openingNone" });
  }
  return out;
}

/**
 * A missing piece as text, through the "Hstt" messages: field names via
 * "fields.<name>", months as MM/YYYY.
 */
export function missingMessage(
  t: (key: string, values?: Record<string, string>) => string,
  m: HsttMissing,
): string {
  const values = m.values ? { ...m.values } : undefined;
  if (values?.field) values.field = t(`fields.${values.field}`);
  if (values?.month) values.month = `${values.month.slice(5, 7)}/${values.month.slice(0, 4)}`;
  return t(`missing.${m.key}`, values);
}
