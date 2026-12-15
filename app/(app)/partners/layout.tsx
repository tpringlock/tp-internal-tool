import { requirePartnerViewer } from "@/lib/auth/dal";
import { ClientMessages } from "@/components/client-messages";

/** Partner catalogue (0050): admins, managers, accountants and "Chỉ xem". */
export default async function PartnersLayout({ children }: { children: React.ReactNode }) {
  await requirePartnerViewer();
  return <ClientMessages module="partners">{children}</ClientMessages>;
}
