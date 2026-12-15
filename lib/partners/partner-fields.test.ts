import { describe, expect, it } from "vitest";
import { PARTNER_CODE_RE, codeKey, isValidTaxCode, nameKey, normalizeTaxCode, partnerAsBenA } from "./partner-fields";

describe("partner fields", () => {
  it("normalises tax codes and checks their format", () => {
    expect(normalizeTaxCode(" 2300 856 941 ")).toBe("2300856941");
    expect(normalizeTaxCode("  ")).toBeNull();
    expect(isValidTaxCode("2300856941")).toBe(true);
    expect(isValidTaxCode("0101162254-001")).toBe(true);
    expect(isValidTaxCode("23813891039129")).toBe(false);
  });

  it("compares codes case-insensitively and names ignoring spaces / case", () => {
    expect(codeKey(" kh-0159 ")).toBe(codeKey("KH-0159"));
    expect(nameKey("Trần  Thị Ngọc Yến")).toBe(nameKey("TRẦN THỊ NGỌC YẾN"));
  });

  it("partner codes: letters, digits and _ - . / only", () => {
    expect(["KH-0159", "VIỆTPANEL", "NCC.01", "HN/01"].every((c) => PARTNER_CODE_RE.test(c))).toBe(true);
    expect(["A B", "A,B", ""].some((c) => PARTNER_CODE_RE.test(c))).toBe(false);
  });

  it("maps a partner onto the Bên A fields the HSTT prints", () => {
    const vp = {
      id: "x",
      code: "KH-0159",
      name: "CÔNG TY TNHH XÂY DỰNG VIỆT PANEL",
      name_normal: "Công ty TNHH xây dựng Việt Panel",
      short_name: "Việt Panel",
      tax_code: "2300856941",
      address: "Thôn Đông Phù, Xã Tiên Du, Tỉnh Bắc Ninh, Việt Nam",
      phone: "0222 6535 699",
      bank_account: null,
      bank_name: null,
      representative: "Ông A",
      representative_title: "Giám đốc",
    };
    expect(partnerAsBenA(vp)).toEqual({
      ten_in_hoa: vp.name,
      ten_thuong: vp.name_normal,
      ten_rut_gon: "Việt Panel",
      dia_chi: vp.address,
      dien_thoai: "0222 6535 699",
      so_tk: "",
      ngan_hang: "",
      mst: "2300856941",
      dai_dien: "Ông A",
      chuc_vu: "Giám đốc",
    });
    // No normal-case name: the "Căn cứ" sentence uses the printed name.
    expect(partnerAsBenA({ ...vp, name_normal: null }).ten_thuong).toBe(vp.name);
  });
});
