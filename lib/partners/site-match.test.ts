import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";
import {
  buildSitePayload,
  matchSites,
  parseSheetDate,
  type ExistingSite,
  type SiteContract,
  type SiteField,
  type SiteMatchData,
  type SiteSheetData,
} from "./site-match";
import { readSiteSheet } from "./site-import";

vi.setConfig({ testTimeout: 30_000 });

const VP = { id: "p-vp", code: "KH-0159", name: "CÔNG TY VIỆT PANEL" };
const ABC = { id: "p-abc", code: "ABC", name: "CÔNG TY ABC" };

const SITE: ExistingSite = {
  id: "s-1",
  code: "VP-SENCI",
  name: "Senci Tiên Du",
  client_id: VP.id,
  address: "Tiên Du, Bắc Ninh",
  status: "active",
  created_by: "u-old",
};

const CONTRACT: SiteContract = {
  id: "c-1",
  code: "vietpanel-senci",
  misa_kho: "VIETPANEL-01",
  project_id: null,
  contract_no: "01/2026/HĐ",
  contract_start: "2026-07-26",
  period_start_day: 26,
  count_delivery_day: true,
  count_return_day: false,
  contract_date: "2026-07-20",
};

const data = (over: Partial<SiteMatchData> = {}): SiteMatchData => ({
  partners: [VP, ABC],
  sites: [SITE],
  contracts: [CONTRACT],
  ...over,
});

function sheet(fields: SiteField[], ...rows: string[][]): SiteSheetData {
  return {
    fields,
    unknownHeaders: [],
    errors: [],
    rows: rows.map((cells, i) => ({
      row: i + 2,
      values: Object.fromEntries(fields.map((f, j) => [f, cells[j] ?? ""])),
    })),
  };
}

const BASIC: SiteField[] = ["ma_kh", "ma_cong_trinh", "ten_cong_trinh", "dia_chi", "misa_kho", "trang_thai"];

describe("parseSheetDate", () => {
  it("reads d/m/yyyy and ISO, rejects impossible dates", () => {
    expect(parseSheetDate("26/07/2026")).toBe("2026-07-26");
    expect(parseSheetDate("1-2-2026")).toBe("2026-02-01");
    expect(parseSheetDate("2026-07-26")).toBe("2026-07-26");
    expect(parseSheetDate("31/02/2026")).toBeNull();
    expect(parseSheetDate("07/2026")).toBeNull();
  });
});

describe("matchSites", () => {
  it("inserts a new site, updates an existing one by code (case ignored), links the contract by warehouse", () => {
    const p = matchSites(
      sheet(
        BASIC,
        ["kh-0159", "vp-senci", "Senci Tiên Du", "Thôn Đông Phù, Tiên Du", "vietpanel-01", ""],
        ["ABC", "abc-ct1", "Nhà xưởng ABC", "", "", "Đã kết thúc"],
      ),
      data(),
    );
    expect(p.issues).toEqual([]);
    expect(p.counts).toEqual({ inserted: 1, updated: 1, unchanged: 0, errors: 0, linked: 1 });
    expect(p.canImport).toBe(true);

    const [vp, abc] = p.rows;
    expect(vp).toMatchObject({ op: "update", id: SITE.id, partner: "KH-0159 (CÔNG TY VIỆT PANEL)" });
    expect(vp.changes).toEqual([
      { field: "address", label: "Địa chỉ công trình", before: "Tiên Du, Bắc Ninh", after: "Thôn Đông Phù, Tiên Du" },
    ]);
    expect(vp.link).toEqual({ contractId: CONTRACT.id, contractCode: CONTRACT.code });
    // Existing site keeps its code and status (empty status cell).
    expect(vp.write).toEqual({
      code: "VP-SENCI",
      name: "Senci Tiên Du",
      client_id: VP.id,
      address: "Thôn Đông Phù, Tiên Du",
      status: "active",
      created_by: "u-old",
    });
    expect(abc).toMatchObject({ op: "insert", code: "ABC-CT1" });
    expect(abc.write).toEqual({ code: "ABC-CT1", name: "Nhà xưởng ABC", client_id: ABC.id, address: null, status: "archived" });

    const payload = buildSitePayload(p, "u-me", () => "new-1");
    expect(payload.projects.map((r) => [r.id, r.created_by])).toEqual([
      [SITE.id, "u-old"],
      ["new-1", "u-me"],
    ]);
    // Same keys on every row (one upsert statement).
    expect(new Set(payload.projects.map((r) => Object.keys(r).sort().join()))).toHaveLength(1);
    expect(payload.links).toEqual([{ contractId: CONTRACT.id, projectId: SITE.id }]);
  });

  it("absent columns keep the stored value; an already linked contract is unchanged", () => {
    const p = matchSites(
      sheet(["ma_kh", "ma_cong_trinh", "ten_cong_trinh", "misa_kho"], ["KH-0159", "VP-SENCI", "Senci Tiên Du", "VIETPANEL-01"]),
      data({ contracts: [{ ...CONTRACT, project_id: SITE.id }] }),
    );
    expect(p.rows[0]).toMatchObject({ op: "unchanged", linkedAlready: CONTRACT.code, link: null, write: null });
    expect(p.counts).toEqual({ inserted: 0, updated: 0, unchanged: 1, errors: 0, linked: 0 });
    expect(p.canImport).toBe(false);
  });

  it("a contract with no site is linked even when the site itself is unchanged", () => {
    const p = matchSites(
      sheet(["ma_kh", "ma_cong_trinh", "ten_cong_trinh", "misa_kho"], ["KH-0159", "VP-SENCI", "Senci Tiên Du", "VIETPANEL-01"]),
      data(),
    );
    expect(p.counts.linked).toBe(1);
    expect(p.canImport).toBe(true);
    expect(buildSitePayload(p, "u", () => "x")).toEqual({ projects: [], links: [{ contractId: "c-1", projectId: "s-1" }] });
  });

  it("errors: unknown partner, site of another partner, bad code, missing name, bad status, duplicates", () => {
    const p = matchSites(
      sheet(
        BASIC,
        ["NOPE", "CT-1", "A", "", "", ""],
        ["ABC", "VP-SENCI", "Senci", "", "", ""],
        ["ABC", "có dấu", "B", "", "", ""],
        ["ABC", "CT-2", "", "", "", ""],
        ["ABC", "CT-3", "C", "", "", "Tạm dừng"],
        ["ABC", "ct-3", "D", "", "", ""],
        ["ABC", "CT-4", "E", "", "VIETPANEL-01", ""],
        ["ABC", "CT-5", "F", "", "vietpanel-01", ""],
      ),
      data(),
    );
    const errs = p.issues.filter((i) => i.level === "error").map((i) => `${i.row}: ${i.message}`);
    expect(errs).toEqual([
      "2: Mã KH NOPE chưa có trong danh mục đối tác. Nhập sheet KHACH_HANG trước.",
      "3: Công trình VP-SENCI đang thuộc đối tác KH-0159 (CÔNG TY VIỆT PANEL). Nhập Excel không chuyển công trình sang đối tác khác.",
      expect.stringContaining('4: Mã công trình "CÓ DẤU"'),
      "5: Thiếu Tên công trình.",
      '6: Trạng thái chỉ điền "Đang thuê" hoặc "Đã kết thúc".',
      "7: Mã công trình CT-3 trùng với dòng 6.",
      "9: Mã kho MISA vietpanel-01 trùng với dòng 8.",
    ]);
    expect(p.counts.errors).toBe(7);
    expect(p.canImport).toBe(false);
  });

  it("contract columns are compared only: differences and bad values are warnings", () => {
    const fields: SiteField[] = [
      "ma_kh",
      "ma_cong_trinh",
      "ten_cong_trinh",
      "misa_kho",
      "so_hop_dong",
      "ngay_ky",
      "ngay_bat_dau",
      "ngay_dau_ky",
      "tinh_ngay_giao",
      "tinh_ngay_tra",
    ];
    const same = matchSites(
      sheet(fields, ["KH-0159", "VP-SENCI", "Senci Tiên Du", "VIETPANEL-01", "01/2026/HĐ", "20/07/2026", "26/07/2026", "26", "Có", "Không"]),
      data(),
    );
    expect(same.issues).toEqual([]);

    const diff = matchSites(
      sheet(fields, ["KH-0159", "VP-SENCI", "Senci Tiên Du", "VIETPANEL-01", "02/2026", "21/07/2026", "x", "25", "Không", "có"]),
      data(),
    );
    expect(diff.issues.map((i) => i.level)).toEqual(Array(6).fill("warning"));
    expect(diff.issues.map((i) => i.message)).toEqual([
      expect.stringContaining('Số hợp đồng trên file là "02/2026", trên web là "01/2026/HĐ"'),
      expect.stringContaining('Ngày ký hợp đồng trên file là "21/07/2026", trên web là "20/07/2026"'),
      'Ngày bắt đầu thuê "x" không phải ngày dạng ngày/tháng/năm.',
      expect.stringContaining('Ngày đầu kỳ tính tiền trên file là "25", trên web là "26"'),
      expect.stringContaining('Tính ngày giao trên file là "Không", trên web là "Có"'),
      expect.stringContaining('Tính ngày trả trên file là "Có", trên web là "Không"'),
    ]);
    // Warnings never block, and the contract still links.
    expect(diff.counts.linked).toBe(1);
    expect(diff.canImport).toBe(true);
  });

  it("warnings: unknown warehouse, contract on another site, no billing access, notes not saved", () => {
    const other: ExistingSite = { ...SITE, id: "s-2", code: "VP-OTHER", name: "Khác" };
    const p = matchSites(
      sheet(
        [...BASIC, "ghi_chu"],
        ["KH-0159", "VP-NEW", "Mới", "", "KHO-X", "", "ghi chú"],
        ["KH-0159", "VP-SENCI", "Senci Tiên Du", "Tiên Du, Bắc Ninh", "VIETPANEL-01", "", ""],
      ),
      data({ sites: [SITE, other], contracts: [{ ...CONTRACT, project_id: other.id }] }),
    );
    expect(p.issues.map((i) => [i.row, i.level])).toEqual([
      [null, "warning"],
      [2, "warning"],
      [3, "warning"],
    ]);
    expect(p.issues[0].message).toContain("Ghi chú");
    expect(p.issues[1].message).toContain("KHO-X");
    expect(p.issues[2].message).toContain("VP-OTHER");
    expect(p.counts.linked).toBe(0);

    const noAccess = matchSites(sheet(BASIC, ["KH-0159", "VP-NEW", "Mới", "", "VIETPANEL-01", ""]), data({ contracts: null }));
    expect(noAccess.issues).toEqual([expect.objectContaining({ row: null, level: "warning", message: expect.stringContaining("không xem được hợp đồng") })]);
    expect(noAccess.counts).toMatchObject({ inserted: 1, linked: 0 });
  });
});

describe("readSiteSheet", () => {
  it("reads the CONG_TRINH sheet with template headers and Excel dates", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("CONG_TRINH");
    ws.addRow(["Mã KH", "Mã công trình", "Tên công trình", "Ngày ký hợp đồng", "Lạ"]);
    ws.addRow(["KH-0159", "VP-SENCI", "Senci", new Date(Date.UTC(2026, 6, 20)), "x"]);
    const s = await readSiteSheet(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(s.errors).toEqual([]);
    expect(s.unknownHeaders).toEqual(["Lạ"]);
    expect(s.fields).toEqual(["ma_kh", "ma_cong_trinh", "ten_cong_trinh", "ngay_ky"]);
    expect(s.rows).toEqual([{ row: 2, values: { ma_kh: "KH-0159", ma_cong_trinh: "VP-SENCI", ten_cong_trinh: "Senci", ngay_ky: "20/07/2026" } }]);
  });

  it("missing required columns are file errors", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("CONG_TRINH").addRow(["Mã KH", "Tên công trình"]);
    const s = await readSiteSheet(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(s.errors).toContain('Thiếu cột bắt buộc "Mã công trình".');
  });
});
