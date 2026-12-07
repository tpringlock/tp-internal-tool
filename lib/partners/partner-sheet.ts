/**
 * Layout of the partner catalogue Excel file (docs/mau-danh-muc-doi-tac.xlsx):
 * customers, their construction sites, and suppliers. Shared by the template
 * builder and, from B2/B3, the import parser, so the two can never drift
 * apart. Client-safe.
 */

export const GUIDE_SHEET = "HUONG_DAN";
export const CUSTOMER_SHEET = "KHACH_HANG";
export const SITE_SHEET = "CONG_TRINH";
export const SUPPLIER_SHEET = "NHA_CUNG_CAP";

/** Data rows covered by the validation rules (dropdowns, unique codes, dates). */
export const VALIDATION_ROWS = 1000;

export const YES = "Có";
export const NO = "Không";
export const SITE_STATUSES = ["Đang thuê", "Đã kết thúc"] as const;

export type PartnerColumnKind =
  /** Free text, stored as text so Excel keeps leading zeros (tax codes, phones, bank accounts). */
  | "text"
  /** Code: text, must be unique within its sheet. */
  | "code"
  /** Code that must already exist in the customer sheet. */
  | "customer-ref"
  | "date"
  /** First day of the billing period: whole number 2..28 (26 = period 26 -> 25). */
  | "period-day"
  | "yes-no"
  | "site-status";

export interface PartnerColumn {
  key: string;
  header: string;
  required: boolean;
  kind: PartnerColumnKind;
  width: number;
  /** Value suggested in the guide when the cell is left empty. */
  defaultValue?: string;
}

export interface PartnerSheet {
  name: string;
  columns: readonly PartnerColumn[];
}

/** Company identity columns, shared by customers and suppliers (fields of billing_customers / clients). */
const COMPANY_COLUMNS: readonly PartnerColumn[] = [
  { key: "ten_in_hoa", header: "Tên công ty (in hoa)", required: true, kind: "text", width: 42 },
  { key: "ten_thuong", header: "Tên công ty (chữ thường)", required: false, kind: "text", width: 36 },
  { key: "ten_rut_gon", header: "Tên rút gọn", required: false, kind: "text", width: 16 },
  { key: "mst", header: "Mã số thuế", required: false, kind: "text", width: 14 },
  { key: "dia_chi", header: "Địa chỉ", required: false, kind: "text", width: 46 },
  { key: "dien_thoai", header: "Điện thoại", required: false, kind: "text", width: 14 },
  { key: "email", header: "Email", required: false, kind: "text", width: 24 },
  { key: "so_tk", header: "Số tài khoản", required: false, kind: "text", width: 18 },
  { key: "ngan_hang", header: "Ngân hàng (chi nhánh)", required: false, kind: "text", width: 30 },
  { key: "dai_dien", header: "Người đại diện", required: false, kind: "text", width: 22 },
  { key: "chuc_vu", header: "Chức vụ", required: false, kind: "text", width: 16 },
  { key: "lien_he", header: "Người liên hệ", required: false, kind: "text", width: 22 },
  { key: "lien_he_sdt", header: "SĐT người liên hệ", required: false, kind: "text", width: 16 },
  { key: "ma_misa", header: "Mã trên MISA", required: false, kind: "text", width: 16 },
];

const NOTE: PartnerColumn = { key: "ghi_chu", header: "Ghi chú", required: false, kind: "text", width: 28 };

export const CUSTOMER_COLUMNS: readonly PartnerColumn[] = [
  { key: "ma", header: "Mã KH", required: true, kind: "code", width: 14 },
  ...COMPANY_COLUMNS,
  NOTE,
];

export const SITE_COLUMNS: readonly PartnerColumn[] = [
  { key: "ma_kh", header: "Mã KH", required: true, kind: "customer-ref", width: 14 },
  { key: "ma_cong_trinh", header: "Mã công trình", required: true, kind: "code", width: 16 },
  { key: "ten_cong_trinh", header: "Tên công trình", required: true, kind: "text", width: 30 },
  { key: "dia_chi", header: "Địa chỉ công trình", required: false, kind: "text", width: 40 },
  { key: "misa_kho", header: "Mã kho MISA (kho cho thuê)", required: false, kind: "text", width: 20 },
  { key: "so_hop_dong", header: "Số hợp đồng", required: false, kind: "text", width: 26 },
  { key: "ngay_ky", header: "Ngày ký hợp đồng", required: false, kind: "date", width: 14 },
  { key: "ngay_bat_dau", header: "Ngày bắt đầu thuê", required: false, kind: "date", width: 14 },
  { key: "ngay_dau_ky", header: "Ngày đầu kỳ tính tiền", required: false, kind: "period-day", width: 14, defaultValue: "26" },
  { key: "tinh_ngay_giao", header: "Tính ngày giao", required: false, kind: "yes-no", width: 12, defaultValue: YES },
  { key: "tinh_ngay_tra", header: "Tính ngày trả", required: false, kind: "yes-no", width: 12, defaultValue: NO },
  { key: "trang_thai", header: "Trạng thái", required: false, kind: "site-status", width: 14, defaultValue: SITE_STATUSES[0] },
  NOTE,
];

export const SUPPLIER_COLUMNS: readonly PartnerColumn[] = [
  { key: "ma", header: "Mã NCC", required: true, kind: "code", width: 14 },
  ...COMPANY_COLUMNS,
  { key: "cho_tp_thue", header: "Cho TP thuê", required: false, kind: "yes-no", width: 12 },
  { key: "thue_cua_tp", header: "Thuê của TP", required: false, kind: "yes-no", width: 12 },
  { key: "mua_ban", header: "Mua bán", required: false, kind: "yes-no", width: 12 },
  NOTE,
];

/** Data sheets in file order (the guide sheet comes first). */
export const PARTNER_SHEETS: readonly PartnerSheet[] = [
  { name: CUSTOMER_SHEET, columns: CUSTOMER_COLUMNS },
  { name: SITE_SHEET, columns: SITE_COLUMNS },
  { name: SUPPLIER_SHEET, columns: SUPPLIER_COLUMNS },
];

/** Instructions sheet (HUONG_DAN), row by row; "" = empty row. */
export const GUIDE_TITLE = "HƯỚNG DẪN ĐIỀN FILE DANH MỤC ĐỐI TÁC";
export const GUIDE_LINES: readonly string[] = [
  "File gồm 3 sheet: KHACH_HANG (khách hàng), CONG_TRINH (công trình của từng khách hàng), NHA_CUNG_CAP (nhà cung cấp).",
  "",
  "QUY TẮC CHUNG",
  "• Mỗi dòng là 1 đơn vị (hoặc 1 công trình). Không gộp ô, không để dòng trống ở giữa.",
  "• Cột tiêu đề màu xanh đậm là BẮT BUỘC. Cột màu nhạt hơn thì có thông tin nào điền thông tin đó.",
  "• Mã KH / Mã NCC: dùng mã theo quy chuẩn của công ty, mỗi mã chỉ xuất hiện 1 lần trong sheet. Excel sẽ báo lỗi nếu gõ trùng.",
  "• Đơn vị vừa là khách hàng vừa là nhà cung cấp: điền ở CẢ HAI sheet và dùng CÙNG MỘT MÃ, hệ thống sẽ hiểu là một đơn vị.",
  "• Mã số thuế, điện thoại, số tài khoản: các cột này để dạng chữ nên số 0 ở đầu được giữ nguyên, cứ gõ bình thường.",
  "",
  "SHEET KHACH_HANG",
  "• Tên công ty (in hoa): đúng như in trên hồ sơ thanh toán, ví dụ CÔNG TY CỔ PHẦN ABC.",
  "• Tên công ty (chữ thường): dùng trong câu \"Căn cứ hợp đồng…\" của hồ sơ thanh toán, ví dụ Công ty Cổ phần ABC.",
  "• Tên rút gọn: dùng trong tên file tải về, ví dụ ABC.",
  "• Ngân hàng (chi nhánh): ghi như in trên hồ sơ, ví dụ Ngân hàng TMCP Ngoại thương Việt Nam - CN Hà Nội.",
  "• Mã trên MISA: mã khách hàng trên MISA AMIS (nếu có), để đối chiếu.",
  "",
  "SHEET CONG_TRINH",
  "• Mã KH: chọn từ danh sách, phải là mã đã có ở sheet KHACH_HANG.",
  "• Mã kho MISA: mã kho CHO THUÊ của công trình trên MISA, chép đúng như trên Sổ chi tiết vật tư hàng hóa.",
  "• Ngày ký, Ngày bắt đầu thuê: gõ theo dạng ngày/tháng/năm, ví dụ 26/07/2026.",
  "• Ngày đầu kỳ tính tiền: số từ 2 đến 28. Ví dụ 26 nghĩa là kỳ tính từ ngày 26 tháng trước đến ngày 25 tháng này. Để trống = 26.",
  "• Tính ngày giao / Tính ngày trả: cách đếm số ngày thuê. Để trống = tính ngày giao, không tính ngày trả (cách đang dùng).",
  "• Trạng thái: Đang thuê hoặc Đã kết thúc. Để trống = Đang thuê.",
  "",
  "SHEET NHA_CUNG_CAP",
  "• Cho TP thuê / Thuê của TP / Mua bán: chọn Có cho từng quan hệ với TP. Một nhà cung cấp có thể có nhiều quan hệ cùng lúc.",
  "",
  "Gửi lại file đã điền cho người phụ trách hệ thống. Lần nhập đầu tiên sẽ được kiểm tra và xem trước từng dòng trước khi lưu.",
];
