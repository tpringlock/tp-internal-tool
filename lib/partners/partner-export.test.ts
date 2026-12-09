import { describe, expect, it, vi } from "vitest";
import { partnerCatalogueBuffer } from "./partner-export";
import { readPartnerSheet } from "./partner-import";
import { matchPartners, type ExistingPartner } from "./partner-match";
import { matchSites, type ExistingSite, type SiteContract } from "./site-match";
import { readSiteSheet } from "./site-import";

vi.setConfig({ testTimeout: 30_000 });

const base = {
  name_normal: null,
  short_name: null,
  tax_code: null,
  address: null,
  phone: null,
  email: null,
  bank_account: null,
  bank_name: null,
  representative: null,
  representative_title: null,
  contact_name: null,
  contact_phone: null,
  misa_code: null,
  note: null,
  is_customer: true,
  is_supplier: false,
  rents_to_tp: false,
  rents_from_tp: false,
  trades_with_tp: false,
};

const PARTNERS: ExistingPartner[] = [
  { ...base, id: "1", code: "KH-0159", name: "CÔNG TY VIỆT PANEL", name_normal: "Công ty Việt Panel", tax_code: "2300856941", phone: "0222 6535 699" },
  { ...base, id: "2", code: "NCC-01", name: "NCC MỘT", tax_code: "0101162254", is_customer: false, is_supplier: true, rents_to_tp: true },
  { ...base, id: "3", code: "KH-0002", name: "VỪA KHÁCH VỪA NCC", tax_code: "0106300187", is_supplier: true, trades_with_tp: true },
];

describe("partnerCatalogueBuffer", () => {
  it("customers and suppliers go to their sheets, and the untouched file imports as no change", async () => {
    const buf = await partnerCatalogueBuffer(PARTNERS);
    const customers = await readPartnerSheet(buf, "KHACH_HANG");
    const suppliers = await readPartnerSheet(buf, "NHA_CUNG_CAP");
    expect(customers.rows.map((r) => r.values.code)).toEqual(["KH-0002", "KH-0159"]);
    expect(suppliers.rows.map((r) => r.values.code)).toEqual(["KH-0002", "NCC-01"]);
    expect(customers.rows[1].values).toMatchObject({ tax_code: "2300856941", phone: "0222 6535 699", name_normal: "Công ty Việt Panel" });

    for (const sheet of [customers, suppliers]) {
      const p = matchPartners(sheet, PARTNERS);
      expect(p.counts).toEqual({ inserted: 0, updated: 0, recoded: 0, unchanged: 2, errors: 0 });
    }
  });
});

describe("CONG_TRINH export", () => {
  const sites: ExistingSite[] = [
    { id: "s1", code: "VP-SENCI", name: "Senci", client_id: "1", address: "Tiên Du", status: "active", created_by: null },
    { id: "s2", code: "AB-1", name: "Kho cũ", client_id: "3", address: null, status: "archived", created_by: null },
  ];
  const contracts: SiteContract[] = [
    {
      id: "c1",
      code: "vietpanel-senci",
      misa_kho: "VIETPANEL-01",
      project_id: "s1",
      contract_no: "01/2026/HĐ",
      contract_start: "2026-07-26",
      period_start_day: 26,
      count_delivery_day: true,
      count_return_day: false,
      contract_date: "2026-07-20",
    },
  ];

  it("writes sites with their contract, and the untouched sheet imports as no change", async () => {
    const buf = await partnerCatalogueBuffer(PARTNERS, sites, contracts);
    const sheet = await readSiteSheet(buf);
    expect(sheet.errors).toEqual([]);
    expect(sheet.rows.map((r) => r.values)).toEqual([
      {
        ma_kh: "KH-0002",
        ma_cong_trinh: "AB-1",
        ten_cong_trinh: "Kho cũ",
        dia_chi: "",
        misa_kho: "",
        so_hop_dong: "",
        ngay_ky: "",
        ngay_bat_dau: "",
        ngay_dau_ky: "",
        tinh_ngay_giao: "",
        tinh_ngay_tra: "",
        trang_thai: "Đã kết thúc",
        ghi_chu: "",
      },
      {
        ma_kh: "KH-0159",
        ma_cong_trinh: "VP-SENCI",
        ten_cong_trinh: "Senci",
        dia_chi: "Tiên Du",
        misa_kho: "VIETPANEL-01",
        so_hop_dong: "01/2026/HĐ",
        ngay_ky: "20/07/2026",
        ngay_bat_dau: "26/07/2026",
        ngay_dau_ky: "26",
        tinh_ngay_giao: "Có",
        tinh_ngay_tra: "Không",
        trang_thai: "Đang thuê",
        ghi_chu: "",
      },
    ]);
    const p = matchSites(sheet, { partners: PARTNERS, sites, contracts });
    expect(p.issues).toEqual([]);
    expect(p.counts).toEqual({ inserted: 0, updated: 0, unchanged: 2, errors: 0, linked: 0 });
    expect(p.rows[1].linkedAlready).toBe("vietpanel-senci");
  });
});
