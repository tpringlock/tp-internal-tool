"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Building2, Folder, Landmark, Plus, Search, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog } from "@/components/ui/dialog";
import { AsideHeading, WorkspaceAside } from "@/components/workspace-aside";
import { CreateClientForm } from "@/app/(app)/admin/clients/client-forms";
import type { DocumentZone } from "@/lib/db/types";
import { NewFolderButton } from "./folder-actions";
import { AddSupplierForm } from "./add-supplier-form";

export interface SidebarClient {
  id: string;
  name: string;
  count: number;
}

/** Top-level folder of the Hành chính zone. */
export interface SidebarFolder {
  id: string;
  name: string;
  href: string;
  count: number;
}

/** Lower-case and strip Vietnamese diacritics so "ha noi" finds "Hà Nội". */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

const CLIENT_ICON_ID = "client-sidebar-building";

/**
 * lucide's Building2 as a single <symbol>. Every customer row references it
 * with <use> instead of inlining the full five-path SVG, which kept ~560 B of
 * markup and 6 DOM nodes per row in a list that can hold hundreds of rows.
 * Paths and stroke attributes match lucide-react's Building2 exactly.
 */
function ClientIconSymbol() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute">
      <symbol
        id={CLIENT_ICON_ID}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10 12h4" />
        <path d="M10 8h4" />
        <path d="M14 21v-3a2 2 0 0 0-4 0v3" />
        <path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2" />
        <path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
      </symbol>
    </svg>
  );
}

/** Zone and partner / folder id from the URL (C2 routes). */
function activeLocation(pathname: string): { zone: DocumentZone | null; id?: string } {
  const admin = pathname.match(/^\/documents\/hanh-chinh(?:\/([^/]+))?/);
  if (admin) return { zone: "admin", id: admin[1] };
  const partner = pathname.match(/^\/documents\/(clients|suppliers)\/([^/]+)/);
  if (partner) return { zone: partner[1] === "suppliers" ? "supplier" : "customer", id: partner[2] };
  return { zone: null };
}

const ZONES: { zone: DocumentZone; Icon: typeof Building2; key: "zoneAdmin" | "zoneCustomer" | "zoneSupplier" }[] = [
  { zone: "admin", Icon: Landmark, key: "zoneAdmin" },
  { zone: "customer", Icon: Building2, key: "zoneCustomer" },
  { zone: "supplier", Icon: Truck, key: "zoneSupplier" },
];

/**
 * Documents workspace sidebar (C2): three zones — Hành chính (top-level
 * folders), Khách hàng and Nhà cung cấp (partners) — in the shared
 * WorkspaceAside shell (sticky column on `lg`+, drawer below).
 */
export function ClientSidebar({
  customers,
  suppliers,
  adminFolders,
  canManage,
  canAddAdminFolder,
}: {
  customers: SidebarClient[];
  suppliers: SidebarClient[];
  adminFolders: SidebarFolder[];
  canManage: boolean;
  canAddAdminFolder: boolean;
}) {
  const t = useTranslations("DocWorkspace");
  const tf = useTranslations("DocFolders");
  const pathname = usePathname();
  const location = activeLocation(pathname);
  // The tab follows the page's zone; switching tabs only changes the list.
  const [zone, setZone] = useState<DocumentZone>(location.zone ?? "customer");
  const [prevPath, setPrevPath] = useState(pathname);
  if (pathname !== prevPath) {
    setPrevPath(pathname);
    if (location.zone) setZone(location.zone);
  }
  const [addOpen, setAddOpen] = useState(false);

  const clients = zone === "supplier" ? suppliers : customers;
  const activeId = location.zone === zone ? location.id : undefined;
  const current =
    location.zone === "admin"
      ? tf("zoneAdmin")
      : location.zone
        ? (location.zone === "supplier" ? suppliers : customers).find((c) => c.id === location.id)?.name
        : undefined;

  return (
    <>
      {/* Rendered once here: WorkspaceAside mounts the list twice while the
          mobile drawer is open, and the symbol id must stay unique. */}
      <ClientIconSymbol />
      <WorkspaceAside
        label={tf("zones")}
        current={current ?? tf("chooseZone")}
        icon={<Building2 className="h-4 w-4" aria-hidden />}
        widthClass="w-80"
      >
        {() => (
          <>
            <div role="tablist" aria-label={tf("zones")} className="mx-5 mt-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 pr-1 lg:mt-5">
              {ZONES.map(({ zone: z, Icon, key }) => (
                <button
                  key={z}
                  type="button"
                  role="tab"
                  aria-selected={zone === z}
                  onClick={() => setZone(z)}
                  className={cn(
                    "flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium leading-tight transition-colors",
                    zone === z ? "bg-white text-primary shadow-sm" : "text-slate-500 hover:text-slate-800",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  <span className="max-w-full truncate">{tf(key)}</span>
                </button>
              ))}
            </div>
            {zone === "admin" ? (
              <AdminFolderList folders={adminFolders} activeHref={pathname} canAdd={canAddAdminFolder} />
            ) : (
              <ClientList
                key={zone}
                zone={zone}
                clients={clients}
                activeId={activeId}
                canManage={canManage}
                onAdd={() => setAddOpen(true)}
              />
            )}
          </>
        )}
      </WorkspaceAside>

      {canManage && (
        <Dialog
          open={addOpen}
          onClose={() => setAddOpen(false)}
          title={zone === "supplier" ? tf("addSupplier") : t("addCustomer")}
        >
          {zone === "supplier" ? (
            <AddSupplierForm partners={customers.filter((c) => !suppliers.some((s) => s.id === c.id))} />
          ) : (
            <CreateClientForm />
          )}
        </Dialog>
      )}
    </>
  );
}

function AdminFolderList({
  folders,
  activeHref,
  canAdd,
}: {
  folders: SidebarFolder[];
  activeHref: string;
  canAdd: boolean;
}) {
  const tf = useTranslations("DocFolders");
  const t = useTranslations("DocWorkspace");
  return (
    <>
      <AsideHeading
        title={tf("zoneAdmin")}
        subtitle={
          <Link href="/documents/hanh-chinh" className="hover:text-primary hover:underline">
            {tf("folderCount", { count: folders.length })}
          </Link>
        }
        action={canAdd && <NewFolderButton zone="admin" compact />}
      />
      <nav aria-label={tf("zoneAdmin")} className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-5">
        {folders.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-slate-500">{tf("noFolders")}</p>
        ) : (
          folders.map((f) => {
            const isActive = activeHref === f.href || activeHref.startsWith(`${f.href}/`);
            return (
              <Link
                key={f.id}
                href={f.href}
                prefetch={false}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors",
                  isActive ? "border-primary/30 bg-primary/5" : "border-transparent hover:border-slate-200 hover:bg-slate-50",
                )}
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                    isActive ? "bg-primary text-white" : "bg-amber-50 text-amber-600",
                  )}
                >
                  <Folder className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "line-clamp-2 text-sm font-semibold leading-snug",
                      isActive ? "text-primary" : "text-slate-800",
                    )}
                  >
                    {f.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">{t("fileCount", { count: f.count })}</span>
                </span>
              </Link>
            );
          })
        )}
      </nav>
    </>
  );
}

function ClientList({
  zone,
  clients,
  activeId,
  canManage,
  onAdd,
}: {
  zone: Exclude<DocumentZone, "admin">;
  clients: SidebarClient[];
  activeId: string | undefined;
  canManage: boolean;
  onAdd: () => void;
}) {
  const t = useTranslations("DocWorkspace");
  const tf = useTranslations("DocFolders");
  const isSupplier = zone === "supplier";
  const router = useRouter();
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = fold(query.trim());
    return q ? clients.filter((c) => fold(c.name).includes(q)) : clients;
  }, [clients, query]);

  return (
    <>
      <AsideHeading
        title={isSupplier ? tf("zoneSupplier") : t("customers")}
        subtitle={isSupplier ? tf("supplierCount", { count: clients.length }) : t("customerCount", { count: clients.length })}
        action={
          canManage && (
            <button
              type="button"
              onClick={onAdd}
              aria-label={isSupplier ? tf("addSupplier") : t("addCustomer")}
              title={isSupplier ? tf("addSupplier") : t("addCustomer")}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-white shadow-sm transition-colors hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" />
            </button>
          )
        }
      />

      <div className="px-5 pb-3">
        <label className="relative block">
          <span className="sr-only">{isSupplier ? tf("filterSuppliers") : t("filterCustomers")}</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isSupplier ? tf("filterSuppliers") : t("filterCustomers")}
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-primary focus-visible:bg-white focus-visible:outline-none"
          />
        </label>
      </div>

      <nav
        aria-label={isSupplier ? tf("zoneSupplier") : t("customers")}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-5"
      >
        {visible.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-slate-500">
            {clients.length === 0
              ? isSupplier
                ? tf("noSuppliers")
                : t("noCustomers")
              : t("noCustomerMatches")}
          </p>
        ) : (
          visible.map((c) => {
            const isActive = c.id === activeId;
            const href = `/documents/${isSupplier ? "suppliers" : "clients"}/${c.id}`;
            return (
              // Viewport prefetch is off: the list can hold hundreds of
              // customers and each prefetch is a dynamic server render. Warm
              // the route on intent (hover/focus/touch) instead.
              <Link
                key={c.id}
                href={href}
                prefetch={false}
                onMouseEnter={() => router.prefetch(href)}
                onFocus={() => router.prefetch(href)}
                onTouchStart={() => router.prefetch(href)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3 py-3 transition-colors",
                  isActive
                    ? "border-primary/30 bg-primary/5"
                    : "border-transparent hover:border-slate-200 hover:bg-slate-50",
                )}
              >
                <span
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                    isActive
                      ? "bg-primary text-white"
                      : "bg-slate-100 text-slate-500",
                  )}
                >
                  <svg className="h-[18px] w-[18px]" aria-hidden>
                    <use href={`#${CLIENT_ICON_ID}`} />
                  </svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "line-clamp-2 text-sm font-semibold leading-snug",
                      isActive ? "text-primary" : "text-slate-800",
                    )}
                  >
                    {c.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {t("fileCount", { count: c.count })}
                  </span>
                </span>
              </Link>
            );
          })
        )}
      </nav>
    </>
  );
}
