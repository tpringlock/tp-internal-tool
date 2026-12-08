import { redirect } from "next/navigation";
import { requireContentManager } from "@/lib/auth/dal";

/** Companies are partners since 0050: the manage page is /partners/[id]. */
export default async function ClientManagePage({ params }: { params: Promise<{ id: string }> }) {
  await requireContentManager();
  const { id } = await params;
  redirect(`/partners/${id}`);
}
