/**
 * Adds (or rebuilds) the "DCCN" sheet (Biên bản xác nhận công nợ, role
 * sheet:xncn; named like the hand-made files, not to be confused with "ĐCCN",
 * the Biên bản đối chiếu công nợ) of the standard HSTT template
 * docs/hstt/hstt-template.xlsx.
 * Layout taken from the hand-made "DCCN" sheet of HSTT T11.2026 Việt Panel;
 * data goes through {{placeholders}} and the xn:* row markers (column Z).
 *
 *   npx tsx scripts/make-hstt-xncn-sheet.mts
 *
 * Then run `npx vitest run lib/billing/hstt-` (golden tests of the template).
 */
import ExcelJS from "exceljs";
import { join } from "node:path";

const FILE = join(process.cwd(), "docs", "hstt", "hstt-template.xlsx");
const NAME = "DCCN";
/** Earlier name of the sheet (removed on rebuild). */
const OLD_NAMES = ["XNCN"];
const FONT = "Times New Roman";
const MONEY = '_(* #,##0_);_(* (#,##0);_(* "-"??_);_(@_)';

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(FILE);
for (const n of [NAME, ...OLD_NAMES]) {
  const old = wb.getWorksheet(n);
  if (old) wb.removeWorksheet(old.id);
}

const dccn = wb.worksheets.find((w) => w.getCell("Z1").value === "sheet:dccn");
if (!dccn) throw new Error("Standard template has no sheet:dccn sheet.");
// Right after ĐCCN: shift the sheets behind it (orderNo is not in exceljs' typings).
type Ordered = ExcelJS.Worksheet & { orderNo: number };
const order = (dccn as Ordered).orderNo;
for (const w of wb.worksheets as Ordered[]) if (w.orderNo > order) w.orderNo += 1;
const ws = wb.addWorksheet(NAME, {
  pageSetup: {
    paperSize: 9,
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.47, right: 0.47, top: 0.39, bottom: 0.24, header: 0.51, footer: 0.51 },
  },
  views: [{ showGridLines: false }],
});
(ws as Ordered).orderNo = order + 1;

[10, 15.125, 49.375, 23.625, 13.375].forEach((w, i) => (ws.getColumn(i + 1).width = w));
ws.getCell("Z1").value = "sheet:xncn";

type Opts = {
  bold?: boolean;
  italic?: boolean;
  size?: number;
  h?: "left" | "center" | "right";
  wrap?: boolean;
  fmt?: string;
};
function put(addr: string, value: ExcelJS.CellValue, o: Opts = {}) {
  const cell = ws.getCell(addr);
  cell.value = value;
  cell.font = { name: FONT, size: o.size ?? 13, bold: o.bold, italic: o.italic };
  cell.alignment = { vertical: "middle", horizontal: o.h, wrapText: o.wrap };
  if (o.fmt) cell.numFmt = o.fmt;
}
function line(r: number, text: string, o: Opts = {}, height = 17.25) {
  ws.mergeCells(`A${r}:E${r}`);
  put(`A${r}`, text, o);
  ws.getRow(r).height = height;
}
/** "Label: value" row of a party; value merged C:E unless `split` puts a second value in D:E. */
function party(r: number, label: string, value: string, split?: string) {
  ws.mergeCells(`A${r}:B${r}`);
  put(`A${r}`, label);
  if (split) {
    put(`C${r}`, value);
    ws.mergeCells(`D${r}:E${r}`);
    put(`D${r}`, split);
  } else {
    ws.mergeCells(`C${r}:E${r}`);
    put(`C${r}`, value, { wrap: true });
  }
  ws.getRow(r).height = 17.25;
}

line(1, "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", { bold: true, size: 12, h: "center" }, 18);
line(2, "Độc lập - Tự do - Hạnh phúc", { bold: true, size: 12, h: "center" }, 18);
line(3, "BIÊN BẢN XÁC NHẬN CÔNG NỢ", { bold: true, size: 16, h: "center" }, 30);
line(4, "{{can_cu_hd}}", { italic: true, wrap: true }, 33);
line(5, "- Căn cứ vào giá trị khối lượng công việc hoàn thành giữa 2 bên;", { italic: true });
line(6, "Hôm nay, ngày …. tháng …. năm {{nam}}, chúng tôi gồm có:");

line(7, "BÊN THUÊ (BÊN A): {{a.ten_in_hoa}}", { bold: true, wrap: true });
party(8, "Địa chỉ:", "{{a.dia_chi}}");
party(9, "Điện thoại:", "{{a.dien_thoai}}");
party(10, "Tài khoản ngân hàng số:", "{{a.so_tk}}");
party(11, "Tại ngân hàng:", "{{a.ngan_hang}}");
party(12, "Mã số thuế:", "{{a.mst}}");
party(13, "Người đại diện:", "{{a.dai_dien}}", "Chức vụ: {{a.chuc_vu}}");

line(14, "BÊN CHO THUÊ (BÊN B): {{b.ten_in_hoa}}", { bold: true, wrap: true });
party(15, "Địa chỉ:", "{{b.dia_chi}}");
party(16, "Điện thoại:", "{{b.dien_thoai}}");
party(17, "Tài khoản ngân hàng số:", "{{b.so_tk}}");
party(18, "Tại ngân hàng:", "{{b.ngan_hang}}");
party(19, "Mã số thuế:", "{{b.mst}}");
party(20, "Người đại diện:", "{{b.dai_dien}}", "Chức vụ: {{b.chuc_vu}}");

line(
  21,
  "Hai bên tiến hành đối chiếu công nợ tiền thuê thiết bị dự án {{du_an.ten}}, {{du_an.dia_chi}} tính đến hết ngày {{ky.den}}, cụ thể như sau:",
  { wrap: true },
  33,
);

// Table: header, then the xn:* rows (consecutive, cloned per ledger line).
const thin: Partial<ExcelJS.Border> = { style: "thin" };
const hair: Partial<ExcelJS.Border> = { style: "hair" };
function tableRow(r: number, values: ExcelJS.CellValue[], o: { bold?: boolean; italic?: boolean; inner?: boolean }, marker?: string) {
  const aligns: Opts["h"][] = ["center", "center", "left", "right", "center"];
  values.forEach((v, i) => {
    const addr = `${"ABCDE"[i]}${r}`;
    put(addr, v, {
      bold: o.bold,
      italic: o.italic,
      h: aligns[i],
      wrap: i === 2,
      fmt: i === 1 ? "dd/mm/yyyy" : i === 3 ? MONEY : undefined,
    });
    const side = o.inner ? hair : thin;
    ws.getCell(addr).border = { left: thin, right: thin, top: side, bottom: side };
  });
  ws.getRow(r).height = 17.25;
  if (marker) ws.getCell(`Z${r}`).value = marker;
}
tableRow(22, ["STT", "Ngày tháng", "Nội dung", "Số tiền (VNĐ)", "Ghi chú"], { bold: true });
ws.getCell("D22").alignment = { vertical: "middle", horizontal: "center" };
tableRow(23, ["1", null, "Số tiền đặt cọc", null, "(1)"], { bold: true }, "xn:dat-coc");
tableRow(24, [null, null, null, null, null], { italic: true, inner: true }, "xn:dong-dat-coc");
tableRow(25, ["2", null, "Số phát sinh tăng trong kỳ", null, "(2)"], { bold: true }, "xn:tang");
tableRow(26, [null, null, null, null, null], { italic: true, inner: true }, "xn:dong-tang");
tableRow(27, ["3", null, "Số phát sinh giảm trong kỳ", null, "(3)"], { bold: true }, "xn:giam");
tableRow(28, [null, null, null, null, null], { italic: true, inner: true }, "xn:dong-giam");
tableRow(29, ["4", null, "CÔNG NỢ CÒN LẠI", null, "(4)=(2)-(3)"], { bold: true }, "xn:con-lai");
ws.getCell("E29").font = { name: FONT, size: 11, bold: true };

line(30, "Bằng chữ: {{cn.bang_chu}}", { bold: true, italic: true, wrap: true });
line(31, "Công nợ trên chưa tính khoản đặt cọc: {{cn.tam_ung_so}} đồng.", { italic: true });
line(
  32,
  "Biên bản được lập thành 04 bản, mỗi bên giữ 02 bản, có giá trị pháp lý như nhau để làm căn cứ thanh toán.",
  { wrap: true },
  33,
);
ws.mergeCells("D33:E33");
put("D33", "{{b.noi_lap}}, ngày …... tháng …... năm {{nam}}", { italic: true, h: "center" });
ws.getRow(33).height = 17.25;
ws.mergeCells("A34:C34");
put("A34", "ĐẠI DIỆN BÊN A", { bold: true, h: "center" });
ws.mergeCells("D34:E34");
put("D34", "ĐẠI DIỆN BÊN B", { bold: true, h: "center" });
ws.getRow(34).height = 35.25;

ws.getColumn(26).hidden = true;
ws.pageSetup.printArea = "A1:E42";

await wb.xlsx.writeFile(FILE);
console.log(`Sheet ${NAME} written to ${FILE}`);
