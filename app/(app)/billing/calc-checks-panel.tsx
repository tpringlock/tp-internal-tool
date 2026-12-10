import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { attentionCount, groupCalcChecks, type BillingAlert } from "@/lib/billing/alert-list";
import { formatVnDate } from "@/lib/billing/dates";
import { formatNumber } from "@/lib/format";

/** Rows shown per group; the full list is on /billing/alerts. */
const MAX_PER_GROUP = 30;

/**
 * A5: "Cần kiểm tra" for one calculation: the engine's warnings (late-posted
 * vouchers, file warnings) and the contract's alert-center checks, grouped.
 * Reminders only: nothing here blocks confirming. Used on the calculation
 * page (server) and before calculating (client), so no client-only hooks.
 */
export function CalcChecksPanel({
  checks,
  warnings,
  title,
  footer,
}: {
  /** Undefined: a calculation made before A5 (only its warnings exist). */
  checks: BillingAlert[] | undefined;
  warnings: string[];
  /** Overrides the heading (e.g. before calculating). */
  title?: string;
  footer?: React.ReactNode;
}) {
  const t = useTranslations("Billing");
  const ta = useTranslations("BillingAlerts");
  const count = attentionCount(checks, warnings);
  const groups = groupCalcChecks(checks ?? []);

  if (count === 0 && groups.negativeOpening.length === 0) {
    if (!checks) return null;
    return (
      <p className="flex items-start gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-900">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {t("checksNone")}
      </p>
    );
  }

  const group = (key: string, label: string, items: BillingAlert[]) =>
    items.length > 0 && (
      <div key={key}>
        <p className="font-medium">
          {label} ({items.length})
        </p>
        <AlertItems items={items} />
      </div>
    );

  return (
    <div
      role={count > 0 ? "alert" : undefined}
      className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
        {title ?? t("checksTitle", { count })}
      </p>
      <p className="text-xs text-amber-800">{t("checksHint")}</p>

      {warnings.length > 0 && (
        <div>
          <p className="font-medium">{t("checksWarnings", { count: warnings.length })}</p>
          <ul className="mt-1 list-disc space-y-1 pl-6">
            {warnings.map((w, i) => (
              <li key={i} className="break-words">
                {w}
              </li>
            ))}
          </ul>
        </div>
      )}
      {group("missing", ta("category.missing_price"), groups.missingPrice)}
      {group("negative", ta("category.negative_new"), groups.negativeNew)}
      {group("misa", t("checksMisa"), groups.misa)}

      {groups.negativeOpening.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">
            {ta("openingTitle", { count: groups.negativeOpening.length })}
          </summary>
          <p className="mt-1 text-xs text-amber-800">{ta("openingHint")}</p>
          <AlertItems items={groups.negativeOpening} />
        </details>
      )}

      {!checks && <p className="text-xs text-amber-800">{t("checksMissing")}</p>}
      {footer}
      <Link href="/billing/alerts" className="inline-block text-xs font-medium text-primary hover:underline">
        {t("checksOpenAlerts")}
      </Link>
    </div>
  );
}

function AlertItems({ items }: { items: BillingAlert[] }) {
  const t = useTranslations("Billing");
  const ta = useTranslations("BillingAlerts");
  return (
    <>
      <ul className="mt-1 list-disc space-y-1 pl-6">
        {items.slice(0, MAX_PER_GROUP).map((a, i) => (
          <li key={`${a.kind}-${a.maVt}-${i}`} className="break-words">
            {a.maVt && <span className="font-mono text-xs">{a.maVt}</span>}
            {a.maVt && " – "}
            {a.message}
            {a.kind === "negative_stock" && (
              <span className="block text-xs text-amber-800">
                {a.negativeGroup === "opening"
                  ? ta("openingMeta", { opening: formatNumber(a.openingBalance ?? 0), balance: formatNumber(a.balance ?? 0) })
                  : ta("negativeMeta", {
                      date: formatVnDate(a.date ?? ""),
                      refs: a.refs?.join(", ") || "—",
                      balance: formatNumber(a.balance ?? 0),
                    })}
              </span>
            )}
          </li>
        ))}
      </ul>
      {items.length > MAX_PER_GROUP && (
        <p className="mt-1 text-xs">{t("checksMore", { count: items.length - MAX_PER_GROUP })}</p>
      )}
    </>
  );
}
