import { FolderView } from "../../folder-view";

/** A folder of the Hành chính zone (C2). */
export default async function AdminZoneFolderPage({
  params,
  searchParams,
}: {
  params: Promise<{ folderId: string }>;
  searchParams: Promise<{ page?: string; highlight?: string }>;
}) {
  const { folderId } = await params;
  return <FolderView zone="admin" folderId={folderId} searchParams={await searchParams} />;
}
