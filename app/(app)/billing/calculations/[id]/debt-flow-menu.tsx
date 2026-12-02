"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu, menuItemClass } from "@/components/ui/dropdown-menu";
import { DEBT_FORMS, DEFAULT_DEBT_FORM, type DebtForm } from "@/lib/billing/hstt-placeholders";
import { cn } from "@/lib/utils";

/**
 * Header switch between the two HSTT flows of a calculation page: Biên bản
 * xác nhận công nợ (default, no query) and the old Biên bản đối chiếu công nợ
 * (?bien_ban=dccn). Kept in the URL only: every visit starts on the default.
 */
export function DebtFlowMenu({ calcId, current }: { calcId: string; current: DebtForm }) {
  const t = useTranslations("Hstt");
  const href = (f: DebtForm) => `/billing/calculations/${calcId}${f === DEFAULT_DEBT_FORM ? "" : `?bien_ban=${f}`}`;
  return (
    <DropdownMenu
      label={t("debtFlowMenu")}
      align="end"
      triggerClassName="inline-flex h-8 max-w-full items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:border-primary aria-expanded:border-primary"
      menuClassName="w-72"
      trigger={
        <>
          <span className="truncate">{t(`debtForm.${current}`)}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        </>
      }
    >
      {(close) =>
        DEBT_FORMS.map((f) => (
          <Link key={f} href={href(f)} role="menuitem" onClick={close} className={menuItemClass} scroll={false}>
            <Check className={cn("h-4 w-4 shrink-0", f === current ? "text-primary" : "invisible")} aria-hidden />
            <span className="min-w-0">
              <span className="block font-medium text-slate-900">{t(`debtForm.${f}`)}</span>
              <span className="block text-xs text-slate-500">{t(`debtFlowHint.${f}`)}</span>
            </span>
          </Link>
        ))
      }
    </DropdownMenu>
  );
}
