import { NextResponse } from "next/server";
import { requirePartnerViewer } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { partnerCatalogueBuffer } from "@/lib/partners/partner-export";
import { loadPartners } from "@/lib/partners/partners-server";

// exceljs needs Node APIs (Buffer, streams).
export const runtime = "nodejs";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * The whole partner catalogue in the import layout: edit it in Excel (codes,
 * details) and import it back. Read-only for "Chỉ xem" too.
 */
export async function GET() {
  await requirePartnerViewer();
  const supabase = await createClient();
  const buffer = await partnerCatalogueBuffer(await loadPartners(supabase));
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
