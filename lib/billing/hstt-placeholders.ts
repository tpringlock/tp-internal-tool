/**
 * HSTT template convention (client-safe, no exceljs): sheet roles, row
 * markers and placeholders. Plan: docs/hstt/hstt-export-plan.md sections 3–4;
 * guide for accountants: docs/hstt/cach-tu-lam-mau.md.
 *
 * - Cell Z1 of a sheet declares its role ("sheet:gia-tri"). Sheets without a
 *   role are copied untouched; "sheet:huong-dan" sheets are dropped from the
 *   generated file; "sheet:chung" sheets (any number: cover, list, letter…)
 *   only get their placeholders filled (A6).
 * - Column Z (rows 2+) marks the template rows of the equipment / transport
 *   tables and the totals.
 * - {{key}} marks where the data goes. On the marked table rows, column
 *   placeholders ({{tb.don_gia}}, {{vc.chuyen}}…) say which column holds
 *   which data, for customer templates laid out differently from TP's (A6);
 *   a sheet without them keeps the fixed columns A–K.
 */

export const MARKER_COLUMN = 26; // Z
export const ROLE_PREFIX = "sheet:";

export const SHEET_ROLES = ["dntt", "dccn", "xncn", "gia-tri", "khoi-luong", "theo-lo"] as const;
export type SheetRole = (typeof SHEET_ROLES)[number];
/** Roles a template may use on several sheets (Thacons: a value and a quantity table by lot). */
export const MULTI_SHEET_ROLES: ReadonlySet<SheetRole> = new Set(["theo-lo"]);
/** Z1 value of a guide sheet (removed from the generated file). */
export const GUIDE_ROLE = "huong-dan";
/** Z1 value of a sheet that only gets its placeholders filled (no table); several allowed. */
export const COMMON_ROLE = "chung";

/**
 * The two debt statements: a template may hold both, the HSTT keeps the one
 * chosen at download time (default: xncn) and drops the other.
 */
export const DEBT_FORMS = ["xncn", "dccn"] as const;
export type DebtForm = (typeof DEBT_FORMS)[number];
export const DEFAULT_DEBT_FORM: DebtForm = "xncn";
export function parseDebtForm(value: unknown): DebtForm | null {
  return (DEBT_FORMS as readonly unknown[]).includes(value) ? (value as DebtForm) : null;
}

export const ROLE_LABELS: Record<SheetRole, string> = {
  dntt: "Giấy đề nghị thanh toán (ĐNTT)",
  dccn: "Biên bản đối chiếu công nợ (ĐCCN)",
  xncn: "Biên bản xác nhận công nợ (sheet DCCN)",
  "gia-tri": "Biên bản đối chiếu giá trị thuê thiết bị",
  "khoi-luong": "Biên bản đối chiếu khối lượng thuê thiết bị",
  "theo-lo": "Bảng theo lô giao: lũy kế kỳ trước, kỳ này, lũy kế (mẫu khách, nhiều sheet được)",
};

export const MARKERS = {
  "section:thiet-bi": "Dòng tiêu đề mục I (Thiết bị vật tư); ở biểu Giá trị ô J là tổng mục I",
  "row:dong-dau": "Dòng đầu của mỗi mặt hàng (tồn đầu kỳ, có STT)",
  "row:dong-tiep": "Các dòng phát sinh tiếp theo của mặt hàng",
  "row:cong": "Dòng Cộng của mỗi mặt hàng",
  "section:van-chuyen": "Dòng tiêu đề mục II (Vận chuyển)",
  "row:van-chuyen": "Mỗi loại xe vận chuyển một dòng",
  "total:truoc-thue": "Dòng tổng tiền thuê trước thuế",
  "total:vat": "Dòng tiền thuế GTGT (dòng giảm trừ, nếu có, chèn ngay dưới và dùng định dạng của dòng này)",
  "total:sau-thue": "Dòng tổng tiền sau thuế",
  "bang-chu": "Dòng số tiền bằng chữ (chỉ để dễ nhìn, không bắt buộc)",
  "xn:dat-coc": "Dòng mục 1 Số tiền đặt cọc (ô D = tổng các lần đặt cọc)",
  "xn:dong-dat-coc": "Mỗi lần đặt cọc một dòng (B ngày, C nội dung, D số tiền)",
  "xn:tang": "Dòng mục 2 Số phát sinh tăng trong kỳ (ô D = tổng)",
  "xn:dong-tang": "Mỗi khoản phát sinh tăng một dòng (B ngày, C nội dung, D số tiền)",
  "xn:giam": "Dòng mục 3 Số phát sinh giảm trong kỳ (ô D = tổng)",
  "xn:dong-giam": "Mỗi khoản phát sinh giảm (thanh toán) một dòng (B ngày, C nội dung, D số tiền)",
  "xn:con-lai": "Dòng mục 4 Công nợ còn lại (ô D = mục 2 - mục 3)",
  "lo:mat-hang": "Bảng theo lô: dòng của mỗi mặt hàng (tổng các lô của nó)",
  "lo:dong": "Bảng theo lô: mỗi lô giao một dòng (hàng trả: một dòng dưới lô bị trừ)",
  "lo:van-chuyen": "Bảng theo lô: mỗi loại xe một dòng",
} as const;
export type MarkerKey = keyof typeof MARKERS;

const TABLE_MARKERS = [
  "section:thiet-bi",
  "row:dong-dau",
  "row:dong-tiep",
  "row:cong",
  "section:van-chuyen",
  "row:van-chuyen",
] as const satisfies readonly MarkerKey[];

/**
 * Row markers each role needs, in order, on CONSECUTIVE rows: the generator
 * rebuilds the rows from the first to the last marker, so any other row in
 * between would be lost.
 */
export const ROLE_MARKERS: Record<SheetRole, readonly MarkerKey[]> = {
  dntt: [],
  dccn: [],
  xncn: ["xn:dat-coc", "xn:dong-dat-coc", "xn:tang", "xn:dong-tang", "xn:giam", "xn:dong-giam", "xn:con-lai"],
  "gia-tri": [...TABLE_MARKERS, "total:truoc-thue", "total:vat", "total:sau-thue"],
  "khoi-luong": TABLE_MARKERS,
  "theo-lo": ["section:thiet-bi", "lo:mat-hang", "lo:dong", "section:van-chuyen", "lo:van-chuyen"],
};
/** Markers allowed on a role sheet besides the required ones. */
export const ROLE_OPTIONAL_MARKERS: Record<SheetRole, readonly MarkerKey[]> = {
  dntt: [],
  dccn: [],
  xncn: [],
  "gia-tri": ["bang-chu"],
  "khoi-luong": [],
  // Totals: all three or none, right after lo:van-chuyen (a quantity table has none).
  "theo-lo": ["total:truoc-thue", "total:vat", "total:sau-thue"],
};

export type PlaceholderKind = "text" | "number";
export interface PlaceholderSpec {
  key: string;
  /** "number" placeholders must be alone in their cell (written as a number or formula). */
  kind: PlaceholderKind;
  group: string;
  label: string;
  example: string;
}

const p = (key: string, group: string, label: string, example: string, kind: PlaceholderKind = "text"): PlaceholderSpec => ({
  key,
  kind,
  group,
  label,
  example,
});

const KY = "Kỳ và hợp đồng";
const A = "Bên A (khách hàng)";
const B = "Bên B (TP)";
const CN = "Đối chiếu công nợ";
const DN = "Đề nghị thanh toán";
/** Group of the placeholders added for customer templates (A6); the standard template uses none of them. */
export const CUSTOMER_GROUP = "Kỳ thanh toán và lũy kế";
const LK = CUSTOMER_GROUP;

export const PLACEHOLDERS: readonly PlaceholderSpec[] = [
  p("thang", KY, "Tháng của kỳ", "09/2026"),
  p("nam", KY, "Năm của kỳ", "2026"),
  p("ky.tu", KY, "Ngày đầu kỳ", "26/08/2026"),
  p("ky.den", KY, "Ngày cuối kỳ", "25/09/2026"),
  p("can_cu_hd", KY, "Câu “Căn cứ hợp đồng…”", "- Căn cứ Hợp đồng kinh tế số 0412/HĐKT2025/TP-VIETPANEL ký ngày 04/12/2025 giữa …"),
  p("du_an.ten", KY, "Tên dự án", "Senci"),
  p("du_an.dia_chi", KY, "Địa chỉ dự án", "KCN Phúc Điền, Hải Dương"),
  p("vat_phan_tram", KY, "Thuế suất GTGT (không có dấu %)", "8"),
  p("bang_chu", KY, "Tổng tiền sau thuế bằng chữ", "Tám trăm triệu, bảy trăm chín mươi sáu nghìn, chín trăm đồng./."),
  p("a.ten_in_hoa", A, "Tên in hoa", "CÔNG TY TNHH XÂY DỰNG VIỆT PANEL"),
  p("a.dia_chi", A, "Địa chỉ", "Thôn Đông Phù, Xã Tiên Du, Tỉnh Bắc Ninh, Việt Nam"),
  p("a.dien_thoai", A, "Điện thoại", "0222 6535 699"),
  p("a.so_tk", A, "Số tài khoản", "616139999"),
  p("a.ngan_hang", A, "Ngân hàng", "MB Ngân hàng quân đội"),
  p("a.mst", A, "Mã số thuế", "2300856941"),
  p("a.dai_dien", A, "Người đại diện", "Ông Lưu Đình Cải"),
  p("a.chuc_vu", A, "Chức vụ người đại diện", "Giám đốc"),
  p("b.ten_in_hoa", B, "Tên in hoa", "CÔNG TY CỔ PHẦN TẬP ĐOÀN THIẾT BỊ XÂY DỰNG TP"),
  p("b.ten_2_dong", B, "Tên in hoa, ngắt 2 dòng (tiêu đề ĐNTT, chỗ ký)", "CÔNG TY CỔ PHẦN TẬP ĐOÀN / THIẾT BỊ XÂY DỰNG TP"),
  p("b.ten_thuong", B, "Tên viết thường (trong câu)", "Công ty Cổ phần Tập đoàn Thiết bị xây dựng TP"),
  p("b.ten_thu_huong", B, "Tên đơn vị thụ hưởng", "Công ty Cổ phần Tập đoàn Thiết bị Xây dựng TP"),
  p("b.dia_chi", B, "Địa chỉ đầy đủ", "Thôn Trung, xã Ô Diên, Thành phố Hà Nội, Việt Nam"),
  p("b.dia_chi_ngan", B, "Địa chỉ ngắn", "Thôn Trung, Xã Ô Diên, Thành phố Hà Nội"),
  p("b.dien_thoai", B, "Điện thoại", "02433250143"),
  p("b.so_tk", B, "Số tài khoản", "8331100096008"),
  p("b.ngan_hang", B, "Ngân hàng", "Ngân hàng Thương mại cổ phần Quân đội - Chi nhánh Hoàng Quốc Việt"),
  p("b.mst", B, "Mã số thuế", "0105204346"),
  p("b.dai_dien", B, "Người đại diện", "Ông Hữu Minh Tiến"),
  p("b.chuc_vu", B, "Chức vụ người đại diện", "Phó Tổng giám đốc"),
  p("b.noi_lap", B, "Nơi lập biên bản", "Hà Nội"),
  p("cn.tam_ung", CN, "Bên A đã tạm ứng (số)", "1.679.373.734", "number"),
  p("cn.no_dau_ky", CN, "Nợ đầu kỳ (số)", "2.906.447.532", "number"),
  p("cn.phat_sinh", CN, "Phát sinh trong kỳ = tổng sau thuế (số)", "800.796.900", "number"),
  p("cn.thanh_toan", CN, "Bên A đã thanh toán trong kỳ (số)", "1.550.000.000", "number"),
  p("cn.no_cuoi_ky", CN, "Nợ cuối kỳ (số)", "2.157.244.432", "number"),
  p("cn.tam_ung_so", CN, "Bên A đã tạm ứng / đặt cọc, viết trong câu", "1.679.373.734"),
  p("cn.bang_chu", CN, "Nợ cuối kỳ bằng chữ", "Hai tỷ, một trăm năm mươi bảy triệu, …"),
  p("dntt.so_tien", DN, "Số tiền đề nghị = tổng sau thuế (số)", "800.796.900", "number"),
  p("dntt.bang_chu", DN, "Số tiền đề nghị bằng chữ", "Tám trăm triệu, bảy trăm chín mươi sáu nghìn, chín trăm đồng./."),
  p("ky.so", LK, "Số kỳ thanh toán, 2 chữ số (kỳ làm tay trước khi dùng web + kỳ đã xác nhận)", "02"),
  p("ky.tu_truoc", LK, "Ngày cuối kỳ trước (ghi “từ ngày 25/09” thay vì 26/09); kỳ 01: ngày giao đầu tiên", "25/09/2026"),
  p("ky_nay.truoc_thue", LK, "Giá trị kỳ này trước thuế (số)", "22.741.300", "number"),
  p("ky_nay.vat", LK, "Thuế GTGT kỳ này (số)", "1.819.304", "number"),
  p("ky_nay.sau_thue", LK, "Giá trị kỳ này sau thuế (số)", "24.560.604", "number"),
  p("lk.truoc.truoc_thue", LK, "Lũy kế đến hết kỳ trước, trước thuế (số)", "15.140.620", "number"),
  p("lk.truoc.sau_thue", LK, "Lũy kế đến hết kỳ trước, sau thuế (số)", "16.351.870", "number"),
  p("lk.ky_nay.truoc_thue", LK, "Lũy kế đến hết kỳ này, trước thuế (số)", "37.881.920", "number"),
  p("lk.ky_nay.sau_thue", LK, "Lũy kế đến hết kỳ này, sau thuế (số)", "40.912.474", "number"),
  p("dat_coc.tong", LK, "Tổng tiền đặt cọc / tạm ứng (số)", "116.000.000", "number"),
  p("khau_tru.tong", LK, "Tổng giảm trừ kỳ này (số)", "0", "number"),
];

/** Placeholders that need the cumulative figures (unknown when a month before is not confirmed). */
export const CUMULATIVE_PLACEHOLDERS: ReadonlySet<string> = new Set([
  "ky.so",
  "lk.truoc.truoc_thue",
  "lk.truoc.sau_thue",
  "lk.ky_nay.truoc_thue",
  "lk.ky_nay.sau_thue",
]);

// ───────────── Column placeholders (A6) ─────────────

/** Table rows a column placeholder may sit on ("lot-item" / "lot": sheet:theo-lo). */
export type ColumnRow = "section" | "line" | "cong" | "transport" | "lot-item" | "lot";

export interface ColumnSpec {
  key: string;
  label: string;
  /** Rows it is filled on (elsewhere on the table it is left blank). */
  filled: readonly ColumnRow[];
}

const c = (key: string, label: string, filled: readonly ColumnRow[]): ColumnSpec => ({ key, label, filled });
const LINE: readonly ColumnRow[] = ["line"];
const LINE_CONG: readonly ColumnRow[] = ["line", "cong"];

/** Equipment columns ({{tb.*}}): rows section:thiet-bi, row:dong-dau, row:dong-tiep, row:cong. */
export const EQUIPMENT_COLUMNS: readonly ColumnSpec[] = [
  c("tb.stt", "STT của mặt hàng (chỉ dòng đầu)", ["line", "lot-item"]),
  c("tb.ten", "Tên thiết bị (in)", ["line", "cong", "lot-item"]),
  c("tb.dvt", "Đơn vị tính", ["line", "cong", "lot-item", "lot"]),
  c("tb.loai", "Tồn đầu kỳ / Phát sinh tăng / Phát sinh giảm", LINE),
  c("tb.ngay_phieu", "Ngày nhận/trả trên phiếu", LINE),
  c("tb.ngay_cuoi", "Ngày tính thời gian (cuối kỳ)", LINE),
  c("tb.ngay_chung_tu", "Ngày ghi trên phiếu (ngày chứng từ, cả khi hợp đồng không tính ngày giao)", LINE),
  c("tb.so_phieu", "Số phiếu MISA", LINE),
  c("tb.sl_dau_ky", "Số lượng tồn đầu kỳ (dòng tồn đầu kỳ)", LINE_CONG),
  c("tb.sl", "Số lượng phát sinh nhận (+) trả (−); dòng tồn đầu kỳ = tồn đầu kỳ", LINE_CONG),
  c("tb.sl_tang", "Số lượng nhận trong kỳ", LINE_CONG),
  c("tb.sl_giam", "Số lượng trả trong kỳ (số dương)", LINE_CONG),
  c("tb.sl_cong_don", "Số lượng cộng dồn sau dòng", LINE_CONG),
  c("tb.so_ngay", "Thời gian thuê (ngày); dòng Cộng = số ngày của kỳ", LINE_CONG),
  c("tb.don_gia", "Đơn giá thuê / ngày", ["line", "lot-item", "lot"]),
  c("tb.thanh_tien", "Thành tiền (dòng mục I = tổng mục I)", ["section", "line", "cong"]),
  c("tb.ghi_chu", "Ghi chú (ngày nghỉ, ngày phiếu…)", LINE),
];

/** Transport columns ({{vc.*}}): row row:van-chuyen. */
export const TRANSPORT_COLUMNS: readonly ColumnSpec[] = [
  c("vc.stt", "STT", ["transport"]),
  c("vc.ten", "Loại xe", ["transport"]),
  c("vc.dvt", "Đơn vị tính", ["transport"]),
  c("vc.chuyen", "Số chuyến kỳ này", ["transport"]),
  c("vc.chuyen_luy_ke", "Số chuyến lũy kế", ["transport"]),
  c("vc.don_gia", "Đơn giá / chuyến", ["transport"]),
  c("vc.thanh_tien", "Thành tiền", ["transport"]),
  c("vc.ghi_chu", "Ghi chú", ["transport"]),
  c("vc.chuyen_truoc", "Số chuyến lũy kế đến hết kỳ trước (= lũy kế − kỳ này)", ["transport"]),
  c("vc.tien_truoc", "Thành tiền lũy kế đến hết kỳ trước", ["transport"]),
  c("vc.tien_luy_ke", "Thành tiền lũy kế đến hết kỳ này", ["transport"]),
];

const LOT_ITEM: readonly ColumnRow[] = ["lot-item"];
const LOT: readonly ColumnRow[] = ["lot"];

/**
 * sheet:theo-lo (A6 P3). Item row: {{hd.*}} (contract quantities, 0057) and
 * {{mh.*}} (sum of its lots). Lot row: {{lo.*}}, "truoc" = up to the end of
 * the previous period, "ky_nay" = this period, "luy_ke" = up to the end of it.
 */
export const LOT_COLUMNS: readonly ColumnSpec[] = [
  c("hd.so_luong", "Số lượng theo hợp đồng + phụ lục", LOT_ITEM),
  c("hd.so_ngay", "Số ngày tính giá trị hợp đồng", LOT_ITEM),
  c("hd.gia_tri", "Giá trị theo hợp đồng = số lượng × số ngày × đơn giá", LOT_ITEM),
  c("mh.sl_truoc", "Mặt hàng: số lượng còn thuê hết kỳ trước", LOT_ITEM),
  c("mh.sl_ky_nay", "Mặt hàng: số lượng thuê kỳ này", LOT_ITEM),
  c("mh.sl_luy_ke", "Mặt hàng: số lượng còn thuê hết kỳ này", LOT_ITEM),
  c("mh.tien_truoc", "Mặt hàng: thành tiền lũy kế đến hết kỳ trước", LOT_ITEM),
  c("mh.tien_ky_nay", "Mặt hàng: thành tiền kỳ này", LOT_ITEM),
  c("mh.tien_luy_ke", "Mặt hàng: thành tiền lũy kế đến hết kỳ này", LOT_ITEM),
  c("lo.ten", "Tên lô (“- Lô giao 29/08 (TC-TL-01)”, “- Trả 16/11 (TL-03)”)", LOT),
  c("lo.sl_truoc", "Lô: số lượng còn thuê hết kỳ trước", LOT),
  c("lo.ngay_truoc", "Lô: số ngày thuê lũy kế đến hết kỳ trước", LOT),
  c("lo.sl_ky_nay", "Lô: số lượng kỳ này (dòng trả: số âm)", LOT),
  c("lo.ngay_ky_nay", "Lô: số ngày thuê kỳ này", LOT),
  c("lo.sl_luy_ke", "Lô: số lượng còn thuê hết kỳ này", LOT),
  c("lo.ngay_luy_ke", "Lô: số ngày thuê lũy kế đến hết kỳ này", LOT),
  c("lo.tien_truoc", "Lô: thành tiền lũy kế đến hết kỳ trước", LOT),
  c("lo.tien_ky_nay", "Lô: thành tiền kỳ này", LOT),
  c("lo.tien_luy_ke", "Lô: thành tiền lũy kế đến hết kỳ này", LOT),
  c("lo.ghi_chu", "Lô: ghi chú (tháng bắt đầu tính, số phiếu trả)", LOT),
];

export const COLUMN_KEYS: ReadonlySet<string> = new Set(
  [...EQUIPMENT_COLUMNS, ...TRANSPORT_COLUMNS, ...LOT_COLUMNS].map((x) => x.key),
);

/** The table row a marker stands for, if column placeholders may sit on it. */
export function columnRowOf(marker: string | undefined): ColumnRow | null {
  switch (marker) {
    case "section:thiet-bi":
      return "section";
    case "row:dong-dau":
    case "row:dong-tiep":
      return "line";
    case "row:cong":
      return "cong";
    case "row:van-chuyen":
    case "lo:van-chuyen":
      return "transport";
    case "lo:mat-hang":
      return "lot-item";
    case "lo:dong":
      return "lot";
    default:
      return null;
  }
}

/** Whether a column placeholder may sit on a table row: its family and the rows it is filled on. */
export function columnAllowed(row: ColumnRow, key: string): boolean {
  const spec = [...EQUIPMENT_COLUMNS, ...TRANSPORT_COLUMNS, ...LOT_COLUMNS].find((x) => x.key === key);
  if (!spec) return false;
  if (row === "lot-item" || row === "lot") return spec.filled.includes(row);
  // Giá trị / Khối lượng rows: tb on the equipment rows, vc on the transport row.
  const family = key.split(".")[0];
  return row === "transport" ? family === "vc" : family === "tb";
}

export const PLACEHOLDER_KEYS: ReadonlySet<string> = new Set(PLACEHOLDERS.map((x) => x.key));
export const NUMBER_PLACEHOLDERS: ReadonlySet<string> = new Set(
  PLACEHOLDERS.filter((x) => x.kind === "number").map((x) => x.key),
);

/** Placeholders a role sheet normally has; missing ones are a warning only. */
export const ROLE_EXPECTED_PLACEHOLDERS: Record<SheetRole, readonly string[]> = {
  dntt: ["dntt.so_tien"],
  dccn: ["cn.no_dau_ky", "cn.phat_sinh", "cn.thanh_toan", "cn.no_cuoi_ky"],
  xncn: [],
  "gia-tri": [],
  "khoi-luong": [],
  "theo-lo": [],
};

export const PLACEHOLDER_RE = /\{\{([^{}]*)\}\}/g;

/** Keys of the {{placeholders}} of a text, in order. */
export function placeholderKeys(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER_RE)].map((m) => m[1]);
}

export function parseRole(value: unknown): SheetRole | typeof GUIDE_ROLE | typeof COMMON_ROLE | "unknown" | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  if (!v.startsWith(ROLE_PREFIX)) return "unknown";
  const role = v.slice(ROLE_PREFIX.length);
  if (role === GUIDE_ROLE) return GUIDE_ROLE;
  if (role === COMMON_ROLE) return COMMON_ROLE;
  return (SHEET_ROLES as readonly string[]).includes(role) ? (role as SheetRole) : "unknown";
}
