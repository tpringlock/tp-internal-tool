import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  BillingContract,
  BillingContractAdvance,
  BillingContractHstt,
  BillingDebtHistory,
  BillingPeriodDeduction,
  BillingPeriodInput,
  BillingPeriodPayment,
  BillingRentCalculation,
  CompanyProfile,
  Database,
} from "@/lib/db/types";
import {
  advancesUpTo,
  confirmedDebts,
  confirmedValues,
  hsttMissing,
  hsttTransportRows,
  openingDebtInfo,
  previousTripsByPrice,
  type HsttMissing,
  type HsttTransportRow,
  type OpeningDebtSource,
  type SavedPeriodTransport,
} from "./hstt-data";
import {
  closingDebt,
  computeHsttTotals,
  cumulativeFor,
  debtChain,
  type CumulativeResult,
  type HsttTotals,
} from "./hstt-totals";
import { debtHistoryTotal, type DebtHistory, type DebtHistoryLine, type LedgerPayment, type LedgerPeriod } from "./hstt-ledger";
import type { HsttCustomer, HsttInput } from "./hstt-export";
import { BEN_A_COLUMNS, partnerAsBenA, type BenAPartner } from "@/lib/partners/partner-fields";

export interface HsttContext {
  calc: BillingRentCalculation;
  contract: BillingContract;
  hstt: BillingContractHstt | null;
  /** Bên A: the contract's partner (clients, 0050) in the HSTT shape. */
  customer: HsttCustomer | null;
  company: CompanyProfile | null;
  advances: BillingContractAdvance[];
  /** The period's saved inputs (shared by every calculation of the period). */
  periodInput: BillingPeriodInput | null;
  transport: HsttTransportRow[];
  deductions: BillingPeriodDeduction[];
  /** This period's payment rows (0046); empty = one paid_in_period total. */
  payments: BillingPeriodPayment[];
  /** A confirmed calculation exists for this contract + period start. */
  confirmedForPeriod: boolean;
  vatPercent: number;
  /** Opening debt computed from the chain (ignoring this period's own override). */
  chainOpening: { value: number | null; source: OpeningDebtSource };
  /** Opening debt actually used (the period's override if any). */
  opening: { value: number | null; source: OpeningDebtSource };
  totals: HsttTotals;
  closing: number | null;
  /** XNCN lines before this period (null when the opening debt is not known). */
  history: DebtHistory | null;
  /** Same, ignoring this period's typed opening debt (the form toggles it). */
  chainHistory: DebtHistory | null;
  /**
   * The hand-kept lines (0047) do not add up to opening_debt any more (it was
   * changed after they were saved): they are left out, and the XNCN is refused.
   */
  debtHistoryMismatch: { total: number; expected: number } | null;
  /** Period number + value before this period (A6); null for a custom date range. */
  cumulative: CumulativeResult | null;
  missing: HsttMissing[];
}

/**
 * Everything the HSTT block of a calculation page and the HSTT download need,
 * read through the RLS-bound client (so it doubles as an access check).
 * Null when the calculation is missing or not visible.
 */
export async function loadHsttContext(
  supabase: SupabaseClient<Database>,
  calcId: string,
): Promise<HsttContext | null> {
  const { data: calc } = await supabase.from("billing_rent_calculations").select("*").eq("id", calcId).maybeSingle();
  if (!calc) return null;
  const cid = calc.contract_id;

  const [
    { data: contract },
    { data: hstt },
    { data: company },
    { data: prices },
    { data: advances },
    { data: confirmedCalcs },
    { data: inputs },
    { data: historyRows },
  ] = await Promise.all([
    supabase.from("billing_contracts").select("*").eq("id", cid).maybeSingle(),
    supabase.from("billing_contract_hstt").select("*").eq("contract_id", cid).maybeSingle(),
    supabase.from("company_profile").select("*").eq("id", 1).maybeSingle(),
    supabase.from("billing_transport_prices").select("*").eq("contract_id", cid),
    supabase.from("billing_contract_advances").select("*").eq("contract_id", cid).order("sort_order"),
    supabase
      .from("billing_rent_calculations")
      .select("period_month, period_from, total_amount")
      .eq("contract_id", cid)
      .eq("status", "confirmed")
      .not("period_month", "is", null),
    supabase.from("billing_period_inputs").select("*").eq("contract_id", cid),
    supabase.from("billing_debt_history").select("*").eq("contract_id", cid).order("kind").order("sort_order"),
  ]);
  if (!contract) return null;

  const inputIds = (inputs ?? []).map((i) => i.id);
  const [{ data: partner }, { data: transportRows }, { data: deductionRows }, { data: paymentRows }] = await Promise.all([
    hstt?.client_id
      ? supabase.from("clients").select(BEN_A_COLUMNS).eq("id", hstt.client_id).maybeSingle<BenAPartner>()
      : Promise.resolve({ data: null }),
    inputIds.length
      ? supabase.from("billing_period_transport").select("*").in("period_input_id", inputIds)
      : Promise.resolve({ data: [] }),
    inputIds.length
      ? supabase.from("billing_period_deductions").select("*").in("period_input_id", inputIds).order("sort_order")
      : Promise.resolve({ data: [] }),
    inputIds.length
      ? supabase.from("billing_period_payments").select("*").in("period_input_id", inputIds).order("sort_order")
      : Promise.resolve({ data: [] }),
  ]);
  const customer = partner ? partnerAsBenA(partner) : null;

  const transportBy = Map.groupBy(transportRows ?? [], (r) => r.period_input_id);
  const deductionsBy = Map.groupBy(deductionRows ?? [], (r) => r.period_input_id);
  const paymentsBy = Map.groupBy(
    (paymentRows ?? []).map((r) => ({ ...r, amount: Number(r.amount) })),
    (r) => r.period_input_id,
  );
  const inputByFrom = new Map((inputs ?? []).map((i) => [i.period_from, i]));
  const monthFrom = new Map((confirmedCalcs ?? []).map((c) => [c.period_month, c.period_from]));
  /** XNCN data of a period input: its invoice and payment rows. */
  const ledgerExtras = (i: BillingPeriodInput | null | undefined): Omit<LedgerPeriod, "month" | "afterTax" | "paid"> => ({
    invoiceNo: i?.invoice_no ?? "",
    invoiceDate: i?.invoice_date ?? null,
    payments: i ? toLedgerPayments(paymentsBy.get(i.id) ?? []) : [],
  });
  const vatPercent = hstt ? Number(hstt.vat_percent) : 8;

  const confirmedInput = {
    vatPercent,
    calcs: confirmedCalcs ?? [],
    inputs: (inputs ?? []).map((i) => ({
      period_from: i.period_from,
      paid_in_period: Number(i.paid_in_period),
      opening_debt_override: i.opening_debt_override === null ? null : Number(i.opening_debt_override),
      transport: (transportBy.get(i.id) ?? []).map((t) => ({ ...t, unit_price: Number(t.unit_price) })),
      deductions: (deductionsBy.get(i.id) ?? []).map((d) => ({ amount: Number(d.amount) })),
    })),
  };
  const confirmed = confirmedDebts(confirmedInput);
  // Period number and "lũy kế" of customer templates (A6); a range has none.
  const cumulative = calc.period_month
    ? cumulativeFor({
        month: calc.period_month,
        handMadeUntil: hstt?.opening_debt_month ?? null,
        handInvoices: (historyRows ?? []).filter((r) => r.kind === "invoice").map((r) => Number(r.amount)),
        confirmed: confirmedValues(confirmedInput),
        vatPercent,
      })
    : null;

  // A custom date range (A4) has no period data, even when it starts on a period's first day.
  const range = !calc.period_month;
  const periodInput = range ? null : ((inputs ?? []).find((i) => i.period_from === calc.period_from) ?? null);
  const saved: SavedPeriodTransport[] = periodInput
    ? (transportBy.get(periodInput.id) ?? []).map((t) => ({ ...t, unit_price: Number(t.unit_price) }))
    : [];
  const transport = hsttTransportRows(
    (prices ?? []).map((p) => ({ ...p, unit_price: Number(p.unit_price) })),
    saved,
    range
      ? new Map()
      : previousTripsByPrice({
          periodFrom: calc.period_from,
          handMadeUntil: hstt?.opening_debt_month ?? null,
          confirmed: confirmedCalcs ?? [],
          inputs: (inputs ?? []).map((i) => ({ period_from: i.period_from, transport: transportBy.get(i.id) ?? [] })),
        }),
  );
  const deductions = periodInput
    ? (deductionsBy.get(periodInput.id) ?? []).map((d) => ({ ...d, amount: Number(d.amount) }))
    : [];

  const openingBalance =
    hstt && hstt.opening_debt !== null && hstt.opening_debt_month
      ? { amount: Number(hstt.opening_debt), month: hstt.opening_debt_month }
      : null;
  const missingNoMonth = { value: null, source: { kind: "missing", month: null } as OpeningDebtSource };
  const chainOpening = calc.period_month
    ? openingDebtInfo({ month: calc.period_month, override: null, opening: openingBalance, confirmed })
    : missingNoMonth;
  const override = periodInput?.opening_debt_override;
  const opening =
    override !== null && override !== undefined
      ? { value: Number(override), source: { kind: "override" } as OpeningDebtSource }
      : chainOpening;

  const totals = computeHsttTotals({
    equipment: calc.result.totalAmount,
    transport,
    vatPercent,
    deductions: deductions.map((d) => ({ label: d.label, amount: d.amount })),
  });
  const paid = periodInput ? Number(periodInput.paid_in_period) : 0;
  const closing = opening.value === null ? null : closingDebt({ opening: opening.value, incurred: totals.afterTax, paid });

  // XNCN: the same chain the opening debt was replayed from; a typed opening
  // debt of this period starts the statement at this period.
  // The hand-kept lines detail opening_debt: only when they still add up to it.
  const historyLines = toDebtHistoryLines(historyRows ?? []);
  const historyTotal = debtHistoryTotal(historyLines);
  const debtHistoryMismatch =
    historyLines.length && openingBalance && historyTotal !== openingBalance.amount
      ? { total: historyTotal, expected: openingBalance.amount }
      : null;
  let chainHistory: DebtHistory | null = null;
  if (calc.period_month) {
    const chain = debtChain({ month: calc.period_month, opening: openingBalance, confirmed });
    if (chain.ok) {
      chainHistory = {
        base: chain.base,
        ...(chain.base.kind === "balance" && historyLines.length && !debtHistoryMismatch ? { baseLines: historyLines } : {}),
        periods: chain.periods.map((p) => ({
          month: p.month,
          afterTax: p.afterTax,
          paid: p.paid,
          ...ledgerExtras(inputByFrom.get(monthFrom.get(p.month) ?? "")),
        })),
      };
    }
  }
  const history: DebtHistory | null =
    calc.period_month && opening.value !== null && opening.source.kind === "override"
      ? { base: { kind: "override", month: calc.period_month, amount: opening.value }, periods: [] }
      : chainHistory;

  const missing = hsttMissing({
    calcStatus: calc.status,
    periodMonth: calc.period_month,
    isDemo: contract.is_demo,
    company,
    hstt,
    contractNo: contract.contract_no,
    customer,
    openingValue: opening.value,
    openingSource: opening.source,
    openingMonth: hstt?.opening_debt_month ?? null,
  });

  return {
    calc,
    contract,
    hstt,
    customer: customer ?? null,
    company,
    advances: (advances ?? []).map((a) => ({ ...a, amount: Number(a.amount) })),
    periodInput,
    transport,
    deductions,
    payments: periodInput ? (paymentsBy.get(periodInput.id) ?? []) : [],
    confirmedForPeriod: !range && (confirmedCalcs ?? []).some((c) => c.period_from === calc.period_from),
    vatPercent,
    chainOpening,
    opening,
    totals,
    closing,
    history,
    chainHistory,
    debtHistoryMismatch,
    cumulative,
    missing,
  };
}

/**
 * The export input of a complete context (call only when `missing` is
 * empty). A custom date range (A4) has month null and no debt figures: the
 * export leaves the debt statement out.
 */
export function toHsttInput(ctx: HsttContext): HsttInput {
  const { calc, contract, hstt, customer, company, periodInput } = ctx;
  const range = !calc.period_month;
  if (!hstt || !customer || !company || (!range && ctx.opening.value === null)) {
    throw new Error("HSTT context is incomplete.");
  }
  const reasons = [...new Set(calc.excluded_ranges.map((r) => r.reason.trim()).filter(Boolean))];
  return {
    month: calc.period_month,
    period: { from: calc.period_from, to: calc.period_to },
    company,
    customer,
    contract: {
      type: hstt.contract_type,
      no: contract.contract_no,
      date: hstt.contract_date,
      duAnTen: hstt.du_an_ten,
      duAnDiaChi: hstt.du_an_dia_chi,
      canCuOverride: hstt.can_cu_override,
      vatPercent: ctx.vatPercent,
    },
    items: calc.result.items,
    excludedReason: reasons.join("; "),
    cumulative: ctx.cumulative?.ok ? ctx.cumulative.value : null,
    cumulativeMissingMonth: ctx.cumulative && !ctx.cumulative.ok ? ctx.cumulative.missingMonth : null,
    transport: ctx.transport,
    deductions: ctx.deductions.map((d) => ({ label: d.label, amount: d.amount })),
    debt: {
      advances: advancesUpTo(ctx.advances, calc.period_to).map((a) => a.amount),
      advanceDates: advancesUpTo(ctx.advances, calc.period_to).map((a) => a.paid_on),
      advancesNote: hstt.advances_note,
      opening: ctx.opening.value ?? 0,
      paid: periodInput ? Number(periodInput.paid_in_period) : 0,
      ...(ctx.history ? { history: ctx.history } : {}),
      invoiceNo: periodInput?.invoice_no ?? "",
      invoiceDate: periodInput?.invoice_date ?? null,
      payments: toLedgerPayments(ctx.payments),
    },
  };
}

/** Hand-kept lines in print order: invoices, then payments, each by sort order. */
export function toDebtHistoryLines(
  rows: readonly Pick<BillingDebtHistory, "kind" | "happened_on" | "doc_no" | "description" | "amount" | "sort_order">[],
): DebtHistoryLine[] {
  return [...rows]
    .sort((a, b) => (a.kind === b.kind ? a.sort_order - b.sort_order : a.kind === "invoice" ? -1 : 1))
    .map((r) => ({ kind: r.kind, date: r.happened_on, docNo: r.doc_no, text: r.description, amount: Number(r.amount) }));
}

export function toLedgerPayments(rows: readonly Pick<BillingPeriodPayment, "paid_on" | "description" | "amount">[]): LedgerPayment[] {
  return rows.map((r) => ({ date: r.paid_on, text: r.description, amount: Number(r.amount) }));
}
