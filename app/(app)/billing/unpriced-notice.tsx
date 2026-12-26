import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, Plus } from "lucide-react";
import type { UnknownCode } from "@/lib/billing/ledger-checks";

/**
 * Codes with stock or movements but no price row, billed at 0đ. Always open
 * (not inside the collapsed checks panel): money is missing until they are
 * priced. Used before calculating (client) and on the calculation (server),
 * so no client-only hooks.
 */
export function UnpricedNotice({
  codes,
  message,
  contractId,
}: {
  codes: UnknownCode[];
  message: string;
  /** Links to the price table with the codes added; omit for viewers. */
  contractId?: string;
}) {
  const t = useTranslations("Billing");
  return (
    <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="flex items-start gap-2 font-semibold">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {message}
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-6">
        {codes.map((u) => (
          <li key={u.maHang} className="break-words">
            <span className="font-mono">{u.maHang}</span> – {u.tenHang}
          </li>
        ))}
      </ul>
      {contractId && (
        <Link
          href={`/billing/contracts/${contractId}?add=${encodeURIComponent(codes.map((u) => u.maHang).join(","))}`}
          className="mt-2 inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
        >
          <Plus className="h-4 w-4" aria-hidden />
          {t("addCodesToContract")}
        </Link>
      )}
    </div>
  );
}
