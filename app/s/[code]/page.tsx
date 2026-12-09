import type { Metadata } from "next";
import { resolveShare } from "@/lib/documents/share-resolve";
import { logShareOpened } from "@/lib/documents/share-log";
import { shareMetadata } from "@/lib/documents/share-metadata";
import { SharePageView } from "@/components/share/share-page-view";

/**
 * Public short link (C4 + C6): /s/<12 characters> opens a one-file link, a
 * partner folder link or a bundle. No sign-in; the code is the capability
 * (lib/documents/share-resolve.ts checks it is live).
 */
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  return shareMetadata(await resolveShare("code", code));
}

export default async function ShortSharePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const share = await resolveShare("code", code);
  if (share) await logShareOpened(share, "short");
  return <SharePageView share={share} base={`/api/s/${share?.code ?? code}`} />;
}
