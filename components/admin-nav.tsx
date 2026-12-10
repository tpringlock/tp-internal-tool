"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Activity,
  Briefcase,
  Building2,
  FileCode,
  FolderKanban,
  FolderLock,
  GraduationCap,
  Link2,
  MessageSquareText,
  Receipt,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { UserRole } from "@/lib/db/types";
import { AsideHeading, WorkspaceAside } from "@/components/workspace-aside";
import { SidebarNav, type SidebarNavSection } from "@/components/sidebar-nav";

type Key =
  | "clients"
  | "projects"
  | "misa"
  | "courses"
  | "users"
  | "documentAccess"
  | "shares"
  | "feedback"
  | "activity"
  | "docs"
  | "company";

const SECTIONS: {
  title: "sectionData" | "sectionTraining" | "sectionSystem";
  items: { href: string; key: Key; adminOnly: boolean; Icon: typeof Users }[];
}[] = [
  {
    title: "sectionData",
    items: [
      {
        // The shared partner catalogue (0050) lives outside the admin layout.
        href: "/partners",
        key: "clients",
        adminOnly: false,
        Icon: Briefcase,
      },
      {
        href: "/admin/projects",
        key: "projects",
        adminOnly: false,
        Icon: FolderKanban,
      },
      { href: "/admin/misa", key: "misa", adminOnly: false, Icon: Receipt },
    ],
  },
  {
    title: "sectionTraining",
    items: [
      {
        href: "/admin/academy",
        key: "courses",
        adminOnly: false,
        Icon: GraduationCap,
      },
    ],
  },
  {
    title: "sectionSystem",
    items: [
      { href: "/admin/users", key: "users", adminOnly: true, Icon: Users },
      // Who may upload into the Hành chính zone (C2, 0052).
      { href: "/admin/document-access", key: "documentAccess", adminOnly: true, Icon: FolderLock },
      // Every public share link: one file, partner folder, bundle (C4 + C6, 0053).
      { href: "/admin/shares", key: "shares", adminOnly: true, Icon: Link2 },
      // Feedback / bug report tickets (F1, 0054); meta = tickets still "Mới".
      { href: "/admin/feedback", key: "feedback", adminOnly: true, Icon: MessageSquareText },
      { href: "/admin/company", key: "company", adminOnly: true, Icon: Building2 },
      {
        href: "/admin/activity",
        key: "activity",
        adminOnly: true,
        Icon: Activity,
      },
      { href: "/admin/docs", key: "docs", adminOnly: true, Icon: FileCode },
    ],
  },
];

/**
 * Admin Panel sidebar, in the shared WorkspaceAside shell. Admin-only
 * sections are hidden from managers here; the pages and actions enforce it
 * server-side (requireAdmin).
 */
export function AdminNav({ role, newFeedback = null }: { role: UserRole; newFeedback?: number | null }) {
  const pathname = usePathname();
  const t = useTranslations("AdminNav");
  const tn = useTranslations("Nav");
  const tm = useTranslations("AppModules");

  const sections: SidebarNavSection[] = SECTIONS.map((section) => ({
    title: t(section.title),
    items: section.items
      .filter((item) => role === "admin" || !item.adminOnly)
      .map(({ href, key, Icon }) => ({
        href,
        label: t(key),
        icon: <Icon aria-hidden />,
        active: pathname === href || pathname.startsWith(href + "/"),
        meta: key === "feedback" && newFeedback ? t("feedbackNew", { count: newFeedback }) : undefined,
      })),
  })).filter((section) => section.items.length > 0);

  const current =
    sections.flatMap((s) => s.items).find((i) => i.active)?.label ??
    tm("admin.name");

  return (
    <WorkspaceAside
      label={tm("admin.name")}
      current={current}
      icon={<ShieldCheck className="h-4 w-4" aria-hidden />}
    >
      {() => (
        <>
          <AsideHeading
            title={tm("admin.name")}
            subtitle={t("signedInAs", {
              role: role === "admin" ? tn("admin") : tn("manager"),
            })}
          />
          <SidebarNav label={t("menu")} sections={sections} />
        </>
      )}
    </WorkspaceAside>
  );
}
