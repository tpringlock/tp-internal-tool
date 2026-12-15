import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardBody } from "@/components/ui/card";
import { ModuleEyebrow, pageTitleClass } from "@/components/page-title";
import { Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { requestOrigin } from "@/lib/site-url";
import { shareStatus, shortShareUrl, type ShareStatus } from "@/lib/documents/share-code";
import { zoneHref } from "@/lib/documents/folders";
import { ShareRowActions } from "./share-row-actions";

const LIMIT = 200;
const KINDS = ["file", "folder", "bundle"] as const;
type Kind = (typeof KINDS)[number];
const STATUSES = ["active", "expired", "revoked"] as const;

interface Row {
  kind: Kind;
  id: string;
  code: string;
  target: string | null;
  targetHref: string | null;
  entityId: string | null;
  fileCount: number | null;
  creator: string | null;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

interface LinkBase {
  id: string;
  short_code: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  creator: { full_name: string } | null;
}

/**
 * Every public share link in one list (C4 + C6): one file, partner folder
 * and multi-file bundle, newest first, filtered by type and status. Admins
 * only (RLS lets admins read and revoke every link).
 */
export default async function AdminSharesPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; status?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const kind = (KINDS as readonly string[]).includes(sp.kind ?? "") ? (sp.kind as Kind) : null;
  const status = (STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as ShareStatus) : null;
  const t = await getTranslations("AdminShares");
  const ts = await getTranslations("Shares");
  const tb = await getTranslations("ShareBundles");
  const supabase = await createClient();
  const origin = await requestOrigin();
  const now = new Date().toISOString();

  // Status filter in the query, so the limit applies to matching links.
  function byStatus<Q extends { is: (c: string, v: null) => Q; not: (c: string, o: string, v: null) => Q; gte: (c: string, v: string) => Q; lt: (c: string, v: string) => Q }>(q: Q): Q {
    if (status === "revoked") return q.not("revoked_at", "is", null);
    if (status === "active") return q.is("revoked_at", null).gte("expires_at", now);
    if (status === "expired") return q.is("revoked_at", null).lt("expires_at", now);
    return q;
  }
  const want = (k: Kind) => !kind || kind === k;

  const [files, folders, bundles] = await Promise.all([
    want("file")
      ? byStatus(
          supabase
            .from("share_links")
            .select(
              "id, short_code, created_at, expires_at, revoked_at, document_id, documents ( canonical_name ), creator:profiles!share_links_created_by_fkey ( full_name )",
            ),
        )
          .order("created_at", { ascending: false })
          .limit(LIMIT)
          .returns<(LinkBase & { document_id: string; documents: { canonical_name: string } | null })[]>()
      : null,
    want("folder")
      ? byStatus(
          supabase
            .from("folder_share_links")
            .select(
              "id, short_code, created_at, expires_at, revoked_at, client_id, clients ( name ), creator:profiles!folder_share_links_created_by_fkey ( full_name )",
            ),
        )
          .order("created_at", { ascending: false })
          .limit(LIMIT)
          .returns<(LinkBase & { client_id: string; clients: { name: string } | null })[]>()
      : null,
    want("bundle")
      ? byStatus(
          supabase
            .from("share_bundles")
            .select(
              "id, short_code, created_at, expires_at, revoked_at, name, zone, client_id, clients ( name ), share_bundle_items ( count ), creator:profiles!share_bundles_created_by_fkey ( full_name )",
            ),
        )
          .order("created_at", { ascending: false })
          .limit(LIMIT)
          .returns<
            (LinkBase & {
              name: string;
              zone: "admin" | "customer" | "supplier";
              client_id: string | null;
              clients: { name: string } | null;
              share_bundle_items: { count: number }[];
            })[]
          >()
      : null,
  ]);

  const rows: Row[] = [
    ...(files?.data ?? []).map((l) => ({
      kind: "file" as const,
      id: l.id,
      code: l.short_code,
      target: l.documents?.canonical_name ?? null,
      targetHref: l.documents ? `/documents/${l.document_id}` : null,
      entityId: l.document_id,
      fileCount: 1,
      creator: l.creator?.full_name ?? null,
      created_at: l.created_at,
      expires_at: l.expires_at,
      revoked_at: l.revoked_at,
    })),
    ...(folders?.data ?? []).map((l) => ({
      kind: "folder" as const,
      id: l.id,
      code: l.short_code,
      target: l.clients?.name ?? null,
      targetHref: l.clients ? zoneHref("customer", l.client_id) : null,
      entityId: l.client_id,
      fileCount: null,
      creator: l.creator?.full_name ?? null,
      created_at: l.created_at,
      expires_at: l.expires_at,
      revoked_at: l.revoked_at,
    })),
    ...(bundles?.data ?? []).map((b) => ({
      kind: "bundle" as const,
      id: b.id,
      code: b.short_code,
      target: b.clients?.name ? `${b.name} (${b.clients.name})` : b.name,
      targetHref: `${zoneHref(b.zone, b.client_id)}?tab=share`,
      entityId: null,
      fileCount: b.share_bundle_items[0]?.count ?? 0,
      creator: b.creator?.full_name ?? null,
      created_at: b.created_at,
      expires_at: b.expires_at,
      revoked_at: b.revoked_at,
    })),
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));

  const kindLabel: Record<Kind, string> = { file: t("kindFile"), folder: t("kindFolder"), bundle: t("kindBundle") };
  const statusLabel: Record<ShareStatus, string> = {
    active: ts("statusActive"),
    expired: ts("statusExpired"),
    revoked: ts("statusRevoked"),
  };

  return (
    <div className="space-y-6">
      <div>
        <ModuleEyebrow id="admin" />
        <h1 className={pageTitleClass}>{t("title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-500">{t("subtitle")}</p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="min-w-40">
          <label htmlFor="shares-kind" className="mb-1 block text-xs font-medium text-slate-500">
            {t("filterKind")}
          </label>
          <Select id="shares-kind" name="kind" defaultValue={kind ?? ""}>
            <option value="">{t("kindAll")}</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {kindLabel[k]}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-40">
          <label htmlFor="shares-status" className="mb-1 block text-xs font-medium text-slate-500">
            {t("filterStatus")}
          </label>
          <Select id="shares-status" name="status" defaultValue={status ?? ""}>
            <option value="">{t("statusAll")}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel[s]}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="secondary">
          {t("apply")}
        </Button>
      </form>

      <Card>
        <CardBody className="p-0">
          {rows.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">{t("empty")}</p>
          ) : (
            <table className="responsive-table w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-600">
                  <th className="px-5 py-3 font-medium">{t("colTarget")}</th>
                  <th className="px-3 py-3 font-medium">{t("colKind")}</th>
                  <th className="px-3 py-3 font-medium">{t("colCreator")}</th>
                  <th className="px-3 py-3 font-medium">{t("colExpires")}</th>
                  <th className="px-3 py-3 font-medium">{t("colStatus")}</th>
                  <th className="px-5 py-3 font-medium">
                    <span className="sr-only">{t("colLink")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = shareStatus(r);
                  const url = shortShareUrl(origin, r.code);
                  return (
                    <tr key={`${r.kind}-${r.id}`} className="border-b border-slate-100 last:border-0">
                      <td data-label={t("colTarget")} className="px-5 py-3">
                        {r.targetHref && r.target ? (
                          <Link href={r.targetHref} className="font-medium text-slate-900 [overflow-wrap:anywhere] hover:text-primary hover:underline">
                            {r.target}
                          </Link>
                        ) : (
                          <span className="text-slate-500">{r.target ?? t("deletedTarget")}</span>
                        )}
                        <p className="font-mono text-xs text-slate-500">/s/{r.code}</p>
                      </td>
                      <td data-label={t("colKind")} className="px-3 py-3 text-slate-600">
                        {kindLabel[r.kind]}
                        {r.kind === "bundle" && r.fileCount !== null && (
                          <span className="block text-xs text-slate-500">{tb("fileCount", { count: r.fileCount })}</span>
                        )}
                      </td>
                      <td data-label={t("colCreator")} className="px-3 py-3 text-slate-600">
                        {r.creator ?? "—"}
                        <span className="block text-xs text-slate-500">{formatDateTime(r.created_at)}</span>
                      </td>
                      <td data-label={t("colExpires")} className="whitespace-nowrap px-3 py-3 text-slate-600">
                        {formatDateTime(r.revoked_at ?? r.expires_at)}
                      </td>
                      <td data-label={t("colStatus")} className="px-3 py-3">
                        <span className={st === "active" ? "font-medium text-green-700" : "font-medium text-slate-500"}>
                          {statusLabel[st]}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <ShareRowActions kind={r.kind} id={r.id} url={url} active={st === "active"} entityId={r.entityId} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>
      <p className="text-xs text-slate-500">{t("limitNote", { max: LIMIT })}</p>
    </div>
  );
}
