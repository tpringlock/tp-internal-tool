import type { Metadata } from "next";
import { resolveShare } from "@/lib/documents/share-resolve";
import { logShareOpened } from "@/lib/documents/share-log";
import { shareMetadata } from "@/lib/documents/share-metadata";
import { SharePageView } from "@/components/share/share-page-view";

/** Older partner folder link (/share/folder/<token>): same page as /s/<code>. */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return shareMetadata(await resolveShare("folder-token", token));
}

export default async function FolderSharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const share = await resolveShare("folder-token", token);
  if (share) await logShareOpened(share, "token");
  return <SharePageView share={share} base={`/api/share/folder/${token}`} />;
}
