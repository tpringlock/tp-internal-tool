import { NextResponse } from "next/server";
import { requirePartnerViewer } from "@/lib/auth/dal";
import { partnerTemplateBuffer } from "@/lib/partners/partner-template";

// exceljs needs Node APIs (Buffer, streams).
export const runtime = "nodejs";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The empty partner catalogue template (same file as docs/mau-danh-muc-doi-tac.xlsx, built from code). */
export async function GET() {
  await requirePartnerViewer();
  const buffer = await partnerTemplateBuffer();
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="mau-danh-muc-doi-tac.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
