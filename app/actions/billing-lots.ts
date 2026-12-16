"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { ZodError } from "zod";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireBillingUser } from "@/lib/auth/dal";
import { logActivity } from "@/lib/activity";
import { contractQuantitiesSchema, handPeriodSchema } from "@/lib/validation";
import type { FormState } from "@/app/actions/auth";
import { userError } from "@/lib/errors/user-error-server";

/** First issue of a payload, as "Dòng n: message" when it is on a list row. */
async function payloadError(error: ZodError): Promise<FormState> {
  const t = await getTranslations("Hstt");
  const tv = await getTranslations("Validation");
  const first = error.issues[0];
  const msg = first && tv.has(first.message) ? tv(first.message) : t("errBadData");
  const row = first?.path.find((p) => typeof p === "number");
  return { error: typeof row === "number" ? t("errOnRow", { row: row + 1, message: msg }) : msg };
}

function parseJson(formData: FormData, name: string): unknown {
  try {
    return JSON.parse(String(formData.get(name) ?? "null"));
  } catch {
    return undefined;
  }
}

/**
 * A6 P4 (0057): replace a contract's quantities (contract + appendices) and
 * set the rent days of its value. Never touches billing_contracts, so the
 * contracts_md5 of check-real-contracts.sql stays the same.
 */
export async function saveContractQuantities(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireBillingUser();
  const t = await getTranslations("Hstt");
  const contractId = z.string().uuid().safeParse(formData.get("contract_id"));
  if (!contractId.success) return { error: t("errBadData") };
  const parsed = contractQuantitiesSchema.safeParse(parseJson(formData, "payload"));
  if (!parsed.success) return payloadError(parsed.error);
  const { rent_days, items } = parsed.data;
  const supabase = await createClient();

  const { data: hstt, error: hsttError } = await supabase
    .from("billing_contract_hstt")
    .update({ contract_rent_days: rent_days, updated_by: user.id })
    .eq("contract_id", contractId.data)
    .select("contract_id")
    .maybeSingle();
  if (hsttError) return { error: await userError(hsttError) };
  if (!hstt) return { error: t("lots.errHsttFirst") };

  const { error: delError } = await supabase
    .from("billing_contract_quantities")
    .delete()
    .eq("contract_id", contractId.data);
  if (delError) return { error: await userError(delError) };
  if (items.length) {
    const { error } = await supabase.from("billing_contract_quantities").insert(
      items.map((q, i) => ({ ...q, contract_id: contractId.data, sort_order: i + 1, updated_by: user.id })),
    );
    if (error) return { error: await userError(error) };
  }

  await logActivity(supabase, {
    action: "billing.contract_quantities_saved",
    entityType: "billing_contract",
    entityId: contractId.data,
    metadata: { rows: items.length, rent_days },
  });
  revalidatePath("/billing", "layout");
  return { success: t("lots.quantitiesSaved") };
}

/**
 * What a period billed by hand did differently from the formula (days not
 * billed, trips), so the lot tables add up to its invoice
 * (docs/billing-rules.md 7c). Only for months up to the contract's
 * opening_debt_month; an empty adjustment removes the row.
 */
export async function saveHandPeriod(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireBillingUser();
  const t = await getTranslations("Hstt");
  const parsed = handPeriodSchema.safeParse(parseJson(formData, "payload"));
  if (!parsed.success) return payloadError(parsed.error);
  const p = parsed.data;
  const supabase = await createClient();

  const { data: hstt } = await supabase
    .from("billing_contract_hstt")
    .select("opening_debt_month")
    .eq("contract_id", p.contract_id)
    .maybeSingle();
  if (!hstt?.opening_debt_month || p.period_month > hstt.opening_debt_month) {
    return { error: t("lots.errNotHandMade") };
  }

  const empty = !p.excluded_ranges.length && !p.transport.some((x) => x.trips > 0) && !p.note;
  const { error } = empty
    ? await supabase
        .from("billing_hand_periods")
        .delete()
        .eq("contract_id", p.contract_id)
        .eq("period_month", p.period_month)
    : await supabase.from("billing_hand_periods").upsert(
        {
          contract_id: p.contract_id,
          period_month: p.period_month,
          excluded_ranges: p.excluded_ranges,
          transport: p.transport.filter((x) => x.trips > 0),
          note: p.note,
          updated_by: user.id,
        },
        { onConflict: "contract_id,period_month" },
      );
  if (error) return { error: await userError(error) };

  await logActivity(supabase, {
    action: "billing.hand_period_saved",
    entityType: "billing_contract",
    entityId: p.contract_id,
    metadata: { month: p.period_month, ranges: p.excluded_ranges.length, cleared: empty },
  });
  revalidatePath("/billing", "layout");
  return { success: t("lots.handSaved") };
}
