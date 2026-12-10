import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardBody } from "@/components/ui/card";
import { ModuleEyebrow, pageTitleClass } from "@/components/page-title";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FeedbackKindLabel, FeedbackStatusBadge } from "@/components/feedback/feedback-badges";
import {
  FEEDBACK_KINDS,
  FEEDBACK_MODULES,
  FEEDBACK_STATUSES,
  OPEN_STATUSES,
  isFeedbackKind,
  isFeedbackModule,
  isFeedbackStatus,
} from "@/lib/feedback/feedback";
import { TICKET_LIST_SELECT, type TicketListRow } from "@/lib/feedback/feedback-server";
import { formatDateTime } from "@/lib/format";
import { isUuid } from "@/lib/utils";

const LIMIT = 200;
/** Status filter: one status, every open one (default) or all. */
const OPEN = "open";
const ALL = "all";
const UNASSIGNED = "none";

/**
 * Every ticket (F1), newest activity first, with filters. Admins only (RLS
 * also lets admins read every ticket). A row opens /feedback/<id>, where the
 * admin replies, changes the status and sets the handler.
 */
export default async function AdminFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; kind?: string; module?: string; assignee?: string; q?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const status = sp.status === ALL || isFeedbackStatus(sp.status) ? sp.status : OPEN;
  const kind = isFeedbackKind(sp.kind) ? sp.kind : null;
  const moduleId = isFeedbackModule(sp.module) ? sp.module : null;
  const assignee = sp.assignee === UNASSIGNED || isUuid(sp.assignee) ? sp.assignee : null;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const t = await getTranslations("Feedback");
  const supabase = await createClient();

  let query = supabase.from("feedback_tickets").select(TICKET_LIST_SELECT);
  if (status === OPEN) query = query.in("status", [...OPEN_STATUSES]);
  else if (status !== ALL) query = query.eq("status", status);
  if (kind) query = query.eq("kind", kind);
  if (moduleId) query = query.eq("module", moduleId);
  if (assignee === UNASSIGNED) query = query.is("assignee_id", null);
  else if (assignee) query = query.eq("assignee_id", assignee);
  if (q) {
    const n = /^#?(\d{1,9})$/.exec(q);
    query = n ? query.eq("number", Number(n[1])) : query.ilike("title", `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  }

  const [{ data }, { data: people }] = await Promise.all([
    query.order("last_activity_at", { ascending: false }).limit(LIMIT).returns<TicketListRow[]>(),
    supabase.from("profiles").select("id, full_name").eq("is_active", true).order("full_name"),
  ]);
  const rows = data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <ModuleEyebrow id="admin" />
        <h1 className={pageTitleClass}>{t("adminTitle")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-500">{t("adminSubtitle")}</p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="min-w-36">
          <label htmlFor="fb-status" className="mb-1 block text-xs font-medium text-slate-500">
            {t("status")}
          </label>
          <Select id="fb-status" name="status" defaultValue={status}>
            <option value={OPEN}>{t("viewOpen")}</option>
            <option value={ALL}>{t("all")}</option>
            {FEEDBACK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`status_${s}`)}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-36">
          <label htmlFor="fb-kind" className="mb-1 block text-xs font-medium text-slate-500">
            {t("kind")}
          </label>
          <Select id="fb-kind" name="kind" defaultValue={kind ?? ""}>
            <option value="">{t("all")}</option>
            {FEEDBACK_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`kind_${k}`)}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-36">
          <label htmlFor="fb-module" className="mb-1 block text-xs font-medium text-slate-500">
            {t("module")}
          </label>
          <Select id="fb-module" name="module" defaultValue={moduleId ?? ""}>
            <option value="">{t("all")}</option>
            {FEEDBACK_MODULES.map((m) => (
              <option key={m} value={m}>
                {t(`module_${m}`)}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-44">
          <label htmlFor="fb-assignee" className="mb-1 block text-xs font-medium text-slate-500">
            {t("assignee")}
          </label>
          <Select id="fb-assignee" name="assignee" defaultValue={assignee ?? ""}>
            <option value="">{t("all")}</option>
            <option value={UNASSIGNED}>{t("noAssignee")}</option>
            {(people ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-48 flex-1 sm:max-w-xs">
          <label htmlFor="fb-q" className="mb-1 block text-xs font-medium text-slate-500">
            {t("search")}
          </label>
          <Input id="fb-q" name="q" type="search" defaultValue={q} placeholder={t("searchPlaceholder")} />
        </div>
        <Button type="submit" variant="secondary">
          {t("apply")}
        </Button>
      </form>

      <Card>
        <CardBody className="p-0">
          {rows.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">{t("adminEmpty")}</p>
          ) : (
            <table className="responsive-table w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-600">
                  <th className="px-5 py-3 font-medium">{t("colTicket")}</th>
                  <th className="px-3 py-3 font-medium">{t("colKind")}</th>
                  <th className="px-3 py-3 font-medium">{t("colModule")}</th>
                  <th className="px-3 py-3 font-medium">{t("colCreator")}</th>
                  <th className="px-3 py-3 font-medium">{t("colAssignee")}</th>
                  <th className="px-3 py-3 font-medium">{t("colStatus")}</th>
                  <th className="px-5 py-3 font-medium">{t("colUpdated")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-0">
                    <td data-label={t("colTicket")} className="px-5 py-3">
                      <Link
                        href={`/feedback/${r.id}`}
                        className="font-medium text-slate-900 [overflow-wrap:anywhere] hover:text-primary hover:underline"
                      >
                        <span className="text-slate-500">#{r.number}</span> {r.title}
                      </Link>
                    </td>
                    <td data-label={t("colKind")} className="px-3 py-3 text-slate-700">
                      <FeedbackKindLabel kind={r.kind} label={t(`kind_${r.kind}`)} />
                    </td>
                    <td data-label={t("colModule")} className="px-3 py-3 text-slate-600">
                      {t(`module_${r.module}`)}
                    </td>
                    <td data-label={t("colCreator")} className="px-3 py-3 text-slate-600">
                      {r.creator?.full_name ?? "—"}
                      <span className="block text-xs text-slate-500">{formatDateTime(r.created_at)}</span>
                    </td>
                    <td data-label={t("colAssignee")} className="px-3 py-3 text-slate-600">
                      {r.assignee?.full_name ?? <span className="text-slate-400">{t("noAssignee")}</span>}
                    </td>
                    <td data-label={t("colStatus")} className="px-3 py-3">
                      <FeedbackStatusBadge status={r.status} label={t(`status_${r.status}`)} />
                    </td>
                    <td data-label={t("colUpdated")} className="whitespace-nowrap px-5 py-3 text-slate-600">
                      {formatDateTime(r.last_activity_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>
      <p className="text-xs text-slate-500">{t("limitNote", { max: LIMIT })}</p>
    </div>
  );
}
