import { PartnerWorkspace } from "../../partner-workspace";

/** A customer's documents (customer zone, C2). */
export default async function ClientWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ highlight?: string; page?: string; project?: string; tab?: string }>;
}) {
  const { clientId } = await params;
  return <PartnerWorkspace zone="customer" clientId={clientId} searchParams={await searchParams} />;
}
