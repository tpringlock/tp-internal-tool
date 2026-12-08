import { redirect } from "next/navigation";
import { requireBillingViewer } from "@/lib/auth/dal";

/** Bên A lives in the partner catalogue since 0050. */
export default async function BillingCustomersPage() {
  await requireBillingViewer();
  redirect("/partners?role=customer");
}
