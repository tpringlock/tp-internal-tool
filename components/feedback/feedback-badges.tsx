import { Bug, Lightbulb, Sparkles } from "lucide-react";
import type { FeedbackKind, FeedbackStatus } from "@/lib/db/types";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<FeedbackStatus, string> = {
  new: "bg-blue-50 text-blue-700 ring-blue-200",
  in_progress: "bg-amber-50 text-amber-800 ring-amber-200",
  done: "bg-green-50 text-green-700 ring-green-200",
  wont_do: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** Ticket status pill (F1). Labels come from the caller (server or client). */
export function FeedbackStatusBadge({ status, label }: { status: FeedbackStatus; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        STATUS_TONE[status],
      )}
    >
      {label}
    </span>
  );
}

const KIND_ICON: Record<FeedbackKind, typeof Bug> = { bug: Bug, idea: Lightbulb, feature: Sparkles };
const KIND_TONE: Record<FeedbackKind, string> = {
  bug: "text-red-600",
  idea: "text-amber-600",
  feature: "text-primary",
};

/** Ticket kind with its icon. */
export function FeedbackKindLabel({ kind, label }: { kind: FeedbackKind; label: string }) {
  const Icon = KIND_ICON[kind];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Icon className={cn("h-4 w-4 shrink-0", KIND_TONE[kind])} aria-hidden />
      {label}
    </span>
  );
}
