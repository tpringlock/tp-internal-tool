import { redirect } from "next/navigation";
import { requireBillingViewer } from "@/lib/auth/dal";

/** New Bên A = new partner (0050); `contract` sends it back to that contract's HSTT tab. */
export default async function NewBillingCustomerPage({
  searchParams,
}: {
  searchParams: Promise<{ contract?: string }>;
}) {
  await requireBillingViewer();
  const { contract } = await searchParams;
  const back = contract && /^[0-9a-f-]{36}$/.test(contract) ? `/billing/contracts/${contract}?tab=hstt` : null;
  redirect(back ? `/partners/new?return_to=${encodeURIComponent(back)}` : "/partners/new");
}
