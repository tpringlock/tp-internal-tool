import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { fetchAll } from "./queries";
import type { ExistingContract, ImportClient } from "./contract-import";

type Client = SupabaseClient<Database>;

/**
 * Current state for the contract import / export: every REAL contract with
 * its HSTT fields and lists, the partners (Bên A) and every contract code.
 * Read with the user's client (RLS). `ids` limits the export to some contracts.
 */
export async function loadContractState(
  supabase: Client,
  opts: { ids?: readonly string[] } = {},
): Promise<{ existing: ExistingContract[]; clients: ImportClient[]; takenCodes: string[] }> {
  const [contracts, hstt, transport, advances, debt, confirmed, clients] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("billing_contracts")
        .select(
          "id, code, misa_kho, misa_kho_name, contract_no, customer_name, project_name, period_start_day, contract_start, count_delivery_day, count_return_day, active, updated_at, is_demo",
        )
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("billing_contract_hstt")
        .select(
          "contract_id, client_id, contract_type, contract_date, du_an_ten, du_an_dia_chi, can_cu_override, vat_percent, opening_debt, opening_debt_month, advances_note, updated_at",
        )
        .order("contract_id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("billing_transport_prices")
        .select("contract_id, name, unit, unit_price, active, updated_at, sort_order")
        .order("contract_id")
        .order("sort_order")
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("billing_contract_advances")
        .select("contract_id, amount, paid_on, updated_at, sort_order")
        .order("contract_id")
        .order("sort_order")
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("billing_debt_history")
        .select("contract_id, kind, happened_on, doc_no, description, amount, updated_at, sort_order")
        .order("contract_id")
        .order("kind")
        .order("sort_order")
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("billing_rent_calculations")
        .select("contract_id")
        .eq("status", "confirmed")
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase.from("clients").select("id, code, name, tax_code, is_customer").order("id").range(from, to),
    ),
  ]);

  const hsttBy = new Map(hstt.map((h) => [h.contract_id, h]));
  const group = <T extends { contract_id: string }>(rows: T[]) => Map.groupBy(rows, (r) => r.contract_id);
  const transportBy = group(transport);
  const advancesBy = group(advances);
  const debtBy = group(debt);
  const confirmedSet = new Set(confirmed.map((c) => c.contract_id));
  const only = opts.ids ? new Set(opts.ids) : null;

  const existing: ExistingContract[] = contracts
    .filter((c) => !c.is_demo && (!only || only.has(c.id)))
    .map((c) => {
      const h = hsttBy.get(c.id);
      return {
        id: c.id,
        code: c.code,
        misa_kho: c.misa_kho,
        misa_kho_name: c.misa_kho_name ?? "",
        contract_no: c.contract_no ?? "",
        customer_name: c.customer_name,
        project_name: c.project_name,
        period_start_day: Number(c.period_start_day),
        contract_start: c.contract_start,
        count_delivery_day: c.count_delivery_day,
        count_return_day: c.count_return_day,
        active: c.active,
        updated_at: c.updated_at,
        hasConfirmed: confirmedSet.has(c.id),
        hstt: h
          ? {
              client_id: h.client_id ?? null,
              contract_type: h.contract_type,
              contract_date: h.contract_date,
              du_an_ten: h.du_an_ten ?? "",
              du_an_dia_chi: h.du_an_dia_chi ?? "",
              can_cu_override: h.can_cu_override,
              vat_percent: Number(h.vat_percent),
              opening_debt: h.opening_debt === null ? null : Number(h.opening_debt),
              opening_debt_month: h.opening_debt_month,
              advances_note: h.advances_note ?? "",
              updated_at: h.updated_at,
            }
          : null,
        transport: (transportBy.get(c.id) ?? []).map((t) => ({
          name: t.name,
          unit: t.unit,
          unit_price: Number(t.unit_price),
          active: t.active,
          updated_at: t.updated_at,
        })),
        advances: (advancesBy.get(c.id) ?? []).map((a) => ({
          paid_on: a.paid_on,
          amount: Number(a.amount),
          updated_at: a.updated_at,
        })),
        debt: (debtBy.get(c.id) ?? []).map((d) => ({
          kind: d.kind as "invoice" | "payment",
          happened_on: d.happened_on,
          doc_no: d.doc_no ?? "",
          description: d.description ?? "",
          amount: Number(d.amount),
          updated_at: d.updated_at,
        })),
      };
    });

  return {
    existing,
    clients: clients.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      tax_code: c.tax_code ?? null,
      is_customer: c.is_customer !== false,
    })),
    takenCodes: contracts.map((c) => c.code),
  };
}
