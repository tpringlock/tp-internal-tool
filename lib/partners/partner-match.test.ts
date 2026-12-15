import { describe, expect, it } from "vitest";
import { buildPartnerPayload, matchPartners, type ExistingPartner } from "./partner-match";
import type { PartnerSheetData, PartnerSheetRow } from "./partner-import";
import type { PartnerField } from "./partner-fields";

const blank = {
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

const EXISTING: ExistingPartner[] = [
  { ...blank, id: "vp", code: "KH-0159", name: "CÔNG TY TNHH XÂY DỰNG VIỆT PANEL", tax_code: "2300856941", address: "Bắc Ninh" },
  { ...blank, id: "abc", code: "KH-0001", name: "CÔNG TY ABC", tax_code: "0101162254" },
  { ...blank, id: "yen1", code: "KH-0149", name: "Trần Thị Ngọc Yến" },
];

function sheet(fields: PartnerField[], rows: PartnerSheetRow["values"][], sheetName: PartnerSheetData["sheet"] = "KHACH_HANG"): PartnerSheetData {
  return {
    sheet: sheetName,
    fields,
    unknownHeaders: [],
    errors: [],
    rows: rows.map((values, i) => ({ row: i + 2, values })),
  };
}

const F: PartnerField[] = ["code", "name", "tax_code", "address"];

describe("matchPartners", () => {
  it("updates by code (case ignored) and only lists changed cells; absent columns are kept", () => {
    const p = matchPartners(
      sheet(["code", "name", "tax_code"], [{ code: "kh-0001", name: "CÔNG TY ABC", tax_code: "0101 162 254" }]),
      EXISTING,
    );
    expect(p.rows[0]).toMatchObject({ op: "update", id: "abc", recodeFrom: "KH-0001" });
    expect(p.rows[0].changes).toEqual([{ field: "code", before: "KH-0001", after: "kh-0001" }]);
    expect(p.counts).toEqual({ inserted: 0, updated: 1, recoded: 1, unchanged: 0, errors: 0 });
  });

  it("a row that changes nothing is unchanged and the file cannot be imported", () => {
    const spaced = EXISTING.map((e) => (e.id === "abc" ? { ...e, tax_code: "0101 162 254" } : e));
    const p = matchPartners(sheet(["code", "name", "tax_code"], [{ code: "KH-0001", name: "CÔNG TY ABC", tax_code: "0101162254" }]), spaced);
    expect(p.rows[0].op).toBe("unchanged");
    expect(p.canImport).toBe(false);
  });

  it("new code + known tax code = update with a new code (KH-xxxx -> company code)", () => {
    const p = matchPartners(
      sheet(F, [{ code: "VIETPANEL", name: "CÔNG TY TNHH XÂY DỰNG VIỆT PANEL", tax_code: "2300856941", address: "" }]),
      EXISTING,
    );
    expect(p.rows[0]).toMatchObject({ op: "update", id: "vp", recodeFrom: "KH-0159" });
    // Empty cell clears the stored value.
    expect(p.rows[0].changes).toEqual([
      { field: "code", before: "KH-0159", after: "VIETPANEL" },
      { field: "address", before: "Bắc Ninh", after: null },
    ]);
    expect(buildPartnerPayload(p)).toEqual([{ id: "vp", code: "VIETPANEL", address: null }]);
  });

  it("code of one partner and tax code of another is an error", () => {
    const p = matchPartners(sheet(F, [{ code: "KH-0001", name: "X", tax_code: "2300856941", address: "" }]), EXISTING);
    expect(p.rows[0].op).toBe("error");
    expect(p.issues[0].message).toContain("KH-0159");
    expect(p.canImport).toBe(false);
  });

  it("inserts a new partner with every present field and the customer role", () => {
    const p = matchPartners(sheet(F, [{ code: "NEW-01", name: "CÔNG TY MỚI", tax_code: "0106300187", address: "" }]), EXISTING);
    expect(p.rows[0].op).toBe("insert");
    expect(buildPartnerPayload(p)).toEqual([
      { id: null, code: "NEW-01", name: "CÔNG TY MỚI", tax_code: "0106300187", address: null, is_customer: true },
    ]);
    expect(p.canImport).toBe(true);
  });

  it("supplier sheet inserts a supplier only, with its relations", () => {
    const p = matchPartners(
      sheet(["code", "name", "rents_to_tp", "trades_with_tp"], [{ code: "NCC-1", name: "NCC MỘT", rents_to_tp: "Có", trades_with_tp: "" }], "NHA_CUNG_CAP"),
      EXISTING,
    );
    expect(buildPartnerPayload(p)).toEqual([
      { id: null, code: "NCC-1", name: "NCC MỘT", rents_to_tp: true, trades_with_tp: false, is_supplier: true, is_customer: false },
    ]);
  });

  it("an empty relation cell clears it; an absent relation column keeps it", () => {
    const supplier = [{ ...EXISTING[1], is_supplier: true, rents_to_tp: true, trades_with_tp: true }];
    const cleared = matchPartners(
      sheet(["code", "name", "rents_to_tp"], [{ code: "KH-0001", name: "CÔNG TY ABC", rents_to_tp: "" }], "NHA_CUNG_CAP"),
      supplier,
    );
    expect(cleared.rows[0].changes).toEqual([{ field: "rents_to_tp", before: true, after: false }]);
  });

  it("supplier sheet on an existing customer adds the supplier role and keeps the customer one", () => {
    const p = matchPartners(sheet(["code", "name"], [{ code: "KH-0001", name: "CÔNG TY ABC" }], "NHA_CUNG_CAP"), EXISTING);
    expect(p.rows[0].changes).toEqual([{ field: "is_supplier", before: false, after: true }]);
  });

  it("same name without tax code lists the partner; merging turns the insert into an update", () => {
    const rows = [{ code: "YEN", name: "trần thị  ngọc yến", tax_code: "", address: "" }];
    const p = matchPartners(sheet(F, rows), EXISTING);
    expect(p.rows[0].op).toBe("insert");
    expect(p.rows[0].candidates).toEqual([{ id: "yen1", code: "KH-0149", name: "Trần Thị Ngọc Yến" }]);

    const merged = matchPartners(sheet(F, rows), EXISTING, { merges: { 2: "yen1" } });
    expect(merged.rows[0]).toMatchObject({ op: "update", id: "yen1", recodeFrom: "KH-0149", merged: true });
    // A merge target that is not a candidate is ignored.
    expect(matchPartners(sheet(F, rows), EXISTING, { merges: { 2: "abc" } }).rows[0].op).toBe("insert");
  });

  it("a same-name partner with a different tax code is not a candidate", () => {
    const p = matchPartners(sheet(F, [{ code: "ABC2", name: "Công ty ABC", tax_code: "0105941371", address: "" }]), EXISTING);
    expect(p.rows[0].candidates).toEqual([]);
  });

  it("duplicate codes / tax codes in the file and two rows on one partner are errors", () => {
    const p = matchPartners(
      sheet(F, [
        { code: "A", name: "A", tax_code: "0107533804", address: "" },
        { code: "a", name: "B", tax_code: "", address: "" },
        { code: "C", name: "C", tax_code: "0107533804", address: "" },
        { code: "KH-0001", name: "CÔNG TY ABC", tax_code: "", address: "" },
        { code: "ABC-NEW", name: "CÔNG TY ABC", tax_code: "0101162254", address: "" },
      ]),
      EXISTING,
    );
    expect(p.rows.map((r) => r.op)).toEqual(["insert", "error", "error", "update", "error"]);
    expect(p.issues.filter((i) => i.level === "error").map((i) => i.row)).toEqual([3, 4, 6]);
  });

  it("missing code or name, bad yes/no are errors; bad tax code, email, MISA code are warnings", () => {
    const p = matchPartners(
      sheet(["code", "name", "tax_code", "email", "misa_code"], [
        { code: "", name: "X", tax_code: "", email: "", misa_code: "" },
        { code: "Y", name: "", tax_code: "", email: "", misa_code: "" },
        { code: "A B", name: "AB", tax_code: "", email: "", misa_code: "" },
        { code: "Z", name: "Z", tax_code: "123", email: "a@b", misa_code: "NCC0001" },
      ]),
      EXISTING,
      { misaCodes: new Set(["NCC0088"]) },
    );
    expect(p.rows.map((r) => r.op)).toEqual(["error", "error", "error", "insert"]);
    expect(p.issues.find((i) => i.row === 4)?.message).toContain("không có dấu cách");
    expect(p.issues.filter((i) => i.row === 5).map((i) => i.level)).toEqual(["warning", "warning", "warning"]);
    expect(p.warningCount).toBe(3);

    const yn = matchPartners(sheet(["code", "name", "trades_with_tp"], [{ code: "N", name: "N", trades_with_tp: "x" }], "NHA_CUNG_CAP"), EXISTING);
    expect(yn.rows[0].op).toBe("error");
  });

  it("a file-level error blocks the import", () => {
    const s = sheet(F, [{ code: "NEW", name: "NEW", tax_code: "", address: "" }]);
    s.errors.push("Thiếu cột bắt buộc");
    expect(matchPartners(s, EXISTING).canImport).toBe(false);
  });
});
