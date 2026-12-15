/**
 * Message namespaces that Client Components read via useTranslations, per
 * area of the app. Only these are serialized into the page payload; the rest
 * of messages/*.json stays on the server (getTranslations).
 *
 * The root layout provides SHELL (header, module switcher, breadcrumb, toast).
 * Each module layout nests a provider with SHELL plus its own list, because a
 * nested NextIntlClientProvider replaces (does not merge) its parent's
 * messages. client-namespaces.test.ts walks the import graph and fails if a
 * Client Component uses a namespace its area does not provide.
 */
export const SHELL_NAMESPACES = [
  "Common",
  "Errors",
  "Nav",
  "AppModules",
  "Breadcrumb",
  "Profile",
  // Header feedback button + dialog (F1) and the /feedback pages.
  "Feedback",
] as const;

export const MODULE_NAMESPACES = {
  auth: ["Auth"],
  documents: ["Admin", "DocFolders", "DocTypes", "DocWorkspace", "Documents", "ShareBundles", "Shares"],
  academy: ["Academy", "AcademyAdmin", "AcademyNav", "DocWorkspace"],
  admin: [
    "AcademyAdmin",
    "Admin",
    "AdminNav",
    "DocAccess",
    "DocWorkspace",
    "Hstt",
    "MisaData",
    "MisaSync",
    "MisaTest",
    "Shares",
  ],
  // Partner catalogue (0050); "Admin" for the shared client / project controls.
  partners: ["Admin", "Partners"],
  billing: ["Billing", "BillingFiles", "ContractImport", "BillingNav", "BillingPresets", "BillingAlerts", "BillingPrices", "BillingReports", "DocWorkspace", "Hstt", "HsttTemplates"],
} as const satisfies Record<string, readonly string[]>;

export type ClientModule = keyof typeof MODULE_NAMESPACES;

/** Shell namespaces plus the module's own, deduplicated. */
export function moduleNamespaces(module: ClientModule): string[] {
  return [...new Set<string>([...SHELL_NAMESPACES, ...MODULE_NAMESPACES[module]])];
}

/** The subset of `messages` under the given top-level namespaces. */
export function pickMessages<T extends Record<string, unknown>>(
  messages: T,
  namespaces: readonly string[],
): Partial<T> {
  const out: Partial<T> = {};
  for (const ns of namespaces) {
    if (ns in messages) out[ns as keyof T] = messages[ns as keyof T];
  }
  return out;
}
