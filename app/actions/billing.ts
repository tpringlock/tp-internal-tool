"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireBillingUser, requireBillingViewer } from "@/lib/auth/dal";
import { logActivity } from "@/lib/activity";
import {
  billingContractSchema,
  billingExcludedRangeSchema,
  compareDemoSchema,
  computeRentSchema,
  translateFieldErrors,
  voucherDateDeleteSchema,
  voucherDateSchema,
} from "@/lib/validation";
import { checkVoucherDate, lockedByConfirmed, newDateFor } from "@/lib/billing/voucher-overrides";
import { computeRentWithDates, MAX_DATE_LAG_DAYS, type VoucherOverride } from "@/lib/billing/ledger-dates";
import { dayRuleDate, dayRulesOf } from "@/lib/billing/day-rules";
import { loadVoucherOverrides } from "@/lib/billing/voucher-overrides-server";
import {
  findUnknownCodes,
  warningsForWarehouse,
  type UnknownCode,
} from "@/lib/billing/ledger-checks";
import { rangesForPeriod } from "@/lib/billing/periods";
import { matchContractMonth, presetPeriodFor } from "@/lib/billing/period-presets";
import { lagMonths, monthsCovering, pickMonthFilesWithLag } from "@/lib/billing/month-files";
import { loadActiveMonthUploads } from "@/lib/billing/month-files-server";
import { amountForDb, hasFractionalQuantities } from "@/lib/billing/amounts";
import {
  BILLING_BUCKET,
  loadContract,
  loadDemoConfigs,
  loadMergedLedger,
} from "@/lib/billing/server";
import { compareContracts, type CompareSummary } from "@/lib/billing/compare";
import { formatVnDate } from "@/lib/billing/dates";
import { contractChecks } from "@/lib/billing/calc-checks";
import { contractLabel } from "@/lib/billing/queries";
import { buildMisaCatalog, mergeMisaCatalogs } from "@/lib/billing/misa-catalog";
import { loadActiveCatalog } from "@/lib/billing/month-files-server";
import type { BillingAlert } from "@/lib/billing/alert-list";
import type { Ledger } from "@/lib/billing/types";
import type { ContractConfig, Period } from "@/lib/billing/types";
import type { BillingContract, BillingPriceLine } from "@/lib/db/types";
import { SHOW_DEMO_COOKIE } from "@/lib/billing/queries";
import type { FormState } from "@/app/actions/auth";
import { thrownError, userError } from "@/lib/errors/user-error-server";

/** Postgres unique-violation error code. */
const UNIQUE_VIOLATION = "23505";
/** Postgres foreign-key-violation error code. */
const FK_VIOLATION = "23503";

/** Every billing page (sidebar counts live in the layout). */
function revalidateBilling() {
  revalidatePath("/billing", "layout");
}

// ---------------------------------------------------------------------------
// MISA uploads
// ---------------------------------------------------------------------------

// New uploads are month files only: see app/actions/billing-files.ts.

/**
 * Delete an uploaded MISA file (admin only; blocked if a confirmed calculation
 * uses it). For a month file, its version row goes too.
 */
export async function deleteMisaUpload(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireBillingUser();
  const t = await getTranslations("Billing");
  if (user.profile.role !== "admin") return { error: t("errAdminOnly") };

  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  // A month version must go first (FK). Its own trigger refuses when a
  // confirmed calculation uses it, and re-activates the newest remaining
  // version when the active one is deleted (0035).
  const { error: monthError } = await supabase.from("billing_misa_month_files").delete().eq("upload_id", id);
  if (monthError) return { error: await userError(monthError) };
  const { data, error } = await supabase
    .from("billing_misa_uploads")
    .delete()
    .eq("id", id)
    .select("id, storage_path, file_name");
  if (error) return { error: await userError(error) };
  if (!data || data.length === 0) return { error: t("errNotFound") };

  await createAdminClient().storage.from(BILLING_BUCKET).remove([data[0].storage_path]);
  await logActivity(supabase, {
    action: "billing.upload_deleted",
    entityType: "billing_upload",
    entityId: id,
    metadata: { file_name: data[0].file_name },
  });
  revalidateBilling();
  return { success: t("uploadDeleted") };
}

// ---------------------------------------------------------------------------
// Rent calculation
// ---------------------------------------------------------------------------

export interface ComputeState extends FormState {
  /** Codes the contract doesn't price or exclude; offered as "add to contract". */
  unknownCodes?: UnknownCode[];
  contractId?: string;
}

type CalcUpload = { id: string; storage_path: string; file_name: string };

/** What a calculation runs on, resolved from the calculate form. */
interface ComputeInput {
  contract: BillingContract;
  lines: BillingPriceLine[];
  config: ContractConfig;
  period: Period;
  month: string | null;
  uploads: CalcUpload[];
  fileWarnings: string[];
  source: "months" | "files";
}

/**
 * Read the calculate form: contract (with its price rows), period (preset +
 * month, or a custom range) and the MISA files (the ACTIVE month file of
 * every month the period touches, plus the month after it for late-posted
 * vouchers; or hand-picked legacy files). Returns a ComputeState to show when
 * something is missing. Shared by computeRent and precheckRent.
 */
async function resolveComputeInput(
  supabase: SupabaseServer,
  formData: FormData,
): Promise<{ input: ComputeInput } | { state: ComputeState }> {
  const t = await getTranslations("Billing");
  const mode = formData.get("mode") === "range" ? "range" : "preset";
  const parsed = computeRentSchema.safeParse({
    mode,
    contract_id: formData.get("contract_id"),
    source: formData.get("source") === "files" ? "files" : "months",
    start_day: formData.get("start_day"),
    months: formData.get("months"),
    month: formData.get("month"),
    date_from: formData.get("date_from"),
    date_to: formData.get("date_to"),
    upload_ids: formData.getAll("upload_ids").map(String),
  });
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { state: { fieldErrors: translateFieldErrors(tv, parsed.error) } };
  }
  const input = parsed.data;
  const contractId = input.contract_id;

  const loaded = await loadContract(supabase, contractId);
  if (!loaded) return { state: { error: t("errContractNotFound") } };
  const { contract, config, lines } = loaded;
  // Rows printed as one HSTT line disagree on price/unit: stop, say why.
  if (!config) return { state: { error: loaded.configError, contractId } };
  if (config.items.length === 0) return { state: { error: t("errNoItems"), contractId } };

  let period: Period;
  let month: string | null;
  try {
    if (input.mode === "preset") {
      ({ period, periodMonth: month } = presetPeriodFor(
        { start_day: input.start_day, months: input.months },
        input.month,
        contract,
      ));
    } else {
      period = { from: input.date_from, to: input.date_to };
      month = matchContractMonth(period, contract);
    }
  } catch (e) {
    return { state: { error: await thrownError(e, t("errComputeFailed")) } };
  }

  let uploads: CalcUpload[];
  const fileWarnings: string[] = [];
  if (input.source === "months") {
    let pick;
    try {
      // The months next to the period too: a voucher dated in the period may
      // be posted (and listed by MISA) in the month after it (A7).
      const months = [...monthsCovering(period), ...lagMonths(period, MAX_DATE_LAG_DAYS)];
      pick = pickMonthFilesWithLag(period, await loadActiveMonthUploads(supabase, months), MAX_DATE_LAG_DAYS);
    } catch (e) {
      // loadActiveMonthUploads rethrows database errors: never shown as is.
      return { state: { error: await thrownError(e) } };
    }
    if (pick.error) return { state: { error: pick.error, contractId } };
    if (pick.lagWarning) fileWarnings.push(pick.lagWarning);
    uploads = pick.files.map((f) => ({ id: f.upload_id, storage_path: f.storage_path, file_name: f.file_name }));
  } else {
    const { data } = await supabase
      .from("billing_misa_uploads")
      .select("id, storage_path, file_name, file_from")
      .in("id", input.upload_ids);
    if (!data || data.length !== input.upload_ids.length) {
      return { state: { error: t("errUploadNotFound") } };
    }
    uploads = [...data].sort((a, b) => (a.file_from < b.file_from ? -1 : 1));
  }

  return { input: { contract, lines, config, period, month, uploads, fileWarnings, source: input.source } };
}

/**
 * A5: the contract's alert-center checks for the calculation (calc-checks.ts),
 * against the MISA catalog of the active month files completed with the
 * calculation's own files (as /billing/alerts). Missing prices are left out:
 * they stop the calculation and are reported by findUnknownCodes. Reminders
 * only, so a failure here never stops the calculation: no checks then.
 */
async function checksFor(
  supabase: SupabaseServer,
  ledger: Ledger,
  args: { contract: BillingContract; lines: BillingPriceLine[]; period: Period },
): Promise<BillingAlert[] | undefined> {
  try {
    const active = await loadActiveCatalog(supabase, { fill: false });
    const own = buildMisaCatalog(ledger);
    return contractChecks({
      ledger,
      period: args.period,
      catalog: active.catalog ? mergeMisaCatalogs([own, active.catalog]) : own,
      contract: { contract: args.contract, label: contractLabel(args.contract), lines: args.lines },
    }).filter((a) => a.kind !== "missing_price");
  } catch (e) {
    console.error("[billing] checks failed", e);
    return undefined;
  }
}

/**
 * Calculate equipment rent for a contract over a preset period ("mẫu kỳ" +
 * month) or a custom date range, save it as a draft and open it. The MISA
 * data is the ACTIVE month file of every month the period touches, merged
 * with mergeLedgers; a missing month stops the calculation ("Thiếu file
 * tháng ..."). Hand-picked legacy files (`source: "files"`) remain as a
 * fallback. Only a period equal to the contract's own billing period gets a
 * period_month (confirmable, HSTT); anything else is a custom range. Any
 * engine/parser refusal is shown verbatim: it is safer to stop than to
 * under-bill silently.
 */
export async function computeRent(
  _prev: ComputeState,
  formData: FormData,
): Promise<ComputeState> {
  const user = await requireBillingUser();
  const supabase = await createClient();
  const resolved = await resolveComputeInput(supabase, formData);
  if ("state" in resolved) return resolved.state;
  const { input } = resolved;

  const saved = await computeAndSave(supabase, user.id, {
    contract: input.contract,
    lines: input.lines,
    config: input.config,
    period: input.period,
    month: input.month,
    uploads: input.uploads,
    fileWarnings: input.fileWarnings,
    logMetadata: { source: input.source },
  });
  if (!("id" in saved)) return saved;
  revalidateBilling();
  redirect(`/billing/calculations/${saved.id}`);
}

/** Result of checking a calculation before running it (A5). */
export interface PrecheckState {
  /** Same key the form sent, so a late answer for an older choice is ignored. */
  key: string;
  error?: string;
  /** Codes with stock or movements and no price: the calculation will stop. */
  unknownCodes?: UnknownCode[];
  contractId?: string;
  /** The contract's alert-center checks over the period. */
  checks?: BillingAlert[];
}

/**
 * A5: check a calculation before the accountant presses "Tính": read the same
 * MISA files, list the codes without a price (the calculation would stop) and
 * the contract's other alerts (negative stock in the period, codes / names
 * not matching MISA). Reads only, saves nothing.
 */
export async function precheckRent(key: string, formData: FormData): Promise<PrecheckState> {
  await requireBillingUser();
  const t = await getTranslations("Billing");
  const supabase = await createClient();
  const resolved = await resolveComputeInput(supabase, formData);
  if ("state" in resolved) {
    return { key, error: resolved.state.error ?? t("errComputeFailed"), contractId: resolved.state.contractId };
  }
  const { input } = resolved;
  try {
    const ledger = await loadMergedLedger(input.uploads);
    const unknownCodes = findUnknownCodes(ledger, input.config, input.period);
    const checks = await checksFor(supabase, ledger, input);
    return { key, unknownCodes, checks: checks ?? [], contractId: input.contract.id };
  } catch (e) {
    return { key, error: await thrownError(e, t("errComputeFailed")), contractId: input.contract.id };
  }
}


type SupabaseServer = Awaited<ReturnType<typeof createClient>>;

/**
 * Compute a contract's rent on the given MISA files and save it as a new
 * draft: by Ngày chứng từ (A7) with the contract's current manual voucher
 * dates (A2) and day rule (A3), all recorded on the row so the verify script
 * can recompute it. Used by computeRent and by every voucher-date change (which recomputes
 * on the same files). Returns the new id, or a ComputeState to show.
 */
async function computeAndSave(
  supabase: SupabaseServer,
  userId: string,
  args: {
    contract: BillingContract;
    /** The contract's price rows, for the A5 checks. */
    lines: BillingPriceLine[];
    config: ContractConfig;
    period: Period;
    month: string | null;
    uploads: CalcUpload[];
    /** Warnings about the files themselves (missing lag month), shown first. */
    fileWarnings: string[];
    logMetadata: Record<string, unknown>;
  },
): Promise<{ id: string } | ComputeState> {
  const t = await getTranslations("Billing");
  const { contract, config, period, month, uploads } = args;
  const contractId = contract.id;
  const uploadIds = uploads.map((u) => u.id);

  const { data: rangeRows } = await supabase
    .from("billing_excluded_ranges")
    .select("date_from, date_to, reason, contract_id")
    .or(`contract_id.is.null,contract_id.eq.${contractId}`);
  const excludedRanges = rangesForPeriod(rangeRows ?? [], period);

  const dayRules = dayRulesOf(contract);
  let overrides: VoucherOverride[];
  try {
    overrides = await loadVoucherOverrides(supabase, contractId);
  } catch (e) {
    return { error: await thrownError(e), contractId };
  }

  let result;
  try {
    const ledger = await loadMergedLedger(uploads);
    const unknownCodes = findUnknownCodes(ledger, config, period);
    if (unknownCodes.length > 0) {
      return {
        error: t("errUnknownCodes", { kho: contract.misa_kho }),
        unknownCodes,
        contractId,
      };
    }
    result = computeRentWithDates(ledger, config, period, { excludedRanges, basis: "document", overrides, dayRules });
    // Stored at 4 decimals (numeric(20,4)); keep the saved result consistent.
    result.totalAmount = Number(amountForDb(result.totalAmount));
    // Surface file-level warnings for this warehouse next to the engine's own.
    result.warnings.unshift(...args.fileWarnings, ...warningsForWarehouse(ledger.warnings, contract.misa_kho));
    // A5: what the accountant should look at before confirming.
    const checks = await checksFor(supabase, ledger, { contract, lines: args.lines, period });
    if (checks) result.checks = checks;
  } catch (e) {
    // BillingError / MisaParseError / merge errors carry a Vietnamese message
    // meant for the user; anything else (Storage download, runtime) is logged
    // and gets a generic one.
    return { error: await thrownError(e, t("errComputeFailed")), contractId };
  }

  const { data: saved, error } = await supabase
    .from("billing_rent_calculations")
    .insert({
      contract_id: contractId,
      period_month: month,
      period_from: period.from,
      period_to: period.to,
      upload_ids: uploadIds,
      contract_snapshot: config,
      excluded_ranges: excludedRanges,
      total_amount: amountForDb(result.totalAmount),
      result,
      date_basis: "document",
      voucher_overrides: overrides,
      count_delivery_day: dayRules.countDeliveryDay,
      count_return_day: dayRules.countReturnDay,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error || !saved) return { error: error ? await userError(error) : t("errSaveFailed") };

  await logActivity(supabase, {
    action: "billing.calculated",
    entityType: "billing_calculation",
    entityId: saved.id,
    metadata: {
      contract: contract.code,
      month,
      from: period.from,
      to: period.to,
      ...args.logMetadata,
      total: result.totalAmount,
    },
  });
  return { id: saved.id };
}

/** Lock a draft as the confirmed calculation for its contract + period. */
export async function confirmCalculation(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireBillingUser();
  const t = await getTranslations("Billing");
  const id = String(formData.get("id") ?? "");

  const supabase = await createClient();
  const { data: calc } = await supabase
    .from("billing_rent_calculations")
    .select("contract_id, result")
    .eq("id", id)
    .maybeSingle();
  if (!calc) return { error: t("errNotFound") };
  const { data: contract } = await supabase
    .from("billing_contracts")
    .select("is_demo")
    .eq("id", calc.contract_id)
    .maybeSingle();
  // Demo prices are for comparison only (also enforced by a DB trigger).
  if (!contract || contract.is_demo) return { error: t("errDemoNotConfirmable") };
  // Fractional quantities usually mean a raw material is in a rental
  // warehouse: the accountant must fix the codes and recalculate first.
  if (hasFractionalQuantities(calc.result)) return { error: t("errFractionalNotConfirmable") };

  // confirmed_by / confirmed_at are stamped by the billing_calc_guard trigger.
  // Only billing-month calculations can be confirmed (also a DB constraint).
  const { data, error } = await supabase
    .from("billing_rent_calculations")
    .update({ status: "confirmed" })
    .eq("id", id)
    .eq("status", "draft")
    .not("period_month", "is", null)
    .select("id");
  if (error) {
    return { error: error.code === UNIQUE_VIOLATION ? t("errAlreadyConfirmed") : await userError(error) };
  }
  if (!data || data.length === 0) return { error: t("errNotConfirmable") };

  await logActivity(supabase, {
    action: "billing.confirmed",
    entityType: "billing_calculation",
    entityId: id,
  });
  revalidateBilling();
  return { success: t("confirmed") };
}

/** Void a confirmed calculation so the period can be re-confirmed (admin only). */
export async function voidCalculation(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireBillingUser();
  const t = await getTranslations("Billing");
  if (user.profile.role !== "admin") return { error: t("errAdminOnly") };
  const id = String(formData.get("id") ?? "");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("billing_rent_calculations")
    .update({ status: "voided" })
    .eq("id", id)
    .eq("status", "confirmed")
    .select("id");
  if (error) return { error: await userError(error) };
  if (!data || data.length === 0) return { error: t("errNotConfirmed") };

  await logActivity(supabase, {
    action: "billing.voided",
    entityType: "billing_calculation",
    entityId: id,
  });
  revalidateBilling();
  return { success: t("voided") };
}

/** Delete a draft calculation, then go back to the history list. */
export async function deleteDraftCalculation(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireBillingUser();
  const t = await getTranslations("Billing");
  const id = String(formData.get("id") ?? "");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("billing_rent_calculations")
    .delete()
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (error) return { error: await userError(error) };
  if (!data || data.length === 0) return { error: t("errNotDraft") };

  await logActivity(supabase, {
    action: "billing.draft_deleted",
    entityType: "billing_calculation",
    entityId: id,
  });
  revalidateBilling();
  redirect("/billing/history");
}

// ---------------------------------------------------------------------------
// Manual voucher dates (A2)
// ---------------------------------------------------------------------------

/** The calculation a voucher date is changed from, when it allows it. */
async function calcForVoucherDate(supabase: SupabaseServer, calcId: string) {
  const t = await getTranslations("Billing");
  const { data: calc } = await supabase
    .from("billing_rent_calculations")
    .select("id, contract_id, period_month, period_from, period_to, upload_ids, status, is_demo, date_basis")
    .eq("id", calcId)
    .maybeSingle();
  if (!calc) return { error: t("errNotFound") };
  if (calc.status === "voided") return { error: t("errVoucherDateVoided") };
  if (calc.is_demo) return { error: t("errVoucherDateDemo") };
  // Older calculations went by posting date: the voucher key would not match.
  if (calc.date_basis !== "document") return { error: t("errVoucherDateOldBasis") };
  return { calc };
}

/** Confirmed periods of the contract (a voucher date inside one is locked). */
async function confirmedPeriods(supabase: SupabaseServer, contractId: string) {
  const { data, error } = await supabase
    .from("billing_rent_calculations")
    .select("period_from, period_to")
    .eq("contract_id", contractId)
    .eq("status", "confirmed")
    .not("period_month", "is", null);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/**
 * Recalculate a calculation on the same MISA files and period, with the
 * contract's current voucher dates: a new draft (the old one is kept).
 */
async function recomputeFrom(
  supabase: SupabaseServer,
  userId: string,
  calc: { id: string; contract_id: string; period_month: string | null; period_from: string; period_to: string; upload_ids: string[] },
): Promise<{ id: string } | ComputeState> {
  const t = await getTranslations("Billing");
  const loaded = await loadContract(supabase, calc.contract_id);
  if (!loaded) return { error: t("errContractNotFound") };
  if (!loaded.config) return { error: loaded.configError };
  const { data: ups } = await supabase
    .from("billing_misa_uploads")
    .select("id, storage_path, file_name, file_from")
    .in("id", calc.upload_ids);
  if (!ups || ups.length !== calc.upload_ids.length) return { error: t("errUploadNotFound") };
  return computeAndSave(supabase, userId, {
    contract: loaded.contract,
    lines: loaded.lines,
    config: loaded.config,
    period: { from: calc.period_from, to: calc.period_to },
    month: calc.period_month,
    uploads: [...ups].sort((a, b) => (a.file_from < b.file_from ? -1 : 1)),
    fileWarnings: [],
    logMetadata: { source: "voucher_date", from_calculation: calc.id },
  });
}

/**
 * Set (or change) the manual date of one voucher from a calculation, then
 * recalculate into a new draft and open it. Locked when the voucher's old or
 * new date is in a confirmed period (also enforced by a trigger, 0048).
 */
export async function saveVoucherDate(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireBillingUser();
  const t = await getTranslations("Billing");
  const parsed = voucherDateSchema.safeParse({
    calc_id: formData.get("calc_id"),
    so_ct: formData.get("so_ct"),
    original_date: formData.get("original_date"),
    direction: formData.get("direction"),
    charge_date: formData.get("charge_date"),
    note: formData.get("note"),
  });
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }
  const v = parsed.data;
  const supabase = await createClient();
  const found = await calcForVoucherDate(supabase, v.calc_id);
  if (!found.calc) return { error: found.error };
  const calc = found.calc;

  const { data: contractRow } = await supabase
    .from("billing_contracts")
    .select("count_delivery_day, count_return_day")
    .eq("id", calc.contract_id)
    .maybeSingle();
  if (!contractRow) return { error: t("errContractNotFound") };
  const problem = checkVoucherDate({
    period: { from: calc.period_from, to: calc.period_to },
    originalDate: v.original_date,
    direction: v.direction,
    chargeDate: v.charge_date,
    // The new draft is computed with the contract's current day rule (A3).
    ruleDate: dayRuleDate(v.original_date, v.direction === "giao" ? 1 : -1, dayRulesOf(contractRow)),
  });
  if (problem === "outsidePeriod") {
    return {
      fieldErrors: {
        charge_date: [t("errVoucherDateOutside", { from: formatVnDate(calc.period_from), to: formatVnDate(calc.period_to) })],
      },
    };
  }
  if (problem === "sameAsOriginal") return { fieldErrors: { charge_date: [t("errVoucherDateSame")] } };
  if (problem === "onVoucherDate") return { fieldErrors: { charge_date: [t("errVoucherDateOnVoucher")] } };
  const newDate = newDateFor(v.direction, v.charge_date);

  try {
    const { data: existing } = await supabase
      .from("billing_voucher_overrides")
      .select("new_date")
      .eq("contract_id", calc.contract_id)
      .eq("so_ct", v.so_ct)
      .eq("original_date", v.original_date)
      .maybeSingle();
    const dates = [v.original_date, newDate, ...(existing ? [existing.new_date] : [])];
    if (lockedByConfirmed(await confirmedPeriods(supabase, calc.contract_id), dates)) {
      return { error: t("errVoucherDateLocked") };
    }
  } catch (e) {
    return { error: await thrownError(e) };
  }

  const { error } = await supabase.from("billing_voucher_overrides").upsert(
    {
      contract_id: calc.contract_id,
      so_ct: v.so_ct,
      original_date: v.original_date,
      new_date: newDate,
      direction: v.direction,
      note: v.note,
      updated_by: user.id,
    },
    { onConflict: "contract_id,so_ct,original_date" },
  );
  if (error) return { error: await userError(error) };
  await logActivity(supabase, {
    action: "billing.voucher_date_set",
    entityType: "billing_contract",
    entityId: calc.contract_id,
    metadata: { so_ct: v.so_ct, original_date: v.original_date, new_date: newDate, direction: v.direction, note: v.note, calculation: calc.id },
  });

  const saved = await recomputeFrom(supabase, user.id, calc);
  revalidateBilling();
  if (!("id" in saved)) return { error: t("errVoucherDateSavedNotComputed", { reason: saved.error ?? "" }) };
  redirect(`/billing/calculations/${saved.id}`);
}

/** Remove the manual date of one voucher, then recalculate into a new draft. */
export async function deleteVoucherDate(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireBillingUser();
  const t = await getTranslations("Billing");
  const parsed = voucherDateDeleteSchema.safeParse({
    calc_id: formData.get("calc_id"),
    so_ct: formData.get("so_ct"),
    original_date: formData.get("original_date"),
  });
  if (!parsed.success) return { error: t("errNotFound") };
  const v = parsed.data;
  const supabase = await createClient();
  const found = await calcForVoucherDate(supabase, v.calc_id);
  if (!found.calc) return { error: found.error };
  const calc = found.calc;

  const { data: existing } = await supabase
    .from("billing_voucher_overrides")
    .select("new_date")
    .eq("contract_id", calc.contract_id)
    .eq("so_ct", v.so_ct)
    .eq("original_date", v.original_date)
    .maybeSingle();
  if (!existing) return { error: t("errNotFound") };
  try {
    if (lockedByConfirmed(await confirmedPeriods(supabase, calc.contract_id), [v.original_date, existing.new_date])) {
      return { error: t("errVoucherDateLocked") };
    }
  } catch (e) {
    return { error: await thrownError(e) };
  }

  const { data, error } = await supabase
    .from("billing_voucher_overrides")
    .delete()
    .eq("contract_id", calc.contract_id)
    .eq("so_ct", v.so_ct)
    .eq("original_date", v.original_date)
    .select("id");
  if (error) return { error: await userError(error) };
  if (!data || data.length === 0) return { error: t("errNotFound") };
  await logActivity(supabase, {
    action: "billing.voucher_date_removed",
    entityType: "billing_contract",
    entityId: calc.contract_id,
    metadata: { so_ct: v.so_ct, original_date: v.original_date, calculation: calc.id },
  });

  const saved = await recomputeFrom(supabase, user.id, calc);
  revalidateBilling();
  if (!("id" in saved)) return { error: t("errVoucherDateSavedNotComputed", { reason: saved.error ?? "" }) };
  redirect(`/billing/calculations/${saved.id}`);
}

// ---------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------

function parseContractForm(formData: FormData) {
  return billingContractSchema.safeParse({
    code: formData.get("code"),
    customer_name: formData.get("customer_name"),
    project_name: formData.get("project_name"),
    contract_no: formData.get("contract_no") ?? "",
    misa_kho: formData.get("misa_kho"),
    misa_kho_name: formData.get("misa_kho_name") ?? "",
    period_start_day: formData.get("period_start_day") ?? 26,
    contract_start: formData.get("contract_start") ?? "",
    count_delivery_day: formData.get("count_delivery_day") === "on",
    count_return_day: formData.get("count_return_day") === "on",
    active: formData.get("active") !== "off",
    project_id: formData.has("project_id") ? formData.get("project_id") : undefined,
  });
}

async function contractUniqueErrors(message: string): Promise<FormState> {
  const t = await getTranslations("Billing");
  // Constraint names from 0027: billing_contracts_code_key / _misa_kho_key.
  if (message.includes("misa_kho")) return { fieldErrors: { misa_kho: [t("errKhoInUse")] } };
  return { fieldErrors: { code: [t("errCodeInUse")] } };
}

export async function createBillingContract(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireBillingUser();
  const parsed = parseContractForm(formData);
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("billing_contracts")
    .insert({ ...parsed.data, created_by: user.id })
    .select("id")
    .single();
  if (error || !data) {
    if (error?.code === UNIQUE_VIOLATION) return contractUniqueErrors(error.message);
    return { error: error ? await userError(error) : "" };
  }

  await logActivity(supabase, {
    action: "billing.contract_created",
    entityType: "billing_contract",
    entityId: data.id,
    metadata: { code: parsed.data.code, misa_kho: parsed.data.misa_kho },
  });
  revalidateBilling();
  redirect(`/billing/contracts/${data.id}`);
}

export async function updateBillingContract(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireBillingUser();
  const t = await getTranslations("Billing");
  const id = String(formData.get("id") ?? "");
  const parsed = parseContractForm(formData);
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("billing_contracts")
    .update(parsed.data)
    .eq("id", id)
    .select("id");
  if (error) {
    if (error.code === UNIQUE_VIOLATION) return contractUniqueErrors(error.message);
    return { error: await userError(error) };
  }
  if (!data || data.length === 0) return { error: t("errContractNotFound") };

  await logActivity(supabase, {
    action: "billing.contract_updated",
    entityType: "billing_contract",
    entityId: id,
    metadata: {
      code: parsed.data.code,
      count_delivery_day: parsed.data.count_delivery_day,
      count_return_day: parsed.data.count_return_day,
      project_id: parsed.data.project_id,
    },
  });
  revalidateBilling();
  return { success: t("contractSaved") };
}

// Price rows are edited with savePriceLines / the Excel import:
// app/actions/billing-prices.ts.

/** Delete a contract (admin only). Contracts with saved calculations can only be deactivated. */
export async function deleteBillingContract(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireBillingUser();
  const t = await getTranslations("Billing");
  if (user.profile.role !== "admin") return { error: t("errAdminOnly") };
  const id = String(formData.get("id") ?? "");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("billing_contracts")
    .delete()
    .eq("id", id)
    .select("id, code");
  if (error) {
    return { error: error.code === FK_VIOLATION ? t("errContractInUse") : await userError(error) };
  }
  if (!data || data.length === 0) return { error: t("errContractNotFound") };

  await logActivity(supabase, {
    action: "billing.contract_deleted",
    entityType: "billing_contract",
    entityId: id,
    metadata: { code: data[0].code },
  });
  revalidateBilling();
  redirect("/billing/contracts");
}

// ---------------------------------------------------------------------------
// Excel comparison (admin only)
// ---------------------------------------------------------------------------

export interface CompareState extends FormState {
  result?: CompareSummary & { from: string; to: string; contractCount: number };
}

/**
 * Calculate every demo contract (Excel tool prices) over one date range from
 * the chosen MISA files, to compare with the Excel "BÁO CÁO TIỀN THUÊ"
 * sheet. Read-only: nothing is saved. Admin only.
 */
export async function compareDemoContracts(
  _prev: CompareState,
  formData: FormData,
): Promise<CompareState> {
  const user = await requireBillingUser();
  const t = await getTranslations("Billing");
  if (user.profile.role !== "admin") return { error: t("errAdminOnly") };

  const parsed = compareDemoSchema.safeParse({
    upload_ids: formData.getAll("upload_ids").map(String),
    date_from: formData.get("date_from"),
    date_to: formData.get("date_to"),
  });
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }
  const { upload_ids: uploadIds, date_from: from, date_to: to } = parsed.data;

  const supabase = await createClient();
  const [{ data: uploads }, contracts] = await Promise.all([
    supabase
      .from("billing_misa_uploads")
      .select("id, storage_path, file_name, file_from")
      .in("id", uploadIds),
    loadDemoConfigs(supabase),
  ]);
  if (!uploads || uploads.length !== uploadIds.length) return { error: t("errUploadNotFound") };
  if (contracts.length === 0) return { error: t("errNoDemoContracts") };

  let summary: CompareSummary;
  try {
    const ledger = await loadMergedLedger(
      [...uploads].sort((a, b) => (a.file_from < b.file_from ? -1 : 1)),
    );
    // The file must cover the range, same rule as the engine (checked once
    // here so the page shows one clear message instead of 209 copies).
    if (ledger.from > from || ledger.to < to) {
      return {
        error: t("errCompareNotCovered", {
          fileFrom: formatVnDate(ledger.from),
          fileTo: formatVnDate(ledger.to),
        }),
      };
    }
    summary = compareContracts(ledger, contracts, { from, to });
  } catch (e) {
    return { error: await thrownError(e, t("errComputeFailed")) };
  }

  await logActivity(supabase, {
    action: "billing.compared",
    entityType: "billing_upload",
    metadata: { from, to, uploads: uploadIds, contracts: contracts.length, total: summary.positiveTotal },
  });
  return { result: { ...summary, from, to, contractCount: contracts.length } };
}

// ---------------------------------------------------------------------------
// "Hiện dữ liệu giả định" switch
// ---------------------------------------------------------------------------

/**
 * Show or hide demo ("giả định") contracts and their calculations. Only a
 * view preference: demo data stays unconfirmable either way.
 */
export async function setShowDemo(formData: FormData): Promise<void> {
  await requireBillingViewer();
  // A display preference (cookie), not a data change: viewers may toggle it.
  const on = formData.get("show") === "1";
  const store = await cookies();
  if (on) {
    store.set(SHOW_DEMO_COOKIE, "1", {
      path: "/billing",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
    });
  } else {
    store.delete({ name: SHOW_DEMO_COOKIE, path: "/billing" });
  }
  revalidateBilling();
}

// ---------------------------------------------------------------------------
// Non-billable date ranges
// ---------------------------------------------------------------------------

export async function createExcludedRange(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireBillingUser();
  const t = await getTranslations("Billing");
  const parsed = billingExcludedRangeSchema.safeParse({
    contract_id: formData.get("contract_id") ?? "",
    date_from: formData.get("date_from"),
    date_to: formData.get("date_to"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    const tv = await getTranslations("Validation");
    return { fieldErrors: translateFieldErrors(tv, parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("billing_excluded_ranges")
    .insert({ ...parsed.data, created_by: user.id })
    .select("id")
    .single();
  if (error || !data) return { error: error ? await userError(error) : t("errSaveFailed") };

  await logActivity(supabase, {
    action: "billing.range_created",
    entityType: "billing_excluded_range",
    entityId: data.id,
    metadata: { ...parsed.data },
  });
  revalidateBilling();
  return { success: t("rangeCreated") };
}

export async function deleteExcludedRange(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireBillingUser();
  const t = await getTranslations("Billing");
  const id = String(formData.get("id") ?? "");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("billing_excluded_ranges")
    .delete()
    .eq("id", id)
    .select("id, reason");
  if (error) return { error: await userError(error) };
  if (!data || data.length === 0) return { error: t("errNotFound") };

  await logActivity(supabase, {
    action: "billing.range_deleted",
    entityType: "billing_excluded_range",
    entityId: id,
    metadata: { reason: data[0].reason },
  });
  revalidateBilling();
  return { success: t("rangeDeleted") };
}
