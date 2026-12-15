import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardBody } from "@/components/ui/card";
import { pageTitleClass } from "@/components/page-title";
import { FeedbackKindLabel, FeedbackStatusBadge } from "@/components/feedback/feedback-badges";
import { canChangeStatus, hasUpdate, isFeedbackStatus, safePagePath } from "@/lib/feedback/feedback";
import { loadTicket } from "@/lib/feedback/feedback-server";
import type { FeedbackAttachment } from "@/lib/db/types";
import { formatDateTime } from "@/lib/format";
import { isUuid } from "@/lib/utils";
import { AssignForm, CommentForm, DeleteTicket, MarkSeen, StatusForm } from "./ticket-actions";

/** First letter of the given name (last word), like the header avatar. */
function initial(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[words.length - 1] ?? "").charAt(0) || "?").toLocaleUpperCase("vi");
}

function Screenshots({ files }: { files: FeedbackAttachment[] }) {
  if (files.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {files.map((f) => {
        const src = `/api/feedback/attachments/${f.id}`;
        return (
          <li key={f.id}>
            <a href={src} target="_blank" rel="noopener" className="block rounded-md focus-visible:outline-2 focus-visible:outline-primary">
              {/* Private image behind the session cookie; next/image cannot fetch it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={f.file_name}
                loading="lazy"
                className="h-28 w-40 rounded-md border border-slate-200 bg-slate-50 object-cover hover:border-primary"
              />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * One ticket (F1): what was sent, the thread, and the controls the viewer
 * has: everyone who sees it may comment; the handler and admins change the
 * status; admins set the handler and delete. RLS returns the ticket only to
 * its creator, its handler and admins.
 */
export default async function FeedbackTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const detail = await loadTicket(supabase, id);
  if (!detail) notFound();
  const { ticket, attachments, thread, names } = detail;
  const t = await getTranslations("Feedback");

  const isAdmin = user.profile.role === "admin";
  const isCreator = ticket.created_by === user.id;
  const mayChangeStatus = canChangeStatus({ id: user.id, role: user.profile.role }, ticket);
  const people = isAdmin
    ? ((await supabase.from("profiles").select("id, full_name").eq("is_active", true).order("full_name")).data ?? [])
    : [];
  const page = safePagePath(ticket.page_url);
  const context = Object.entries(ticket.context ?? {}).filter(([, v]) => typeof v === "string") as [string, string][];
  const statusLabel = (s: unknown) => (isFeedbackStatus(s) ? t(`status_${s}`) : "—");

  return (
    <div className="space-y-6">
      {isCreator && hasUpdate(ticket) && <MarkSeen id={ticket.id} />}
      <Link
        href={isAdmin && !isCreator ? "/admin/feedback" : "/feedback"}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {isAdmin && !isCreator ? t("backAdmin") : t("back")}
      </Link>

      <div>
        <h1 className={`${pageTitleClass} [overflow-wrap:anywhere]`}>
          <span className="text-slate-400">#{ticket.number}</span> {ticket.title}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
          <FeedbackStatusBadge status={ticket.status} label={t(`status_${ticket.status}`)} />
          <FeedbackKindLabel kind={ticket.kind} label={t(`kind_${ticket.kind}`)} />
          <span>{t(`module_${ticket.module}`)}</span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardBody>
              <p className="text-xs text-slate-500">
                {t("sentBy", { name: ticket.creator?.full_name ?? t("someone"), time: formatDateTime(ticket.created_at) })}
              </p>
              {ticket.description ? (
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800 [overflow-wrap:anywhere]">{ticket.description}</p>
              ) : (
                <p className="mt-2 text-sm italic text-slate-500">{t("noDescription")}</p>
              )}
              <Screenshots files={attachments} />
            </CardBody>
          </Card>

          <section aria-labelledby="feedback-thread" className="space-y-3">
            <h2 id="feedback-thread" className="text-base font-semibold text-slate-900">
              {t("thread")}
            </h2>
            {thread.length === 0 && <p className="text-sm text-slate-500">{t("noComments")}</p>}
            <ol className="space-y-3">
              {thread.map((c) => {
                const who = c.author?.full_name ?? t("someone");
                if (c.kind !== "comment") {
                  const to = c.meta?.to;
                  const text =
                    c.kind === "status"
                      ? t("eventStatus", { name: who, from: statusLabel(c.meta?.from), to: statusLabel(to) })
                      : typeof to === "string"
                        ? t("eventAssign", { name: who, to: names[to] ?? t("someone") })
                        : t("eventUnassign", { name: who });
                  return (
                    <li key={c.id} className="flex flex-wrap items-baseline gap-x-2 px-1 text-xs text-slate-500">
                      <span className="font-medium text-slate-600">{text}</span>
                      <span>{formatDateTime(c.created_at)}</span>
                    </li>
                  );
                }
                return (
                  <li key={c.id}>
                    <Card>
                      <CardBody className="flex gap-3">
                        <span
                          aria-hidden
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                        >
                          {initial(who)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm">
                            <span className="font-semibold text-slate-900">{who}</span>{" "}
                            <span className="text-xs text-slate-500">{formatDateTime(c.created_at)}</span>
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800 [overflow-wrap:anywhere]">{c.body}</p>
                          <Screenshots files={c.attachments} />
                        </div>
                      </CardBody>
                    </Card>
                  </li>
                );
              })}
            </ol>
            <Card>
              <CardBody>
                <CommentForm ticketId={ticket.id} />
              </CardBody>
            </Card>
          </section>
        </div>

        <aside className="space-y-4">
          <Card>
            <CardBody className="space-y-4 text-sm">
              {mayChangeStatus && <StatusForm id={ticket.id} status={ticket.status} />}
              {isAdmin ? (
                <AssignForm id={ticket.id} assigneeId={ticket.assignee_id} people={people} />
              ) : (
                <div>
                  <p className="text-sm font-medium text-slate-700">{t("assignee")}</p>
                  <p className="mt-0.5 text-slate-600">{ticket.assignee?.full_name ?? t("noAssignee")}</p>
                </div>
              )}
              {ticket.assignee_id === user.id && <p className="text-xs text-primary">{t("handlerNote")}</p>}
              <div>
                <p className="text-sm font-medium text-slate-700">{t("page")}</p>
                {page ? (
                  <Link href={page} className="mt-0.5 inline-flex max-w-full items-center gap-1 text-primary hover:underline">
                    <span className="truncate font-mono text-xs">{page}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  </Link>
                ) : (
                  <p className="mt-0.5 text-slate-500">—</p>
                )}
              </div>
              {(isAdmin || ticket.assignee_id === user.id) && context.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-slate-700">{t("details")}</summary>
                  <dl className="mt-2 space-y-1 text-xs text-slate-600">
                    {context.map(([k, v]) => (
                      <div key={k}>
                        <dt className="font-medium text-slate-500">{k}</dt>
                        <dd className="[overflow-wrap:anywhere]">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
              {ticket.closed_at && (
                <p className="text-xs text-slate-500">{t("closedAt", { time: formatDateTime(ticket.closed_at) })}</p>
              )}
            </CardBody>
          </Card>
          {isAdmin && <DeleteTicket id={ticket.id} number={ticket.number} />}
        </aside>
      </div>
    </div>
  );
}
