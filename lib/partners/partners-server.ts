import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import type { ExistingPartner } from "./partner-match";

type Supabase = SupabaseClient<Database>;

const PAGE = 1000;

/** Columns the import compares and the export writes. */
export const PARTNER_COLUMNS =
  "id, code, name, name_normal, short_name, tax_code, address, phone, email, bank_account, bank_name, " +
  "representative, representative_title, contact_name, contact_phone, misa_code, note, " +
  "is_customer, is_supplier, rents_to_tp, rents_from_tp, trades_with_tp";

/** Every partner, paged past the 1000-row API limit. */
export async function loadPartners(supabase: Supabase): Promise<ExistingPartner[]> {
  const out: ExistingPartner[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("clients")
      .select(PARTNER_COLUMNS)
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<ExistingPartner[]>();
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

/**
 * Which of `codes` exist in the MISA customer / vendor cache (misa_customers).
 * Null when the caller sees no row: the cache was never synced, or the caller
 * is not a content manager (0024 lets only admins / managers read it). The
 * import then does not warn about unknown MISA codes.
 */
export async function loadMisaPartnerCodes(supabase: Supabase, codes: string[]): Promise<Set<string> | null> {
  const { count } = await supabase.from("misa_customers").select("id", { count: "exact", head: true });
  if (!count) return null;
  const found = new Set<string>();
  for (let i = 0; i < codes.length; i += 200) {
    const { data } = await supabase.from("misa_customers").select("code").in("code", codes.slice(i, i + 200));
    for (const r of data ?? []) if (r.code) found.add(r.code);
  }
  return found;
}
