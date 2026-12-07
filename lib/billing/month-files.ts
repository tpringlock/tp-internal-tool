import { addDays, formatVnDate } from "./dates";
import { formatBillingMonth, nextMonth } from "./periods";
import type { IsoDate, Ledger, Period } from "./types";

// Rules for MISA source files stored by data month (feedback items 1, 1b;
// table billing_misa_month_files, 0035). Pure and client-safe.

/** "YYYY-MM" of an ISO date. */
export function monthOf(date: IsoDate): string {
  return date.slice(0, 7);
}

function lastDayOfMonth(month: string): IsoDate {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(d).padStart(2, "0")}`;
}

/**
 * Row 2 of a MISA "Sổ chi tiết vật tư hàng hóa" export names the warehouse
 * filter, e.g. "Kho: <<Tất cả>>, Tháng 9 năm 2026". Month files must cover
 * every warehouse. Returns an error message, or null when fine.
 */
export function checkMisaScope(title: string): string | null {
  const t = title.normalize("NFC");
  if (/Kho:\s*<<\s*Tất cả\s*>>/i.test(t)) return null;
  const kho = /Kho:\s*([^,]+)/i.exec(t)?.[1]?.trim();
  return kho
    ? `File chỉ có kho "${kho}". Hãy tải lại sổ chi tiết với Kho: <<Tất cả>>.`
    : `Không thấy "Kho: <<Tất cả>>" ở dòng 2 của file ("${title}"). Hãy tải lại sổ chi tiết với Kho: <<Tất cả>>.`;
}

export type MonthCheck = { ok: true; month: string } | { ok: false; error: string };

/**
 * The data month of a file covering [from, to], which must be exactly one
 * calendar month (01 -> last day). Same rule as billing_add_month_file.
 */
export function fullMonthOf(from: IsoDate, to: IsoDate): MonthCheck {
  const month = monthOf(from);
  const span = `${formatVnDate(from)} → ${formatVnDate(to)}`;
  if (from.slice(8) !== "01") {
    return { ok: false, error: `File bắt đầu ngày ${formatVnDate(from)}, không phải ngày 01 (kỳ của file: ${span}). File nguồn phải là trọn 1 tháng.` };
  }
  if (monthOf(to) !== month) {
    return { ok: false, error: `File trải qua nhiều tháng (${span}). Mỗi file nguồn chỉ được chứa đúng 1 tháng.` };
  }
  if (to !== lastDayOfMonth(month)) {
    return { ok: false, error: `File chỉ đến ngày ${formatVnDate(to)}, chưa hết tháng ${formatBillingMonth(month)} (kỳ của file: ${span}). File nguồn phải là trọn 1 tháng.` };
  }
  return { ok: true, month };
}

/** Both checks for an uploaded file: all warehouses, exactly one month. */
export function checkMonthFile(file: { title: string; from: IsoDate; to: IsoDate }): MonthCheck {
  const scope = checkMisaScope(file.title);
  if (scope) return { ok: false, error: scope };
  return fullMonthOf(file.from, file.to);
}

export interface MonthVersion {
  version: number;
  status: "active" | "superseded";
  /** Confirmed calculations that use this version's file. */
  confirmedUses: number;
}

export interface MonthUploadPlan {
  /** Version number the new file will get. */
  version: number;
  /** Version it replaces as the active one, or null for a new month. */
  replaces: number | null;
  /** The active version backs a confirmed calculation: only an admin may replace it. */
  needsAdmin: boolean;
}

/** What uploading one more file for a month does (mirrors billing_add_month_file, 0035). */
export function planMonthUpload(versions: readonly MonthVersion[]): MonthUploadPlan {
  const active = versions.find((v) => v.status === "active");
  return {
    version: Math.max(0, ...versions.map((v) => v.version)) + 1,
    replaces: active?.version ?? null,
    needsAdmin: !!active && active.confirmedUses > 0,
  };
}

/** Months between the first and last given month that have no file, oldest first. */
export function missingMonths(months: readonly string[]): string[] {
  if (months.length === 0) return [];
  const sorted = [...new Set(months)].sort();
  const have = new Set(sorted);
  const out: string[] = [];
  for (let m = sorted[0]; m <= sorted[sorted.length - 1]; m = nextMonth(m)) if (!have.has(m)) out.push(m);
  return out;
}

export interface PickerMonthRow {
  upload_id: string;
  month: string;
  version: number;
  status: "active" | "superseded";
}

/**
 * Files offered on the calculate form: the ACTIVE version of each month and
 * the legacy uploads (not month files); replaced versions are left out.
 * Each file gets its month/version (null for a legacy file) for its label.
 * Order is kept.
 */
export function uploadsForPicker<T extends { id: string }>(
  uploads: readonly T[],
  monthRows: readonly PickerMonthRow[],
): (T & { month: string | null; version: number | null })[] {
  const byUpload = new Map(monthRows.map((m) => [m.upload_id, m]));
  return uploads.flatMap((u) => {
    const m = byUpload.get(u.id);
    if (m && m.status !== "active") return [];
    return [{ ...u, month: m?.month ?? null, version: m?.version ?? null }];
  });
}

/** Distinct voucher numbers (Số chứng từ) in a parsed file. */
export function countVouchers(ledger: Pick<Ledger, "movements">): number {
  return new Set(ledger.movements.map((m) => m.soCt.trim()).filter(Boolean)).size;
}

/** Every month from the month of `from` to the month of `to`, oldest first. */
export function monthsCovering(period: Period): string[] {
  const last = monthOf(period.to);
  const out: string[] = [];
  for (let m = monthOf(period.from); m <= last; m = nextMonth(m)) out.push(m);
  return out;
}

/** Agreed maximum gap between Ngày hạch toán and Ngày chứng từ (A7). Client-safe home of the constant. */
export const MAX_DATE_LAG_DAYS = 14;

/**
 * Months next to the period that may hold its vouchers when billing by
 * Ngày chứng từ (A7): a voucher can be posted up to `lagDays` days before or
 * after its document date, and MISA lists it in the file of its posting
 * month. Not required: the calculation warns when one is missing.
 */
export function lagMonths(period: Period, lagDays: number): string[] {
  const needed = new Set(monthsCovering(period));
  return monthsCovering({ from: addDays(period.from, -lagDays), to: addDays(period.to, lagDays) }).filter(
    (m) => !needed.has(m),
  );
}

export interface ActiveMonthFile {
  month: string;
  upload_id: string;
  version: number;
}

export interface MonthFilePick<T extends ActiveMonthFile = ActiveMonthFile> {
  /** Months the period needs, oldest first. */
  months: string[];
  /** The active file of each needed month that has one, oldest first. */
  files: T[];
  /** Needed months without an active file. */
  missing: string[];
  /** "Thiếu file tháng 08/2026, 09/2026." or null when complete. */
  error: string | null;
}

/**
 * The month files a period needs (phase 2 merges them with mergeLedgers):
 * the active version of every month from the month containing `from` to the
 * month containing `to`. Missing months are reported, never skipped.
 */
export function pickMonthFiles<T extends ActiveMonthFile>(period: Period, active: readonly T[]): MonthFilePick<T> {
  const months = monthsCovering(period);
  const byMonth = new Map(active.map((f) => [f.month, f]));
  const files: T[] = [];
  const missing: string[] = [];
  for (const m of months) {
    const f = byMonth.get(m);
    if (f) files.push(f);
    else missing.push(m);
  }
  return {
    months,
    files,
    missing,
    error: missing.length > 0 ? `Thiếu file tháng ${missing.map(formatBillingMonth).join(", ")}.` : null,
  };
}

export interface LaggedMonthFilePick<T extends ActiveMonthFile = ActiveMonthFile> extends MonthFilePick<T> {
  /** Required + adjacent lag months that have a file, oldest first (contiguous, for mergeLedgers). */
  files: T[];
  /** Lag months (lagMonths) without an active file: late vouchers may be missing. */
  lagMissing: string[];
  /** Yellow warning for lagMissing, or null. Never blocks the calculation. */
  lagWarning: string | null;
}

/**
 * pickMonthFiles plus the months next to the period that may hold its late
 * vouchers (A7, lagMonths). Missing REQUIRED months are still an error;
 * missing lag months only give a warning. Lag files are added outward from
 * the period and stop at the first missing month, so the files stay
 * contiguous.
 */
export function pickMonthFilesWithLag<T extends ActiveMonthFile>(
  period: Period,
  active: readonly T[],
  lagDays: number,
): LaggedMonthFilePick<T> {
  const pick = pickMonthFiles(period, active);
  const lag = new Set(lagMonths(period, lagDays));
  const byMonth = new Map(active.map((f) => [f.month, f]));
  const before: T[] = [];
  const after: T[] = [];
  const first = pick.months[0];
  const last = pick.months[pick.months.length - 1];
  for (let m = previousMonthOf(first); lag.has(m) && byMonth.has(m); m = previousMonthOf(m)) before.unshift(byMonth.get(m)!);
  for (let m = nextMonth(last); lag.has(m) && byMonth.has(m); m = nextMonth(m)) after.push(byMonth.get(m)!);
  const taken = new Set([...before, ...after].map((f) => f.month));
  const lagMissing = [...lag].filter((m) => !taken.has(m)).sort();
  return {
    ...pick,
    files: [...before, ...pick.files, ...after],
    lagMissing,
    lagWarning:
      lagMissing.length > 0
        ? `Chưa có file tháng ${lagMissing.map(formatBillingMonth).join(", ")}: phiếu có ngày chứng từ trong kỳ ` +
          `nhưng hạch toán sang tháng đó sẽ chưa được tính. Tải file đó lên rồi tính lại.`
        : null,
  };
}

function previousMonthOf(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export interface SourceFile {
  upload_id: string;
  file_name: string | null;
  file_from: IsoDate | null;
  file_to: IsoDate | null;
  /** Month file: its month and version; null for a legacy (non-month) file. */
  month: string | null;
  version: number | null;
  /** The version has since been replaced by a newer upload of the month. */
  superseded: boolean;
  /** The upload row is gone (only possible for drafts). */
  deleted: boolean;
}

/**
 * The files a calculation was computed from, in the order of its
 * upload_ids, with month + version for month files (rows of 0035 are
 * immutable, so this is exactly what was used).
 */
export function describeSourceFiles(
  uploadIds: readonly string[],
  uploads: readonly { id: string; file_name: string; file_from: IsoDate; file_to: IsoDate }[],
  monthRows: readonly PickerMonthRow[],
): SourceFile[] {
  const up = new Map(uploads.map((u) => [u.id, u]));
  const mo = new Map(monthRows.map((m) => [m.upload_id, m]));
  return uploadIds.map((id) => {
    const u = up.get(id);
    const m = mo.get(id);
    return {
      upload_id: id,
      file_name: u?.file_name ?? null,
      file_from: u?.file_from ?? null,
      file_to: u?.file_to ?? null,
      month: m?.month ?? null,
      version: m?.version ?? null,
      superseded: m?.status === "superseded",
      deleted: !u,
    };
  });
}
