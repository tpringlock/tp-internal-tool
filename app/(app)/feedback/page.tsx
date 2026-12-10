import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardBody } from "@/components/ui/card";
import { pageTitleClass } from "@/components/page-title";
import { FeedbackKindLabel, FeedbackStatusBadge } from "@/components/feedback/feedback-badges";
import { OPEN_STATUSES, hasUpdate } from "@/lib/feedback/feedback";
import { TICKET_LIST_SELECT, type TicketListRow } from "@/lib/feedback/feedback-server";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const LIMIT = 200;

/**
 * "Góp ý của tôi" (F1): the tickets the user sent, and those given to them
 * to handle. RLS (0054) returns only those plus, for admins, everything;
 * the filters here keep the page about the user's own tickets.
 */
export default async function MyFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; state?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = sp.tab === "assigned" ? "assigned" : "mine";
  const closed = sp.state === "closed";
  const t = await getTranslations("Feedback");
  const supabase = await createClient();

  const column = tab === "assigned" ? "assignee_id" : "created_by";
  let query = supabase.from("feedback_tickets").select(TICKET_LIST_SELECT).eq(column, user.id);
  query = closed ? query.not("status", "in", `(${OPEN_STATUSES.join(",")})`) : query.in("status", [...OPEN_STATUSES]);
  const [{ data }, { count: assignedCount }] = await Promise.all([
    query.order("last_activity_at", { ascending: false }).limit(LIMIT).returns<TicketListRow[]>(),
    supabase
      .from("feedback_tickets")
      .select("id", { count: "exact", head: true })
      .eq("assignee_id", user.id)
      .in("status", [...OPEN_STATUSES]),
  ]);
  const rows = data ?? [];

  const href = (next: { tab?: string; state?: string }) => {
    const p = new URLSearchParams();
    const nt = next.tab ?? tab;
    const ns = next.state ?? (closed ? "closed" : "open");
    if (nt !== "mine") p.set("tab", nt);
    if (ns === "closed") p.set("state", "closed");
    const q = p.toString();
    return q ? `/feedback?${q}` : "/feedback";
  };
  const pill = (active: boolean) =>
    cn(
      "rounded-md px-3 py-1.5 text-sm font-medium",
      active ? "bg-white text-primary shadow-sm" : "text-slate-600 hover:text-slate-900",
    );

  return (
    <div className="space-y-6">
      <div>
        <h1 className={pageTitleClass}>{t("listTitle")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-500">{t("listSubtitle")}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t("listTitle")} className="inline-flex gap-1 rounded-lg bg-slate-100 p-1">
          <Link href={href({ tab: "mine" })} aria-current={tab === "mine" ? "page" : undefined} className={pill(tab === "mine")}>
            {t("tabMine")}
          </Link>
          {(assignedCount ?? 0) > 0 || tab === "assigned" ? (
            <Link
              href={href({ tab: "assigned" })}
              aria-current={tab === "assigned" ? "page" : undefined}
              className={pill(tab === "assigned")}
            >
              {t("tabAssigned")}
              {(assignedCount ?? 0) > 0 && (
                <span className="ml-1.5 rounded-full bg-primary/10 px-1.5 text-xs text-primary">{assignedCount}</span>
              )}
            </Link>
          ) : null}
        </nav>
        <nav aria-label={t("status")} className="inline-flex gap-1 rounded-lg bg-slate-100 p-1">
          <Link href={href({ state: "open" })} aria-current={!closed ? "page" : undefined} className={pill(!closed)}>
            {t("viewOpen")}
          </Link>
          <Link href={href({ state: "closed" })} aria-current={closed ? "page" : undefined} className={pill(closed)}>
            {t("viewClosed")}
          </Link>
        </nav>
      </div>

      <Card>
        <CardBody className="p-0">
          {rows.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">
              {closed ? t("emptyClosed") : tab === "assigned" ? t("emptyAssigned") : t("empty")}
            </p>
          ) : (
            <table className="responsive-table w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-600">
                  <th className="px-5 py-3 font-medium">{t("colTicket")}</th>
                  <th className="px-3 py-3 font-medium">{t("colKind")}</th>
                  <th className="px-3 py-3 font-medium">{t("colModule")}</th>
                  <th className="px-3 py-3 font-medium">{tab === "assigned" ? t("colCreator") : t("colAssignee")}</th>
                  <th className="px-3 py-3 font-medium">{t("colStatus")}</th>
                  <th className="px-5 py-3 font-medium">{t("colUpdated")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const fresh = tab === "mine" && hasUpdate(r);
                  return (
                    <tr key={r.id} className="border-b border-slate-100 last:border-0">
                      <td data-label={t("colTicket")} className="px-5 py-3">
                        <Link
                          href={`/feedback/${r.id}`}
                          className="font-medium text-slate-900 [overflow-wrap:anywhere] hover:text-primary hover:underline"
                        >
                          <span className="text-slate-500">#{r.number}</span> {r.title}
                        </Link>
                        {fresh && (
                          <span className="ml-2 inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-primary">
                            <span aria-hidden className="h-2 w-2 rounded-full bg-primary" />
                            {t("updated")}
                          </span>
                        )}
                        <span className="block text-xs text-slate-500">{formatDateTime(r.created_at)}</span>
                      </td>
                      <td data-label={t("colKind")} className="px-3 py-3 text-slate-700">
                        <FeedbackKindLabel kind={r.kind} label={t(`kind_${r.kind}`)} />
                      </td>
                      <td data-label={t("colModule")} className="px-3 py-3 text-slate-600">
                        {t(`module_${r.module}`)}
                      </td>
                      <td data-label={tab === "assigned" ? t("colCreator") : t("colAssignee")} className="px-3 py-3 text-slate-600">
                        {tab === "assigned" ? (r.creator?.full_name ?? "—") : (r.assignee?.full_name ?? t("noAssignee"))}
                      </td>
                      <td data-label={t("colStatus")} className="px-3 py-3">
                        <FeedbackStatusBadge status={r.status} label={t(`status_${r.status}`)} />
                      </td>
                      <td data-label={t("colUpdated")} className="whitespace-nowrap px-5 py-3 text-slate-600">
                        {formatDateTime(r.last_activity_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>
      {rows.length >= LIMIT && <p className="text-xs text-slate-500">{t("limitNote", { max: LIMIT })}</p>}
    </div>
  );
}
