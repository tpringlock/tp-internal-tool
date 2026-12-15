import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildContractWorkbook } from "./contract-export";
import {
  planFingerprint,
  readContractBook,
  validateContractImport,
  type ContractImportContext,
  type ExistingContract,
} from "./contract-import";
import { parseCell } from "./contract-sheet";

const T0 = "2026-10-06T03:17:42.425681+00:00";

/** thacons-01 as it is on production before the change (TEST values). */
const thaconsTest: ExistingContract = {
  id: "93001a49-af05-4bad-a210-8293d2be052d",
  code: "thacons-01",
  misa_kho: "THACONS-01",
  misa_kho_name: "THACONS- Dự án Xây dựng nhà ở",
  contract_no: "TEST-HD-1",
  customer_name: "TEST KH",
  project_name: "THACONS- Dự án Xây dựng nhà ở",
  period_start_day: 26,
  contract_start: null,
  count_delivery_day: true,
  count_return_day: false,
  active: false,
  updated_at: T0,
  hasConfirmed: false,
  hstt: {
    client_id: null,
    contract_type: "Hợp đồng kinh tế",
    contract_date: "2025-07-01",
    du_an_ten: "Nice",
    du_an_dia_chi: "",
    can_cu_override: null,
    vat_percent: 8,
    opening_debt: 100_000_000,
    opening_debt_month: "2026-08",
    advances_note: "",
    updated_at: T0,
  },
  transport: [],
  advances: [],
  debt: [],
};

const ctx = (over: Partial<ContractImportContext> = {}): ContractImportContext => ({
  existing: [thaconsTest],
  clients: [
    { id: "c-thacons", code: "THACONS", name: "CÔNG TY CỔ PHẦN XÂY DỰNG TỔNG THẦU THACONS", tax_code: "0111302045", is_customer: true },
    { id: "c-ncc", code: "NCC-A", name: "NCC A", tax_code: null, is_customer: false },
  ],
  takenCodes: ["thacons-01", "vietpanel-senci"],
  ...over,
});

type Rows = (string | number | null)[][];
async function book(sheets: Record<string, Rows>) {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = wb.addWorksheet(name);
    rows.forEach((r) => ws.addRow(r));
  }
  return readContractBook(Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer));
}

const HOP_DONG_HEADER = [
  "Mã kho",
  "Số hợp đồng",
  "Khách hàng",
  "Tính ngày giao",
  "Đang dùng",
  "Bên A (mã hoặc MST đối tác)",
  "Ngày ký",
  "Dự án (in trên HSTT)",
  "Địa chỉ dự án",
  "VAT (%)",
  "Tháng làm tay cuối",
  "Nợ đầu kỳ",
];
const thaconsRow = [
  "THACONS-01",
  "2708/2026/HĐKT/TP-THACONS",
  "CÔNG TY CỔ PHẦN XÂY DỰNG TỔNG THẦU THACONS",
  "Không",
  "Có",
  "0111302045",
  "27/08/2026",
  "Xây dựng nhà ở cho lực lượng vũ trang Công An Nhân Dân tại ô đất F3",
  "Ô đất F3, phường Thanh Liệt, thành phố Hà Nội",
  8,
  "11/2026",
  "102.933.850",
];
const DEBT = [
  ["Mã kho", "Loại", "Ngày", "Số hóa đơn / chứng từ", "Số tiền"],
  ["THACONS-01", "Hóa đơn", "30/09/2026", "303", 16_351_870],
  ["THACONS-01", "Hóa đơn", "30/10/2026", "329", 24_174_979],
  ["THACONS-01", "Hóa đơn", "30/11/2026", "385", 102_933_850],
  ["THACONS-01", "Thanh toán", null, null, 16_351_870],
  ["THACONS-01", "Thanh toán", null, null, 24_174_979],
];

describe("parseCell", () => {
  it("reads Vietnamese dates, months, yes/no, money and VAT", () => {
    expect(parseCell("date", "27/08/2026")).toBe("2026-08-27");
    expect(parseCell("date", new Date(Date.UTC(2026, 7, 27)))).toBe("2026-08-27");
    expect(parseCell("date", 46261)).toBe("2026-08-27");
    expect(parseCell("date", "31/02/2026")).toEqual({ error: expect.stringContaining("không có thật") });
    expect(parseCell("month", "11/2026")).toBe("2026-11");
    expect(parseCell("month", "2026-11")).toBe("2026-11");
    expect(parseCell("bool", "Không")).toBe(false);
    expect(parseCell("bool", "x")).toBe(true);
    expect(parseCell("bool", "có lẽ")).toEqual({ error: expect.any(String) });
    expect(parseCell("money", "102.933.850")).toBe(102_933_850);
    expect(parseCell("money", "102,933,850đ")).toBe(102_933_850);
    expect(parseCell("money", 1.5)).toEqual({ error: expect.stringContaining("phần lẻ") });
    expect(parseCell("percent", 0.08)).toBe(8);
    expect(parseCell("percent", "8%")).toBe(8);
    expect(parseCell("debtKind", "Thanh toán")).toBe("payment");
    expect(parseCell("text", "  ")).toBeNull();
  });
});

describe("validateContractImport", () => {
  it("turns thacons-01 into the real Thacons contract: only the changed fields are written", async () => {
    const b = await book({
      HOP_DONG: [HOP_DONG_HEADER, thaconsRow],
      VAN_CHUYEN: [
        ["Mã kho", "Loại xe", "ĐVT", "Đơn giá"],
        ["THACONS-01", "Xe sơ mi 30 tấn", "Chuyến", 7_500_000],
        ["THACONS-01", "Xe cẩu 15 tấn", null, "6.000.000"],
      ],
      TAM_UNG: [
        ["Mã kho", "Ngày", "Số tiền"],
        ["THACONS-01", "28/08/2026", 40_000_000],
        ["THACONS-01", "08/10/2026", 76_000_000],
      ],
      LICH_SU_CONG_NO: DEBT,
    });
    const p = validateContractImport(b, ctx());
    expect(p.issues).toEqual([]);
    expect(p.canImport).toBe(true);
    expect(p.counts).toEqual({ contracts_created: 0, contracts_updated: 1, transport_lists: 1, advance_lists: 1, debt_lists: 1 });
    const plan = p.plans[0];
    expect(plan.payload.create).toBe(false);
    expect(plan.payload.contract).toEqual({
      contract_no: "2708/2026/HĐKT/TP-THACONS",
      customer_name: "CÔNG TY CỔ PHẦN XÂY DỰNG TỔNG THẦU THACONS",
      count_delivery_day: false,
      active: true,
    });
    // VAT unchanged (8): not sent.
    expect(plan.payload.hstt).toEqual({
      client_id: "c-thacons",
      contract_date: "2026-08-27",
      du_an_ten: "Xây dựng nhà ở cho lực lượng vũ trang Công An Nhân Dân tại ô đất F3",
      du_an_dia_chi: "Ô đất F3, phường Thanh Liệt, thành phố Hà Nội",
      opening_debt_month: "2026-11",
      opening_debt: 102_933_850,
    });
    expect(plan.payload.transport).toEqual([
      { name: "Xe sơ mi 30 tấn", unit: "Chuyến", unit_price: 7_500_000, active: true },
      { name: "Xe cẩu 15 tấn", unit: "Chuyến", unit_price: 6_000_000, active: true },
    ]);
    expect(plan.payload.advances).toEqual([
      { paid_on: "2026-08-28", amount: 40_000_000 },
      { paid_on: "2026-10-08", amount: 76_000_000 },
    ]);
    expect(plan.payload.debt).toHaveLength(5);
    expect(plan.payload.base).toEqual({
      contract_at: T0,
      hstt_at: T0,
      transport: { n: 0, at: null },
      advances: { n: 0, at: null },
      debt: { n: 0, at: null },
    });
    expect(plan.fieldChanges.find((f) => f.field === "client_id")).toMatchObject({ old: "", new: "CÔNG TY CỔ PHẦN XÂY DỰNG TỔNG THẦU THACONS" });
  });

  it("refuses debt history that does not add up to the opening debt, and half an opening pair", async () => {
    const short = DEBT.slice(0, -1);
    const p = validateContractImport(await book({ HOP_DONG: [HOP_DONG_HEADER, thaconsRow], LICH_SU_CONG_NO: short }), ctx());
    expect(p.canImport).toBe(false);
    expect(p.issues.map((i) => i.message)).toEqual([
      "Kho THACONS-01: tổng hóa đơn − tổng thanh toán = 127.108.829, nhưng Nợ đầu kỳ = 102.933.850.",
    ]);

    const half = validateContractImport(
      await book({ HOP_DONG: [["Mã kho", "Nợ đầu kỳ"], ["THACONS-01", null]] }),
      ctx(),
    );
    expect(half.issues.map((i) => i.message)).toEqual([
      "Kho THACONS-01: Tháng làm tay cuối và Nợ đầu kỳ phải có cả hai hoặc trống cả hai.",
    ]);
  });

  it("an empty cell clears optional fields but keeps the ones that cannot be empty", async () => {
    const p = validateContractImport(
      await book({ HOP_DONG: [["Mã kho", "Số hợp đồng", "Khách hàng", "Đang dùng", "VAT (%)"], ["THACONS-01", null, null, null, null]] }),
      ctx(),
    );
    expect(p.plans[0].payload.contract).toEqual({ contract_no: "" });
    expect(p.plans[0].payload.hstt).toEqual({});
    expect(p.plans[0].fieldChanges).toEqual([{ field: "contract_no", label: "Số hợp đồng", old: "TEST-HD-1", new: "", cleared: true }]);
  });

  it("creates a contract for an unknown warehouse; lists need a HOP_DONG row", async () => {
    const p = validateContractImport(
      await book({
        HOP_DONG: [
          ["Mã kho", "Khách hàng", "Công trình"],
          ["HA MINH  chothue", "Hà Minh", "Nhà xưởng"],
          ["KHO-2", "Thiếu công trình", null],
        ],
        TAM_UNG: [["Mã kho", "Số tiền"], ["KHO-LA", 5]],
      }),
      ctx(),
    );
    expect(p.issues.map((i) => i.message)).toEqual([
      "Hợp đồng mới (kho KHO-2) phải có Công trình.",
      "Kho KHO-LA chưa có hợp đồng: thêm một dòng cho kho này ở sheet HOP_DONG.",
    ]);
    const created = p.plans.find((x) => x.misaKho === "HA MINH chothue")!;
    expect(created.isNew).toBe(true);
    expect(created.code).toBe("ha-minh-chothue");
    expect(created.payload.contract).toEqual({ customer_name: "Hà Minh", project_name: "Nhà xưởng", code: "ha-minh-chothue" });
    expect(p.newContracts.map((n) => n.misa_kho)).toEqual(["HA MINH chothue", "KHO-2"]);
  });

  it("checks Bên A, duplicate warehouses and duplicate vehicles", async () => {
    const p = validateContractImport(
      await book({
        HOP_DONG: [
          ["Mã kho", "Bên A (mã hoặc MST đối tác)"],
          ["THACONS-01", "ncc-a"],
          ["THACONS-01", "0000"],
        ],
        VAN_CHUYEN: [
          ["Mã kho", "Loại xe", "Đơn giá"],
          ["THACONS-01", "Xe cẩu", 1],
          ["THACONS-01", "xe cẩu", 2],
        ],
      }),
      ctx(),
    );
    expect(p.issues.map((i) => `${i.level}: ${i.message}`)).toEqual([
      "warning: NCC A chưa được đánh dấu là khách hàng trong danh mục đối tác.",
      "error: Mã kho THACONS-01 có 2 dòng (dòng 2 và dòng 3).",
      'error: Kho THACONS-01: loại xe "xe cẩu" có 2 dòng (dòng 2).',
    ]);
  });

  it("a row with only Mã kho empties a list; warns when a confirmed contract changes its period rules", async () => {
    const existing = {
      ...thaconsTest,
      hasConfirmed: true,
      advances: [{ paid_on: "2026-08-28", amount: 40_000_000, updated_at: "2026-12-01T00:00:00+00:00" }],
    };
    const p = validateContractImport(
      await book({ HOP_DONG: [["Mã kho", "Tính ngày giao"], ["THACONS-01", "Không"]], TAM_UNG: [["Mã kho", "Số tiền"], ["THACONS-01", null]] }),
      ctx({ existing: [existing] }),
    );
    expect(p.plans[0].payload.advances).toEqual([]);
    expect(p.plans[0].payload.base.advances).toEqual({ n: 1, at: "2026-12-01T00:00:00+00:00" });
    expect(p.issues).toEqual([
      expect.objectContaining({ level: "warning", message: expect.stringContaining("đã có bản tính xác nhận. Đổi Tính ngày giao") }),
    ]);
  });
});

describe("export → import round trip", () => {
  it("an exported contract imported again changes nothing", async () => {
    const full: ExistingContract = {
      ...thaconsTest,
      hstt: { ...thaconsTest.hstt!, client_id: "c-thacons", can_cu_override: "- Căn cứ hợp đồng số 1", advances_note: "Tạm ứng đợt 1+2" },
      contract_start: "2026-08-29",
      transport: [
        { name: "Xe sơ mi 30 tấn", unit: "Chuyến", unit_price: 7_500_000, active: true, updated_at: T0 },
        { name: "Xe thùng 15 tấn", unit: "Chuyến", unit_price: 5_500_000, active: false, updated_at: T0 },
      ],
      advances: [{ paid_on: null, amount: 40_000_000, updated_at: T0 }],
      debt: [
        { kind: "invoice", happened_on: "2026-07-30", doc_no: "1", description: "", amount: 120_000_000, updated_at: T0 },
        { kind: "payment", happened_on: null, doc_no: "", description: "CK", amount: 20_000_000, updated_at: T0 },
      ],
    };
    const c = ctx({ existing: [full] });
    const wb = buildContractWorkbook({ contracts: [full], clients: c.clients, prices: [] });
    const b = await readContractBook(Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer));
    expect(b.hasPriceSheet).toBe(true);
    const p = validateContractImport(b, c);
    expect(p.issues).toEqual([]);
    expect(p.plans).toEqual([]);
    expect(p.unchanged).toBe(1);
    expect(planFingerprint(p.plans)).toBe("[]");
  });

  it("the empty template reads with no error and nothing to do", async () => {
    const wb = buildContractWorkbook({ contracts: [], clients: [] });
    const b = await readContractBook(Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer));
    expect(b.errors).toEqual([]);
    expect(Object.keys(b.sheets).sort()).toEqual(["HOP_DONG", "LICH_SU_CONG_NO", "TAM_UNG", "VAN_CHUYEN"]);
    const p = validateContractImport(b, ctx());
    expect(p.issues).toEqual([]);
    expect(p.plans).toEqual([]);
  });
});
