import { PartnerWorkspace } from "../../partner-workspace";

/** A supplier's documents (supplier zone, C2). */
export default async function SupplierWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ highlight?: string; page?: string; tab?: string }>;
}) {
  const { clientId } = await params;
  return <PartnerWorkspace zone="supplier" clientId={clientId} searchParams={await searchParams} />;
}
