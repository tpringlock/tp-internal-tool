import { addDays, daysInclusive, formatVnDate } from "./dates";
import { normalizeCode } from "./misa-parser";
import { computeRentFromLedger } from "./engine";
import type { ContractConfig, IsoDate, Ledger, LedgerMovement, Period, RentInput, RentResult } from "./types";

/**
 * Which date each voucher is billed on (A7, A2), applied to the ledger BEFORE
 * the engine runs, so engine.ts / merge-ledgers.ts stay untouched:
 *
 *   - basis "posting": Ngày hạch toán (every calculation made before 0048);
 *   - basis "document": Ngày chứng từ (A7, new calculations);
 *   - a manual override of the voucher (A2) wins over both.
 *
 * MISA lists a voucher in the file of its POSTING month, so a voucher dated
 * 24/11 but posted 03/12 is only in the December file: callers load the
 * month after the period too when it exists (monthsForLag) and warn when it
 * doesn't. Posting and document dates more than MAX_DATE_LAG_DAYS apart get
 * a warning (probably a typo).
 *
 * Pure, no I/O. The same function serves the calculation, the verify script,
 * the reports and the alerts, so they all agree.
 */

export type DateBasis = "posting" | "document";

/** Agreed maximum gap between Ngày hạch toán and Ngày chứng từ (A7). */
export const MAX_DATE_LAG_DAYS = 14;

/** A row of billing_voucher_overrides (A2), as stored on a calculation. */
export interface VoucherOverride {
  so_ct: string;
  /** Voucher date before the override (its Ngày chứng từ). */
  original_date: IsoDate;
  /** Engine date: delivery = first billed day; return = first day NOT billed. */
  new_date: IsoDate;
  direction: "giao" | "tra";
  note: string;
}

/** A voucher of the contract's warehouse whose billing date is not its posting date. */
export interface VoucherAdjustment {
  soCt: string;
  postingDate: IsoDate;
  docDate: IsoDate;
  /** Date the engine sees. */
  date: IsoDate;
  override: VoucherOverride | null;
}

export interface DatedLedger {
  ledger: Ledger;
  adjustments: VoucherAdjustment[];
  warnings: string[];
}

const keyOf = (soCt: string, date: IsoDate) => `${normalizeCode(soCt)}|${date}`;

/** The date a movement is billed on, before any override. */
export function baseDate(m: Pick<LedgerMovement, "date" | "docDate">, basis: DateBasis): IsoDate {
  return basis === "document" ? (m.docDate ?? m.date) : m.date;
}

/**
 * The ledger with each movement's `date` replaced by its billing date.
 * `kho` limits adjustments, overrides and warnings to the contract's
 * warehouse (other warehouses are re-dated too, silently, so a merged
 * multi-contract ledger stays consistent).
 */
export function applyVoucherDates(
  ledger: Ledger,
  opts: { basis: DateBasis; overrides?: readonly VoucherOverride[]; kho?: string },
): DatedLedger {
  const kho = opts.kho === undefined ? null : normalizeCode(opts.kho);
  const overrides = new Map((opts.overrides ?? []).map((o) => [keyOf(o.so_ct, o.original_date), o]));
  const used = new Set<string>();
  const adjustments = new Map<string, VoucherAdjustment>();
  const lagged = new Map<string, { soCt: string; posting: IsoDate; doc: IsoDate; days: number }>();

  const movements = ledger.movements.map((m) => {
    const base = baseDate(m, opts.basis);
    const mine = kho === null || m.kho === kho;
    const key = keyOf(m.soCt, base);
    const ov = mine ? overrides.get(key) : undefined;
    const date = ov ? ov.new_date : base;
    if (mine) {
      if (ov) used.add(key);
      const doc = m.docDate ?? m.date;
      if (date !== m.date || ov) {
        adjustments.set(`${key}|${m.date}`, { soCt: m.soCt, postingDate: m.date, docDate: doc, date, override: ov ?? null });
      }
      const gap = Math.abs(daysInclusive(m.date, doc) - 1);
      if (opts.basis === "document" && gap > MAX_DATE_LAG_DAYS) lagged.set(`${m.soCt}|${m.date}|${doc}`, { soCt: m.soCt, posting: m.date, doc, days: gap });
    }
    return date === m.date ? m : { ...m, date };
  });

  const warnings: string[] = [];
  for (const l of lagged.values()) {
    warnings.push(
      `Phiếu ${l.soCt}: ngày chứng từ ${formatVnDate(l.doc)} cách ngày hạch toán ${formatVnDate(l.posting)} ` +
        `${l.days} ngày (quá ${MAX_DATE_LAG_DAYS} ngày), kiểm tra lại ngày trên MISA.`,
    );
  }
  for (const [key, o] of overrides) {
    if (used.has(key) || o.original_date < ledger.from || o.original_date > ledger.to) continue;
    warnings.push(
      `Phiếu ${o.so_ct} ngày ${formatVnDate(o.original_date)} có ngày sửa tay nhưng không còn trong file MISA, ` +
        `ngày sửa tay không được áp dụng.`,
    );
  }
  return { ledger: { ...ledger, movements }, adjustments: [...adjustments.values()], warnings };
}

/** "tính từ 05/11" / "tính đến hết 22/11" for an override. */
export function overrideLabel(o: Pick<VoucherOverride, "direction" | "new_date">): string {
  return o.direction === "giao"
    ? `tính từ ${formatVnDate(o.new_date)}`
    : `tính đến hết ${formatVnDate(addDays(o.new_date, -1))}`;
}

/**
 * Marks the engine's lines with what A7/A2 changed: the posting date when it
 * differs, the override and its note (also appended to `explain`). Lines are
 * matched by voucher number + engine date. Mutates and returns `result`.
 */
export function annotateVoucherDates(result: RentResult, adjustments: readonly VoucherAdjustment[]): RentResult {
  if (adjustments.length === 0) return result;
  const byLine = new Map<string, VoucherAdjustment>();
  for (const a of adjustments) {
    const k = keyOf(a.soCt, a.date);
    const prev = byLine.get(k);
    // One voucher posted on two dates is unusual; keep the override if any.
    if (!prev || (!prev.override && a.override)) byLine.set(k, a);
  }
  for (const item of result.items) {
    for (const line of item.lines) {
      if (line.kind !== "phat-sinh") continue;
      const a = byLine.get(keyOf(line.ref, line.date));
      if (!a) continue;
      if (a.postingDate !== line.date) line.postingDate = a.postingDate;
      if (a.override) {
        line.manualDate = { originalDate: a.override.original_date, direction: a.override.direction, note: a.override.note };
        line.explain += ` (sửa tay: ${overrideLabel(a.override)})`;
      }
    }
  }
  return result;
}

export interface DatedRentOptions {
  excludedRanges?: RentInput["excludedRanges"];
  basis: DateBasis;
  overrides?: readonly VoucherOverride[];
}

/**
 * computeRentFromLedger with A7/A2 applied: re-date the contract's vouchers,
 * run the engine, mark the lines. Warnings: the date warnings first, then
 * the engine's. With basis "posting" and no override this is exactly
 * computeRentFromLedger (calculations made before 0048).
 */
export function computeRentWithDates(
  ledger: Ledger,
  contract: ContractConfig,
  period: Period,
  opts: DatedRentOptions,
): RentResult {
  const dated = applyVoucherDates(ledger, { basis: opts.basis, overrides: opts.overrides, kho: contract.misaKho });
  const result = computeRentFromLedger(dated.ledger, contract, period, opts.excludedRanges);
  annotateVoucherDates(result, dated.adjustments);
  result.warnings.unshift(...dated.warnings);
  return result;
}
