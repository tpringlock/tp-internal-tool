import { type NextRequest, NextResponse } from "next/server";
import { requireBillingViewer } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import { contractWorkbookBuffer } from "@/lib/billing/contract-export";
import { loadContractState } from "@/lib/billing/contract-import-server";
import { sortExportRows } from "@/lib/billing/price-export";
import { getAllPriceLines, todayIct } from "@/lib/billing/queries";
import { XLSX_MIME } from "@/lib/billing/server";

// exceljs needs Node APIs (Buffer, streams).
export const runtime = "nodejs";

/**
 * Export real contracts in the contract import layout (?id=<contract id> for
 * one, otherwise all): export, edit in Excel, import again. Billing users and
 * "Chỉ xem".
 */
export async function GET(request: NextRequest) {
  await requireBillingViewer();
  const id = request.nextUrl.searchParams.get("id");

  const supabase = await createClient();
  const [state, lines] = await Promise.all([
    loadContractState(supabase, id ? { ids: [id] } : {}),
    getAllPriceLines(supabase, { demo: false }),
  ]);
  if (id && state.existing.length === 0) return new NextResponse("Not found", { status: 404 });

  const byId = new Map(state.existing.map((c) => [c.id, c]));
  const prices = sortExportRows(
    lines.flatMap((l) => {
      const c = byId.get(l.contract_id);
      if (!c) return [];
      return [
        {
          misa_kho: c.misa_kho,
          misa_kho_name: c.misa_kho_name,
          contract_no: c.contract_no,
          customer_name: c.customer_name,
          ma_vt: l.ma_vt,
          ten_vt: l.ten_vt ?? "",
          dvt: l.dvt ?? "",
          unit_price: Number(l.unit_price),
          print_name: l.print_name,
          print_dvt: l.print_dvt,
          note: l.note ?? "",
          sort_order: l.sort_order,
        },
      ];
    }),
  );
  const buffer = await contractWorkbookBuffer({ contracts: state.existing, clients: state.clients, prices });

  await logActivity(supabase, {
    action: "billing.contracts_exported",
    entityType: "billing_contract",
    entityId: id ?? undefined,
    metadata: { contracts: state.existing.length },
  });
  const one = id ? state.existing[0].code : "tat-ca";
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="hop-dong-${one}-${todayIct()}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
