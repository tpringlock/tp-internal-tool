import { redirect } from "next/navigation";
import { requireBillingViewer } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

/** An old Bên A link: open the partner it moved to in 0050 (billing_customers.client_id). */
export default async function BillingCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireBillingViewer();
  const { id } = await params;
  const supabase = await createClient();
  const { data } = /^[0-9a-f-]{36}$/.test(id)
    ? await supabase.from("billing_customers").select("client_id").eq("id", id).maybeSingle()
    : { data: null };
  redirect(data?.client_id ? `/partners/${data.client_id}` : "/partners?role=customer");
}
