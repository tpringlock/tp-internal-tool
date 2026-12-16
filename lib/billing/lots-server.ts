import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BillingHandPeriod, Database } from "@/lib/db/types";
import { explainBillGap, type BillGap } from "./bill-gaps";
import { dayRulesOf } from "./day-rules";
import type { HsttLots } from "./hstt-export";
import { nextMonth } from "./hstt-totals";
import { computeRentWithDates } from "./ledger-dates";
import { LotMismatchError, lotTable, type LotPeriod } from "./lots";
import { MAX_DATE_LAG_DAYS, lagMonths, monthsCovering, pickMonthFilesWithLag } from "./month-files";
import { loadActiveMonthUploads } from "./month-files-server";
import { contractPeriod, rangesForPeriod } from "./periods";
import { loadContract, loadMergedLedger } from "./server";
import type { ContractConfig, DateRange, RentItemResult } from "./types";
import { loadVoucherOverrides } from "./voucher-overrides-server";

type Client = SupabaseClient<Database>;

/** A period billed by hand, rebuilt from the MISA files by the formula and compared with its invoice. */
export interface HandPeriodCheck {
  month: string;
  period: { from: string; to: string };
  invoiceNo: string;
  invoiceAfterTax: number;
  /** The adjustments saved for it (billing_hand_periods), if any. */
  saved: BillingHandPeriod | null;
  gap: BillGap;
}

export type LotLoad = { ok: true; lots: HsttLots; handPeriods: HandPeriodCheck[] } | { ok: false; error: string };

const prevMonth = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
};

/** Every vehicle of the contract with the trips saved for a hand-made period (0 when none). */
export function handTransport(
  vehicles: readonly { name: string; unit_price: number | string }[],
  row: Pick<BillingHandPeriod, "transport"> | null,
): { name: string; trips: number; unitPrice: number }[] {
  const saved = row?.transport ?? [];
  const out = vehicles.map((v) => {
    const s = saved.find((x) => x.name === v.name);
    return { name: v.name, trips: s?.trips ?? 0, unitPrice: Number(s?.unit_price ?? v.unit_price) };
  });
  // Trips saved for a vehicle no longer in the price list still count.
  for (const s of saved) {
    if (!out.some((o) => o.name === s.name)) out.push({ name: s.name, trips: s.trips, unitPrice: Number(s.unit_price) });
  }
  return out;
}

/**
 * The periods billed by hand before the web: as many months as the invoices
 * kept in the debt history (0047), ending at opening_debt_month. Each is
 * rebuilt from the active MISA month files with the contract's current
 * prices, day rule and manual voucher dates, minus the days not billed
 * (global/contract ranges + its billing_hand_periods row), and compared with
 * its invoice (bill-gaps.ts). Needs a billing viewer; the MISA files are
 * downloaded with the service role after the rows were read through RLS.
 */
export async function loadHandPeriods(
  supabase: Client,
  args: { contractId: string; handMadeUntil: string | null; vatPercent: number },
): Promise<{ ok: true; periods: (HandPeriodCheck & { items: RentItemResult[] })[] } | { ok: false; error: string }> {
  if (!args.handMadeUntil) return { ok: true, periods: [] };
  const [{ data: invoices }, { data: saved }, loaded, { data: rangeRows }, { data: vehicles }] = await Promise.all([
    supabase
      .from("billing_debt_history")
      .select("happened_on, doc_no, amount, sort_order")
      .eq("contract_id", args.contractId)
      .eq("kind", "invoice")
      .order("happened_on", { nullsFirst: true })
      .order("sort_order"),
    supabase.from("billing_hand_periods").select("*").eq("contract_id", args.contractId),
    loadContract(supabase, args.contractId),
    supabase
      .from("billing_excluded_ranges")
      .select("date_from, date_to, reason, contract_id")
      .or(`contract_id.is.null,contract_id.eq.${args.contractId}`),
    supabase.from("billing_transport_prices").select("name, unit_price, sort_order").eq("contract_id", args.contractId).order("sort_order"),
  ]);
  const list = invoices ?? [];
  if (list.length === 0) return { ok: true, periods: [] };
  if (!loaded) return { ok: false, error: "Không đọc được hợp đồng." };
  if (!loaded.config) return { ok: false, error: loaded.configError ?? "Bảng giá chưa gộp được." };
  const config: ContractConfig = loaded.config;
  const contract = loaded.contract;

  const months: string[] = [];
  for (let m = args.handMadeUntil; months.length < list.length; m = prevMonth(m)) months.unshift(m);
  const periods = months.map((m) => contractPeriod(m, contract.period_start_day, contract.contract_start));
  const fileMonths = [...new Set(periods.flatMap((p) => [...monthsCovering(p), ...lagMonths(p, MAX_DATE_LAG_DAYS)]))];

  try {
    const [active, overrides] = await Promise.all([
      loadActiveMonthUploads(supabase, fileMonths),
      loadVoucherOverrides(supabase, args.contractId),
    ]);
    const out: (HandPeriodCheck & { items: RentItemResult[] })[] = [];
    for (let i = 0; i < months.length; i++) {
      const month = months[i];
      const period = periods[i];
      const pick = pickMonthFilesWithLag(period, active, MAX_DATE_LAG_DAYS);
      if (pick.error) return { ok: false, error: `Kỳ làm tay ${month.slice(5)}/${month.slice(0, 4)}: ${pick.error}` };
      const ledger = await loadMergedLedger(pick.files);
      const row = (saved ?? []).find((s) => s.period_month === month) ?? null;
      const excluded: DateRange[] = [...rangesForPeriod(rangeRows ?? [], period), ...(row?.excluded_ranges ?? [])];
      const result = computeRentWithDates(ledger, config, period, {
        excludedRanges: excluded,
        basis: "document",
        overrides,
        dayRules: dayRulesOf(contract),
      });
      const invoice = list[i];
      out.push({
        month,
        period,
        invoiceNo: invoice.doc_no,
        invoiceAfterTax: Number(invoice.amount),
        saved: row,
        items: result.items,
        gap: explainBillGap({
          items: result.items,
          transport: handTransport(vehicles ?? [], row),
          vatPercent: args.vatPercent,
          invoiceAfterTax: Number(invoice.amount),
        }),
      });
    }
    return { ok: true, periods: out };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Không tính lại được kỳ làm tay: ${msg}` };
  }
}

/**
 * The lot tables of a confirmed billing-month calculation (sheet:theo-lo):
 * the hand-made periods rebuilt from MISA, then every confirmed period up to
 * the one before, then this one; plus the contract quantities (0057).
 */
export async function loadLots(
  supabase: Client,
  ctx: {
    calc: { contract_id: string; period_month: string | null; period_from: string; result: { items: RentItemResult[] }; contract_snapshot: ContractConfig };
    handMadeUntil: string | null;
    contractRentDays: number | null;
    vatPercent: number;
  },
): Promise<LotLoad> {
  const month = ctx.calc.period_month;
  if (!month) return { ok: false, error: "bản tính theo khoảng ngày không có bảng theo lô" };
  if (ctx.handMadeUntil && month <= ctx.handMadeUntil) return { ok: false, error: "kỳ này là kỳ làm tay" };
  const contractId = ctx.calc.contract_id;

  const [hand, { data: confirmed }, { data: quantities }] = await Promise.all([
    loadHandPeriods(supabase, { contractId, handMadeUntil: ctx.handMadeUntil, vatPercent: ctx.vatPercent }),
    supabase
      .from("billing_rent_calculations")
      .select("period_month, period_from, result")
      .eq("contract_id", contractId)
      .eq("status", "confirmed")
      .lt("period_month", month)
      .order("period_month"),
    supabase.from("billing_contract_quantities").select("ma_vt, qty").eq("contract_id", contractId),
  ]);
  if (!hand.ok) return hand;

  const previous: LotPeriod[] = hand.periods.map((p) => ({ month: p.month, from: p.period.from, items: p.items }));
  const byMonth = new Map((confirmed ?? []).map((c) => [c.period_month, c]));
  const first = ctx.handMadeUntil ? nextMonth(ctx.handMadeUntil) : (confirmed ?? [])[0]?.period_month;
  if (first) {
    for (let m = first; m < month; m = nextMonth(m)) {
      const c = byMonth.get(m);
      if (!c) return { ok: false, error: `tháng ${m.slice(5)}/${m.slice(0, 4)} chưa có bản tính đã xác nhận` };
      previous.push({ month: m, from: c.period_from, items: (c.result as { items: RentItemResult[] }).items });
    }
  }

  // Contract quantities by HSTT line: Σ of the rows of the line's MISA codes.
  const contractQty: Record<string, number> = {};
  for (const item of ctx.calc.contract_snapshot.items) {
    const rows = (quantities ?? []).filter((q) => item.maHang.includes(q.ma_vt));
    if (rows.length) contractQty[item.name] = rows.reduce((s, q) => s + Number(q.qty), 0);
  }

  try {
    const table = lotTable(previous, { month, from: ctx.calc.period_from, items: ctx.calc.result.items });
    return { ok: true, lots: { table, contractQty, contractRentDays: ctx.contractRentDays }, handPeriods: hand.periods };
  } catch (e) {
    if (e instanceof LotMismatchError) return { ok: false, error: e.message };
    throw e;
  }
}
