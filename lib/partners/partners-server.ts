import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import type { ExistingPartner } from "./partner-match";
import type { ExistingSite, SiteContract, SiteOption } from "./site-match";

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

/** Every construction site (projects), paged. */
export async function loadSites(supabase: Supabase): Promise<ExistingSite[]> {
  const out: ExistingSite[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("projects")
      .select("id, code, name, client_id, address, status, created_by")
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<ExistingSite[]>();
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

type ContractRow = Omit<SiteContract, "contract_date"> & {
  billing_contract_hstt: { contract_date: string | null } | { contract_date: string | null }[] | null;
};

/** Real (non-demo) billing contracts with their HSTT signing date, for B4 linking. */
export async function loadSiteContracts(supabase: Supabase): Promise<SiteContract[]> {
  const { data, error } = await supabase
    .from("billing_contracts")
    .select(
      "id, code, misa_kho, project_id, contract_no, contract_start, period_start_day, count_delivery_day, count_return_day, " +
        "billing_contract_hstt(contract_date)",
    )
    .eq("is_demo", false)
    .returns<ContractRow[]>();
  if (error) throw error;
  return (data ?? []).map(({ billing_contract_hstt: h, ...c }) => ({
    ...c,
    contract_date: (Array.isArray(h) ? h[0] : h)?.contract_date ?? null,
  }));
}


type SiteOptionRow = {
  id: string;
  code: string;
  name: string;
  client_id: string;
  clients: { code: string; name: string } | { code: string; name: string }[] | null;
};

/** Every site with its partner, paged; for the contract form (B4). */
export async function loadSiteOptions(supabase: Supabase): Promise<SiteOption[]> {
  const out: SiteOption[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("projects")
      .select("id, code, name, client_id, clients(code, name)")
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<SiteOptionRow[]>();
    if (error) throw error;
    for (const r of data ?? []) {
      const c = Array.isArray(r.clients) ? r.clients[0] : r.clients;
      out.push({ id: r.id, code: r.code, name: r.name, clientId: r.client_id, partnerCode: c?.code ?? "", partnerName: c?.name ?? "" });
    }
    if (!data || data.length < PAGE) return out.sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }
}
