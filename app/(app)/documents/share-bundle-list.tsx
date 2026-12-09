"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { revokeShareBundle } from "@/app/actions/share-bundles";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { shareStatus } from "@/lib/documents/share-code";
import type { ShareBundleRow } from "@/lib/documents/share-bundles";

export type ShareBundleView = ShareBundleRow;

function CopyButton({ url }: { url: string }) {
  const t = useTranslations("Shares");
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? t("copied") : t("copy")}
    </Button>
  );
}

/** C6 bundles the user can see (own, or all for admins): status, link, revoke. */
export function ShareBundleList({ bundles }: { bundles: ShareBundleView[] }) {
  const t = useTranslations("ShareBundles");
  const ts = useTranslations("Shares");

  if (bundles.length === 0) return <p className="text-sm text-slate-500">{t("noBundles")}</p>;

  return (
    <ul className="divide-y divide-slate-100">
      {bundles.map((b) => {
        const status = shareStatus(b);
        return (
          <li key={b.id} className="space-y-2 py-3">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <div className="min-w-0">
                <p className="font-medium text-slate-900 [overflow-wrap:anywhere]">{b.name}</p>
                <p className="text-xs text-slate-500">
                  {t("fileCount", { count: b.fileCount })}
                  {b.creatorName ? ` · ${t("createdBy", { name: b.creatorName })}` : ""}
                </p>
              </div>
              <div className="text-right">
                <span className={status === "active" ? "text-sm font-medium text-green-700" : "text-sm font-medium text-slate-500"}>
                  {status === "active" && ts("statusActive")}
                  {status === "expired" && ts("statusExpired")}
                  {status === "revoked" && ts("statusRevoked")}
                </span>
                <p className="text-xs text-slate-500">
                  {status === "revoked"
                    ? ts("revokedAt", { date: formatDateTime(b.revoked_at!) })
                    : ts("expiresAt", { date: formatDateTime(b.expires_at) })}
                </p>
              </div>
            </div>
            {status === "active" && (
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-slate-50 px-2 py-1 text-xs text-slate-600">{b.url}</code>
                <CopyButton url={b.url} />
                <ActionForm action={revokeShareBundle}>
                  <input type="hidden" name="id" value={b.id} />
                  <Button type="submit" variant="danger" size="sm">
                    {t("revoke")}
                  </Button>
                </ActionForm>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
