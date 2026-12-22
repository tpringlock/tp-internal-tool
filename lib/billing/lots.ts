/**
 * A6 P3: the "theo lô giao" tables of customer templates (Thacons "Bảng xác
 * định giá trị" / "Bảng tổng hợp khối lượng"). A lot is one delivery
 * voucher; it lives over several periods and every period shows, per lot,
 * quantity, rent days and amount "lũy kế đến hết kỳ trước", "kỳ này" and
 * "lũy kế đến hết kỳ này", as the accountants do by hand.
 *
 * Lots are only a split of the engine lines (nothing is recomputed): each
 * "phát sinh +" line opens a lot, the opening line of a period is shared
 * among the lots still on site, and a return takes from the OLDEST lot first
 * (FIFO). Returns are separate rows under the lot they come from, so every
 * row is quantity × days × unit price. Σ lots = the engine's amount of the
 * item, checked by lotTable().
 */
import type { IsoDate, RentItemResult, RentLine } from "./types";

/** A lot still on site at the end of a period (carried into the next). */
export interface LotBalance {
  key: string;
  /** Delivery date as on the voucher. */
  date: IsoDate;
  ref: string;
  qty: number;
  /** First period month ("YYYY-MM") the lot was billed in, for the note ("HĐ 303"). */
  firstMonth: string | null;
}

/** One row of a period: the lot itself, or a return taken from it. */
export interface LotRow {
  kind: "lot" | "return";
  lotKey: string;
  /** Return rows: the return voucher's date and number. */
  date: IsoDate;
  ref: string;
  qty: number;
  days: number;
  amount: number;
}

export interface Figures {
  qty: number;
  days: number;
  amount: number;
}

export interface LotLine {
  key: string;
  date: IsoDate;
  ref: string;
  firstMonth: string | null;
  /** Opening stock nobody can trace to a delivery (before the first known period). */
  untracked: boolean;
  truoc: Figures;
  kyNay: Figures;
  luyKe: Figures;
  /** Returns of this period taken from the lot (qty < 0, amount < 0). */
  returns: LotRow[];
}

export interface ItemLots {
  name: string;
  unit: string;
  unitPrice: number;
  lots: LotLine[];
  truocAmount: number;
  kyNayAmount: number;
  luyKeAmount: number;
}

export interface LotPeriod {
  /** "YYYY-MM" of the period (null for a custom range). */
  month: string | null;
  from: IsoDate;
  items: RentItemResult[];
}

export class LotMismatchError extends Error {
  constructor(readonly item: string, readonly lotsAmount: number, readonly engineAmount: number) {
    super(`Chia lô của "${item}" lệch với bản tính: ${lotsAmount} khác ${engineAmount}.`);
    this.name = "LotMismatchError";
  }
}

const voucherDate = (l: RentLine): IsoDate => l.voucherDate ?? l.date;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Split one period of one item into lot rows. `carried` (oldest first) is
 * the lots still on site at the start; it is not modified. Returns the rows
 * and the lots still on site at the end (oldest first).
 */
export function splitPeriod(
  item: RentItemResult,
  carried: readonly LotBalance[],
  period: { month: string | null; from: IsoDate },
): { rows: LotRow[]; closing: LotBalance[] } {
  const open = carried.filter((b) => b.qty > 0).map((b) => ({ ...b }));
  const rows: LotRow[] = [];
  const lots = [...open];

  for (const l of item.lines) {
    if (l.kind === "ton-dau-ky") {
      const opening = l.openingQty ?? l.qty;
      let left = opening;
      const perUnit = l.qty !== 0 ? l.amount / l.qty : 0;
      for (const b of lots) {
        if (left <= 0) break;
        const q = Math.min(b.qty, left);
        if (q !== b.qty) b.qty = q; // fewer on site than carried: keep the oldest
        rows.push({ kind: "lot", lotKey: b.key, date: b.date, ref: b.ref, qty: q, days: l.days, amount: q * perUnit });
        left -= q;
      }
      // Lots carried but no longer in the opening stock (data changed since).
      for (const b of lots) if (!rows.some((r) => r.lotKey === b.key)) b.qty = 0;
      if (left > 0) {
        // Opening stock with no known delivery (before the first tracked period).
        const key = `dau:${period.from}`;
        const lot: LotBalance = { key, date: period.from, ref: "", qty: left, firstMonth: period.month };
        lots.unshift(lot);
        rows.push({ kind: "lot", lotKey: key, date: period.from, ref: "", qty: left, days: l.days, amount: left * perUnit });
      }
      continue;
    }
    if (l.qty > 0) {
      const key = `${voucherDate(l)}|${l.ref}|${lots.length}`;
      lots.push({ key, date: voucherDate(l), ref: l.ref, qty: l.qty, firstMonth: period.month });
      rows.push({ kind: "lot", lotKey: key, date: voucherDate(l), ref: l.ref, qty: l.qty, days: l.days, amount: l.amount });
      continue;
    }
    if (l.qty < 0) {
      // Return: oldest lot first. The amount is split by quantity.
      let left = -l.qty;
      const perUnit = l.amount / l.qty; // ≥ 0
      const takes: { lot: LotBalance; q: number }[] = [];
      for (const b of lots) {
        if (left <= 0) break;
        if (b.qty <= 0) continue;
        const q = Math.min(b.qty, left);
        takes.push({ lot: b, q });
        left -= q;
      }
      if (left > 0) {
        // More returned than on site (MISA data error): book it on the newest lot.
        const last = lots.at(-1);
        if (last) takes.push({ lot: last, q: left });
      }
      let booked = 0;
      takes.forEach(({ lot, q }, i) => {
        lot.qty -= q;
        const amount = i === takes.length - 1 ? l.amount - booked : -q * perUnit;
        booked += amount;
        rows.push({ kind: "return", lotKey: lot.key, date: voucherDate(l), ref: l.ref, qty: -q, days: l.days, amount });
      });
    }
  }
  return { rows, closing: lots.filter((b) => b.qty > 0) };
}

/**
 * The lot table of the current period: previous periods (oldest first, as
 * they were billed) give "lũy kế đến hết kỳ trước", the current one "kỳ
 * này". Throws LotMismatchError when the rows of an item do not add up to
 * the engine's amount (would be a bug: the split only moves amounts).
 */
export function lotTable(previous: readonly LotPeriod[], current: LotPeriod): ItemLots[] {
  const carried = new Map<string, LotBalance[]>();
  const before = new Map<string, Map<string, Figures & { date: IsoDate; ref: string; firstMonth: string | null }>>();

  const run = (p: LotPeriod) =>
    p.items.map((item) => {
      const { rows, closing } = splitPeriod(item, carried.get(item.name) ?? [], p);
      carried.set(item.name, closing);
      const sum = rows.reduce((s, r) => s + r.amount, 0);
      if (Math.abs(sum - item.amount) > 0.01) throw new LotMismatchError(item.name, sum, item.amount);
      return { item, rows, closing };
    });

  for (const p of previous) {
    for (const { item, rows, closing } of run(p)) {
      const m = before.get(item.name) ?? new Map();
      before.set(item.name, m);
      for (const r of rows) {
        const f = m.get(r.lotKey) ?? { qty: 0, days: 0, amount: 0, date: r.date, ref: r.ref, firstMonth: p.month };
        if (r.kind === "lot") f.days += r.days;
        f.amount += r.amount;
        m.set(r.lotKey, f);
      }
      for (const f of m.values()) f.qty = 0;
      for (const b of closing) {
        const f = m.get(b.key);
        if (f) f.qty = b.qty;
      }
    }
  }

  return run(current).map(({ item, rows, closing }) => {
    const prev = before.get(item.name) ?? new Map();
    const keys = [...new Set([...prev.keys(), ...rows.map((r) => r.lotKey)])];
    const lots: LotLine[] = keys.map((key) => {
      const p = prev.get(key);
      const own = rows.filter((r) => r.lotKey === key);
      const base = own.find((r) => r.kind === "lot");
      const returns = own.filter((r) => r.kind === "return");
      const kyNay: Figures = {
        qty: base?.qty ?? 0,
        days: base?.days ?? 0,
        amount: round2(own.reduce((s, r) => s + r.amount, 0)),
      };
      const truoc: Figures = { qty: p?.qty ?? 0, days: p?.days ?? 0, amount: round2(p?.amount ?? 0) };
      const end = closing.find((b) => b.key === key)?.qty ?? 0;
      return {
        key,
        date: p?.date ?? base?.date ?? returns[0]?.date ?? current.from,
        ref: p?.ref ?? base?.ref ?? "",
        firstMonth: p?.firstMonth ?? current.month,
        untracked: key.startsWith("dau:"),
        truoc,
        kyNay,
        luyKe: { qty: end, days: truoc.days + kyNay.days, amount: round2(truoc.amount + kyNay.amount) },
        returns,
      };
    });
    // Lots that ended before this period and had nothing this period stay (they carry money "trước").
    lots.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const sum = (f: (l: LotLine) => number) => round2(lots.reduce((s, l) => s + f(l), 0));
    return {
      name: item.name,
      unit: item.unit,
      unitPrice: item.unitPrice,
      lots,
      truocAmount: sum((l) => l.truoc.amount),
      kyNayAmount: sum((l) => l.kyNay.amount),
      luyKeAmount: sum((l) => l.luyKe.amount),
    };
  });
}

/** "- Lô giao 29/08 (TC-TL-01)" / "- Tồn đầu kỳ 26/09". */
export function lotLabel(l: Pick<LotLine, "date" | "ref" | "untracked">): string {
  const d = `${l.date.slice(8, 10)}/${l.date.slice(5, 7)}`;
  if (l.untracked) return `- Tồn đầu kỳ ${d}`;
  return l.ref ? `- Lô giao ${d} (${l.ref})` : `- Lô giao ${d}`;
}

/** "- Trả 12/10 (TL-03)". */
export function returnLabel(r: Pick<LotRow, "date" | "ref">): string {
  const d = `${r.date.slice(8, 10)}/${r.date.slice(5, 7)}`;
  return r.ref ? `- Trả ${d} (${r.ref})` : `- Trả ${d}`;
}
