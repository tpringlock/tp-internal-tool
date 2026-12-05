import ExcelJS from "exceljs";
import type { IsoDate } from "./types";

/**
 * Made-up MISA "Sổ chi tiết vật tư hàng hóa" month files, in the exact layout
 * misa-parser.ts reads (13 or 16 columns), for the dev database seed and for
 * tests. Never built from real data: warehouses, codes, names and quantities
 * all come from the spec. Server side (exceljs).
 */

export interface FakeMovement {
  /** Ngày hạch toán. */
  date: IsoDate;
  /** Ngày chứng từ; defaults to the posting date (as in every real file so far). */
  docDate?: IsoDate;
  soCt: string;
  dienGiai?: string;
  /** Delivered to the site (into the project warehouse). */
  nhap?: number;
  /** Returned from the site (out of the project warehouse). */
  xuat?: number;
}

export interface FakeItem {
  maHang: string;
  tenHang: string;
  dvt: string;
  /** Stock before the first month of the series. */
  opening: number;
  /** Movements of the whole series, any order; each lands in the file of its posting month. */
  movements: FakeMovement[];
}

export interface FakeWarehouse {
  kho: string;
  name: string;
  items: FakeItem[];
}

export type FakeLayout = "13-cot" | "16-cot";

export interface FakeMonthFile {
  month: string; // "2026-11"
  from: IsoDate;
  to: IsoDate;
  fileName: string;
  workbook: ExcelJS.Workbook;
}

const SHEET_NAME = "SỔ CHI TIẾT VẬT TƯ HÀNG HÓA";
/** Cost price written in the "Đơn giá" / "Giá trị" columns; the parser ignores it. */
const UNIT_COST = 10_000;

export function monthRange(month: string): { from: IsoDate; to: IsoDate } {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) throw new Error(`Tháng không hợp lệ: ${month}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${m[1]}-${m[2]}-01`, to: `${m[1]}-${m[2]}-${String(last).padStart(2, "0")}` };
}

function utcDate(iso: IsoDate): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function headerRows(layout: FakeLayout): [string[], string[]] {
  const fixed = ["Tên kho", "Tên hàng", "Ngày hạch toán", "Ngày chứng từ", "Số chứng từ", "Diễn giải", "ĐVT", "Đơn giá"];
  const tail = ["TK Kho", "TK đối ứng"];
  if (layout === "13-cot") {
    return [
      [...fixed, "Nhập", "Xuất", "Tồn", ...tail],
      [...fixed, "Số lượng", "Số lượng", "Số lượng", ...tail],
    ];
  }
  return [
    [...fixed, "Nhập", "Nhập", "Xuất", "Xuất", "Tồn", "Tồn", ...tail],
    [...fixed, "Số lượng", "Giá trị", "Số lượng", "Giá trị", "Số lượng", "Giá trị", ...tail],
  ];
}

/** Quantity columns of a data row: [nhập, xuất, tồn] with values in the 16-column layout. */
function qtyCells(layout: FakeLayout, nhap: number, xuat: number, ton: number): number[] {
  if (layout === "13-cot") return [nhap, xuat, ton];
  return [nhap, nhap * UNIT_COST, xuat, xuat * UNIT_COST, ton, ton * UNIT_COST];
}

/** One month file of the series: the items' stock at the month start, then the month's movements. */
export function buildFakeMisaMonth(month: string, warehouses: readonly FakeWarehouse[], layout: FakeLayout = "13-cot"): FakeMonthFile {
  const { from, to } = monthRange(month);
  const [, mo] = month.split("-").map(Number);
  const year = month.slice(0, 4);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(SHEET_NAME);
  const [h1, h2] = headerRows(layout);
  const cols = h1.length;

  ws.getCell(1, 1).value = "SỔ CHI TIẾT VẬT TƯ HÀNG HÓA";
  ws.getCell(1, 1).font = { bold: true, size: 16, name: "Arial" };
  ws.getCell(2, 1).value = `Kho: <<Tất cả>>, Tháng ${mo} năm ${year}`;
  ws.getCell(2, 1).font = { bold: true, italic: true, size: 11, name: "Arial" };
  ws.mergeCells(1, 1, 1, cols);
  ws.mergeCells(2, 1, 2, cols);
  [h1, h2].forEach((values, i) => {
    const row = ws.getRow(4 + i);
    values.forEach((v, c) => {
      const cell = row.getCell(c + 1);
      cell.value = v;
      cell.font = { bold: true, size: 10, name: "Arial" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD8D8D8" } };
    });
  });

  let r = 6;
  const put = (values: unknown[]) => {
    const row = ws.getRow(r++);
    values.forEach((v, c) => {
      if (v === undefined) return;
      const cell = row.getCell(c + 1);
      cell.value = v as ExcelJS.CellValue;
      if (v instanceof Date) cell.numFmt = "dd/MM/yyyy";
    });
  };

  let totalIn = 0;
  let totalOut = 0;
  for (const w of warehouses) {
    put([`Mã kho: ${w.kho}`]);
    const khoLabel = `${w.kho} / ${w.name}`;
    for (const it of w.items) {
      const before = it.movements.filter((m) => m.date < from).reduce((s, m) => s + (m.nhap ?? 0) - (m.xuat ?? 0), 0);
      const inMonth = it.movements
        .filter((m) => m.date >= from && m.date <= to)
        .sort((a, b) => (a.date === b.date ? a.soCt.localeCompare(b.soCt) : a.date < b.date ? -1 : 1));
      put([`Mã hàng: ${it.maHang}`]);
      let ton = it.opening + before;
      put([khoLabel, it.tenHang, "", "", "", "Số dư đầu kỳ", it.dvt, UNIT_COST, ...qtyCells(layout, 0, 0, ton), "", ""]);
      for (const m of inMonth) {
        const nhap = m.nhap ?? 0;
        const xuat = m.xuat ?? 0;
        ton += nhap - xuat;
        totalIn += nhap;
        totalOut += xuat;
        put([
          khoLabel,
          it.tenHang,
          utcDate(m.date),
          utcDate(m.docDate ?? m.date),
          m.soCt,
          m.dienGiai ?? (nhap ? `Xuất giao công trình ${w.name}` : `Nhập trả từ công trình ${w.name}`),
          it.dvt,
          UNIT_COST,
          ...qtyCells(layout, nhap, xuat, ton),
          "1533",
          "1533",
        ]);
      }
    }
  }
  put(["Tổng cộng", undefined, undefined, undefined, undefined, undefined, undefined, undefined, ...qtyCells(layout, totalIn, totalOut, 0)]);

  ws.columns.forEach((c, i) => {
    c.width = i < 2 ? 32 : i === 5 ? 36 : 14;
  });
  return { month, from, to, fileName: `So chi tiet vat tu hang hoa T${String(mo).padStart(2, "0")}.${year} (GIA LAP).xlsx`, workbook: wb };
}

export async function fakeMisaBuffer(file: FakeMonthFile): Promise<Buffer> {
  return Buffer.from(await file.workbook.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------
// Ready-made series for the dev database: two TEST warehouses over two
// months, with deliveries, partial returns and a non-billed code (pallet).
// ---------------------------------------------------------------------------

export const DEV_WAREHOUSES = { alpha: "TEST-KHO-01", beta: "TEST-KHO-02" } as const;

/** Rental price per item code, used by the dev seed for the TEST contracts (đ/ngày). */
export const DEV_PRICES: Record<string, number> = {
  "TVT-001": 150,
  "TVT-002": 120,
  "TVT-003": 90,
  "TVT-004": 200,
  "TVT-PALLET": 0,
};

/** Movements of the dev series, for the two months ending in `month` (e.g. "2026-11" -> Oct + Nov). */
export function devMisaSeries(month: string): { months: string[]; warehouses: FakeWarehouse[] } {
  const [y, m] = month.split("-").map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const d = (mon: string, day: number): IsoDate => `${mon}-${String(day).padStart(2, "0")}`;
  const items = (prefix: string, scale: number): FakeItem[] => [
    {
      maHang: "TVT-001",
      tenHang: "Giáo ringlock 2.5m (TEST)",
      dvt: "cây",
      opening: 400 * scale,
      movements: [
        { date: d(prev, 5), soCt: `${prefix}-G01`, nhap: 200 * scale },
        { date: d(prev, 28), soCt: `${prefix}-G02`, nhap: 100 * scale },
        { date: d(month, 10), soCt: `${prefix}-T01`, xuat: 150 * scale },
        { date: d(month, 25), soCt: `${prefix}-T02`, xuat: 50 * scale },
      ],
    },
    {
      maHang: "TVT-002",
      tenHang: "Giáo ringlock 2.0m (TEST)",
      dvt: "cây",
      opening: 300 * scale,
      movements: [
        { date: d(prev, 28), soCt: `${prefix}-G02`, nhap: 80 * scale },
        { date: d(month, 3), soCt: `${prefix}-G03`, nhap: 60 * scale },
        { date: d(month, 18), soCt: `${prefix}-T03`, xuat: 40 * scale },
      ],
    },
    {
      maHang: "TVT-003",
      tenHang: "Giằng ngang 1.5m (TEST)",
      dvt: "cây",
      opening: 500 * scale,
      movements: [{ date: d(month, 12), soCt: `${prefix}-G04`, nhap: 120 * scale }],
    },
    {
      maHang: "TVT-004",
      tenHang: "Kích chân U (TEST)",
      dvt: "cái",
      opening: 100 * scale,
      movements: [{ date: d(month, 20), soCt: `${prefix}-T04`, xuat: 30 * scale }],
    },
    {
      maHang: "TVT-PALLET",
      tenHang: "Pallet sắt (TEST)",
      dvt: "cái",
      opening: 10,
      movements: [{ date: d(month, 3), soCt: `${prefix}-G03`, nhap: 2 }],
    },
  ];
  return {
    months: [prev, month],
    warehouses: [
      { kho: DEV_WAREHOUSES.alpha, name: "TEST Công trình Alpha", items: items("ALP", 1) },
      { kho: DEV_WAREHOUSES.beta, name: "TEST Công trình Beta", items: items("BET", 2) },
    ],
  };
}
