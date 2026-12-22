import { type NextRequest, NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { requireBillingViewer } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import {
  HsttCumulativeMissingError,
  HsttDebtFormMissingError,
  HsttLotsMissingError,
  buildHstt,
} from "@/lib/billing/hstt-export";
import { DEFAULT_DEBT_FORM, parseDebtForm } from "@/lib/billing/hstt-placeholders";
import { missingMessage } from "@/lib/billing/hstt-data";
import { loadHsttContext, toHsttInput } from "@/lib/billing/hstt-server";
import { loadLots } from "@/lib/billing/lots-server";
import { HsttTemplateError } from "@/lib/billing/hstt-template";
import { resolveHsttTemplate } from "@/lib/billing/hstt-templates-server";
import { XLSX_MIME } from "@/lib/billing/server";
import { formatNumber } from "@/lib/format";

// exceljs needs Node APIs (Buffer, streams).
export const runtime = "nodejs";

const text = (body: string, status: number) =>
  new NextResponse(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });

/**
 * Download the HSTT (4 sheets: ĐNTT, the debt statement chosen with
 * ?bien_ban=xncn|dccn (default xncn), Giá trị, Khối lượng) of a CONFIRMED
 * billing-month calculation of a real contract, filled into the contract's template (GĐ4) or the standard
 * TP one. A calculation over a custom date range (A4, not voided) gets
 * ĐNTT + Giá trị + Khối lượng only, marked "not a period HSTT", and is
 * logged as kind 'range' (0049). Viewers may download. When data is missing, nothing is generated:
 * 409 with the list of what is missing (the page shows the same list and
 * hides the button). Every download is logged in billing_hstt_exports with
 * the template version and sha256 it was generated from.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireBillingViewer();
  const { id } = await params;
  const t = await getTranslations("Hstt");
  const tt = await getTranslations("HsttTemplates");
  const formParam = request.nextUrl.searchParams.get("bien_ban");
  const debtForm = formParam === null ? DEFAULT_DEBT_FORM : parseDebtForm(formParam);
  if (!debtForm) return text("Bad request", 400);

  const supabase = await createClient();
  const ctx = await loadHsttContext(supabase, id);
  if (!ctx) return text("Not found", 404);
  if (ctx.missing.length > 0) {
    const lines = ctx.missing.map((m) => `- ${missingMessage(t, m)}`);
    return text(`${t("missingTitle")}\n${lines.join("\n")}`, 409);
  }

  const range = !ctx.calc.period_month;
  // The hand-kept debt lines no longer add up to the opening debt: the
  // statement would print a total that differs from them.
  if (!range && debtForm === "xncn" && ctx.debtHistoryMismatch) {
    return text(
      t("debtHistory.mismatchExport", {
        total: formatNumber(ctx.debtHistoryMismatch.total),
        expected: formatNumber(ctx.debtHistoryMismatch.expected),
      }),
      409,
    );
  }

  const template = await resolveHsttTemplate(supabase, ctx.contract.id);
  if ("error" in template) return text(tt("errTemplateFileMissing", { name: template.template.name }), 409);

  const input = toHsttInput(ctx);
  const build = () => buildHstt(input, template.buffer, range ? {} : { debtForm });
  let result: Awaited<ReturnType<typeof buildHstt>>;
  try {
    try {
      result = await build();
    } catch (e) {
      // Only a template with a lot table (A6 P3) needs the earlier periods:
      // read them (and the MISA files of the hand-made ones) on demand.
      if (!(e instanceof HsttLotsMissingError)) throw e;
      const lots = await loadLots(supabase, {
        calc: ctx.calc,
        handMadeUntil: ctx.hstt?.opening_debt_month ?? null,
        contractRentDays: ctx.hstt?.contract_rent_days ?? null,
        vatPercent: ctx.vatPercent,
      });
      if (!lots.ok) {
        return text(tt("errLotsMissing", { name: template.template?.name ?? tt("standard"), reason: lots.error }), 409);
      }
      input.lots = lots.lots;
      result = await build();
    }
  } catch (e) {
    if (e instanceof HsttDebtFormMissingError) {
      return text(
        tt("errDebtFormMissing", { name: template.template?.name ?? tt("standard"), form: t(`debtForm.${debtForm}`) }),
        409,
      );
    }
    if (e instanceof HsttCumulativeMissingError) {
      const name = template.template?.name ?? tt("standard");
      return text(
        e.missingMonth
          ? tt("errCumulativeMissing", { name, month: `${e.missingMonth.slice(5, 7)}/${e.missingMonth.slice(0, 4)}` })
          : tt("errCumulativeUnknown", { name }),
        409,
      );
    }
    if (e instanceof HsttTemplateError) {
      return text(tt("errTemplateBroken", { name: template.template?.name ?? tt("standard") }), 409);
    }
    throw e;
  }

  // A billing month is logged exactly as before 0049 (no new column), so
  // this code also runs before 0049 is applied; a range needs 0049.
  const { error: logError } = await supabase.from("billing_hstt_exports").insert({
    contract_id: ctx.contract.id,
    calculation_id: ctx.calc.id,
    contract_code: ctx.contract.code,
    customer_name: input.customer.ten_in_hoa,
    period_month: input.month,
    ...(range ? { kind: "range" as const, period_from: ctx.calc.period_from, period_to: ctx.calc.period_to } : {}),
    template_version_id: template.template?.versionId ?? null,
    template_sha256: template.sha256,
    file_name: result.fileName,
    after_tax: result.totals.afterTax,
    closing_debt: result.closingDebt,
    exported_by: user.id,
  });
  // The file must be traceable to its template: no log, no file.
  if (logError) {
    console.error("[hstt-export-log]", { code: logError.code, message: logError.message });
    return text(tt("errExportLog"), 500);
  }

  await logActivity(supabase, {
    action: "billing.hstt_exported",
    entityType: "billing_calculation",
    entityId: ctx.calc.id,
    metadata: {
      month: ctx.calc.period_month,
      ...(range ? { from: ctx.calc.period_from, to: ctx.calc.period_to } : {}),
      after_tax: result.totals.afterTax,
      closing: result.closingDebt,
      template_id: template.template?.templateId ?? null,
      template_version: template.template?.version ?? null,
      debt_form: range ? null : debtForm,
    },
    ip: request.headers.get("x-forwarded-for"),
  });

  return new NextResponse(new Uint8Array(result.buffer), {
    status: 200,
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="HSTT.xlsx"; filename*=UTF-8''${encodeURIComponent(result.fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
