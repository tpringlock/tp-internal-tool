import { NextResponse } from "next/server";
import { requireBillingViewer } from "@/lib/auth/dal";
import { contractWorkbookBuffer } from "@/lib/billing/contract-export";
import { XLSX_MIME } from "@/lib/billing/server";

// exceljs needs Node APIs (Buffer, streams).
export const runtime = "nodejs";

/** The empty contract import template (every sheet, guide included). */
export async function GET() {
  await requireBillingViewer();
  const buffer = await contractWorkbookBuffer({ contracts: [], clients: [] });
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="mau-nhap-hop-dong.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
