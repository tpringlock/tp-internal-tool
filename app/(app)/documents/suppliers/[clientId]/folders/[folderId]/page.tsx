import { FolderView } from "../../../../folder-view";

/** A folder of a partner in the supplier zone (C2). */
export default async function PartnerFolderPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string; folderId: string }>;
  searchParams: Promise<{ page?: string; highlight?: string }>;
}) {
  const { clientId, folderId } = await params;
  return <FolderView zone="supplier" clientId={clientId} folderId={folderId} searchParams={await searchParams} />;
}
