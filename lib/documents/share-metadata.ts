import "server-only";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { loadPublicContact } from "./share-brand";
import type { ResolvedShare } from "./share-resolve";

/** Name a share link shows when pasted in a chat: the file, bundle or partner. */
export function shareDisplayName(share: ResolvedShare): string {
  return share.kind === "file" ? share.file.name : share.title;
}

/**
 * Title and description of a share page (C4). A dead link gets the plain
 * brand title, so its file name does not leak. Never indexed.
 */
export async function shareMetadata(share: ResolvedShare | null): Promise<Metadata> {
  const t = await getTranslations("ShareSite");
  const contact = await loadPublicContact();
  const description = t("metaDescription", { company: contact?.companyName || t("companyFallback") });
  const title = share ? t("metaTitle", { name: shareDisplayName(share) }) : t("brandName");
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, siteName: t("brandName"), type: "website", locale: "vi_VN" },
    twitter: { card: "summary_large_image", title, description },
  };
}
