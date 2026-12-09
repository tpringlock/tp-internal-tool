import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Ringlock TP branding on the public share pages (C4). Figures from
 * ringlocktp.vn; edit them here.
 */
export const SHARE_STATS = [
  { value: "13", key: "statYears" },
  { value: "1000+", key: "statProjects" },
  { value: "80+", key: "statStaff" },
  { value: "300+", key: "statCustomers" },
] as const;

export const BRAND_BLUE = "#0b76ba";
export const BRAND_NAVY = "#0a2f4c";

export interface PublicContact {
  companyName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  zalo: string;
}

/**
 * Contact block of the company profile (Hồ sơ công ty) for anonymous
 * visitors, through public_company_contact() (0053): only these six fields,
 * never tax code or bank details. Empty fields are hidden by the page.
 */
export const loadPublicContact = cache(async (): Promise<PublicContact | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("public_company_contact");
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) return null;
  return {
    companyName: row.ten_thuong?.trim() ?? "",
    address: row.dia_chi?.trim() ?? "",
    phone: row.dien_thoai?.trim() ?? "",
    email: row.email?.trim() ?? "",
    website: row.website?.trim() ?? "",
    zalo: row.zalo?.trim() ?? "",
  };
});
