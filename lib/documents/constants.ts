import type { DocType } from "@/lib/db/types";

/** Human-readable labels for document types, in display order. */
export const DOC_TYPES: { value: DocType; label: string }[] = [
  { value: "contract", label: "Contract" },
  { value: "addendum", label: "Contract addendum" },
  { value: "payment_record", label: "Payment record" },
  { value: "invoice", label: "Invoice" },
  { value: "debt_reconciliation", label: "Debt reconciliation statement" },
  { value: "handover_minutes", label: "Handover minutes" },
  { value: "correspondence", label: "Official correspondence" },
  { value: "meeting_minutes", label: "Meeting minutes" },
  // 0052 (C2)
  { value: "decision", label: "Decision" },
  { value: "license", label: "License / certificate" },
  { value: "other", label: "Other document" },
];

export const DOC_TYPE_LABEL: Record<DocType, string> = Object.fromEntries(
  DOC_TYPES.map((t) => [t.value, t.label]),
) as Record<DocType, string>;

// Accepted file types and the size limit: lib/documents/file-types.ts (C1).
