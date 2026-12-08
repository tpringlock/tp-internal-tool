import { redirect } from "next/navigation";
import { requireContentManager } from "@/lib/auth/dal";

/** Companies are partners since 0050: one catalogue at /partners. */
export default async function AdminClientsPage() {
  await requireContentManager();
  redirect("/partners");
}
