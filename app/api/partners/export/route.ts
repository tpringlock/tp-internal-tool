import { NextResponse } from "next/server";
import { requirePartnerViewer } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { partnerCatalogueBuffer } from "@/lib/partners/partner-export";
import { loadPartners, loadSiteContracts, loadSites } from "@/lib/partners/partners-server";
import { canViewBilling } from "@/lib/auth/roles";

// exceljs needs Node APIs (Buffer, streams).
export const runtime = "nodejs";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * The whole partner catalogue in the import layout: edit it in Excel (codes,
 * details, sites) and import it back. Read-only for "Chỉ xem" too. Contract
 * columns of CONG_TRINH are filled only for users who can see billing.
 */
export async function GET() {
  const user = await requirePartnerViewer();
  const supabase = await createClient();
  const [partners, sites, contracts] = await Promise.all([
    loadPartners(supabase),
    loadSites(supabase),
    canViewBilling(user.profile.role) ? loadSiteContracts(supabase) : Promise.resolve([]),
  ]);
  const buffer = await partnerCatalogueBuffer(partners, sites, contracts);
  const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="danh-muc-doi-tac-${day}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
