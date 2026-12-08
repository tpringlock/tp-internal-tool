import { describe, expect, it, vi } from "vitest";
import { partnerCatalogueBuffer } from "./partner-export";
import { readPartnerSheet } from "./partner-import";
import { matchPartners, type ExistingPartner } from "./partner-match";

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
