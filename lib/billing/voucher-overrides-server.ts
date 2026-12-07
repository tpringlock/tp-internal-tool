import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import type { VoucherOverride } from "./ledger-dates";

type Client = SupabaseClient<Database>;

/**
 * Manual voucher dates (A2) of a contract, in the shape a calculation stores
 * (billing_rent_calculations.voucher_overrides). Read through RLS (billing
 * viewer). Throws on a database error.
 */
export async function loadVoucherOverrides(supabase: Client, contractId: string): Promise<VoucherOverride[]> {
  const { data, error } = await supabase
    .from("billing_voucher_overrides")
    .select("so_ct, original_date, new_date, direction, note")
    .eq("contract_id", contractId)
    .order("original_date")
    .order("so_ct");
  if (error) throw new Error(error.message);
  return data ?? [];
}
