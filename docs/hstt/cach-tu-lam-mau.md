# Cách tự làm mẫu HSTT cho một khách hàng

Tài liệu cho kế toán. Mẫu HSTT là một file Excel (.xlsx) có sẵn khung các biểu: Đề nghị thanh toán (ĐNTT), Đối chiếu công nợ (ĐCCN), Xác nhận công nợ (sheet DCCN), Đối chiếu giá trị, Đối chiếu khối lượng. Khi bấm **Tải HSTT**, hệ thống lấy mẫu của hợp đồng, điền số liệu của kỳ và trả về file hoàn chỉnh. Hợp đồng chưa gán mẫu riêng thì dùng **Mẫu chuẩn TP**.

Khách muốn khác mẫu chuẩn (đổi câu chữ, font, thêm logo, bỏ bớt biểu…) thì làm mẫu riêng theo các bước dưới đây.

## 1. Bắt đầu từ mẫu chuẩn

Tải **"Mẫu chuẩn để chỉnh"** (trang Mẫu HSTT). File này giống mẫu chuẩn, chỉ khác 2 điểm:

- **Cột Z hiện ra.** Cột này chứa các "dấu" để hệ thống biết sheet nào là biểu nào, dòng nào là dòng mẫu của bảng. Khi xuất HSTT, cột Z luôn được ẩn và xóa sạch.
- **Có thêm sheet `HUONG_DAN`** liệt kê mọi ô dữ liệu `{{…}}` và các dấu. Sheet này tự bị bỏ khi xuất, không cần xóa.

## 2. Được sửa gì

| Muốn | Làm thế nào |
|---|---|
| Đổi câu chữ cố định | Sửa thẳng trong ô. Ví dụ "GIẤY ĐỀ NGHỊ THANH TOÁN" → "GIẤY ĐỀ NGHỊ THANH TOÁN TIỀN THUÊ". |
| Đổi font, cỡ chữ, màu, đậm/nghiêng, viền, nền | Định dạng như Excel bình thường. Dòng mẫu của bảng định dạng thế nào thì mọi dòng sinh ra giống thế. |
| Tô đậm một phần chữ trong ô | Được. Ví dụ "Kính gửi: **{{a.ten_in_hoa}}**". Chỉ cần định dạng **cả cụm** `{{a.ten_in_hoa}}` giống nhau (không tô đậm nửa cụm). |
| Thêm logo, con dấu, chữ ký scan | Chèn ảnh (Insert → Pictures) **đặt lên vùng ô** của trang tính. Ảnh nằm dưới bảng tự dịch xuống theo số dòng. |
| Đổi độ rộng cột, chiều cao dòng, căn lề, khổ giấy, lề in | Được. |
| Ẩn một cột không muốn in (ví dụ cột Ghi chú) | Ẩn cột (Hide). Không xóa cột. |
| Bỏ hẳn một biểu (ví dụ khách không cần Đối chiếu khối lượng) | Xóa sheet đó. Mẫu chỉ cần còn ít nhất 1 biểu. |
| Đổi tên sheet | Được. Hệ thống nhận biểu theo ô Z1, không theo tên. |
| Đổi vị trí các ô số ở ĐCCN, ĐNTT | Được. Ví dụ đưa cột "Giá trị (vnđ)" của ĐCCN sang trái: công thức nợ cuối kỳ tự theo vị trí mới. |
| Thêm sheet riêng (ghi chú, phụ lục) | Được. Sheet không có dấu ở Z1 được giữ nguyên, không điền gì vào. |

### Lưu ý khi đổi font

Mẫu chuẩn được căn theo font **Times New Roman**. Các font khác như Arial, Calibri… **rộng hơn**, nên cùng một dòng chữ sẽ chiếm nhiều chỗ hơn. Nhãn dài có thể **tràn sang ô bên cạnh** và dính vào dữ liệu. Ví dụ ở biểu ĐCCN: nhãn "Tài khoản ngân hàng số:" (cột A–B) dính liền vào số tài khoản ở cột C.

Cách xử lý (chọn một hoặc kết hợp):

- **Nới độ rộng cột** chứa nhãn (kéo mép cột A/B rộng ra), hoặc
- **Giảm cỡ chữ** của nhãn (ví dụ 13 → 12).

Sau đó **luôn dùng bước "Tải file thử"** (mục 6) và xem bản in (Ctrl+P) từng sheet trước khi lưu mẫu. Hệ thống kiểm tra được chữ, dấu và ô dữ liệu, nhưng **không phát hiện được chữ bị tràn hay bị che**: chỉ nhìn bản in mới thấy.

## 3. Không được làm (hệ thống sẽ báo lỗi, không cho lưu)

- **Đặt logo/con dấu vào ô trên trang tính, không đặt trong Header/Footer; không dùng biểu đồ, hình vẽ** (shape, text box, WordArt). Những thứ này bị mất khi sinh file nên hệ thống chặn ngay từ đầu.
- File có macro (.xlsm), file Excel cũ (.xls), file lớn hơn 2MB.
- Công thức lấy số từ file Excel khác.
- Gõ sai tên ô dữ liệu, ví dụ `{{a.ten}}` hay `{{ thang }}` (có dấu cách). Danh sách đúng ở sheet `HUONG_DAN` và ở mục 5.
- Viết ô số (`{{cn.no_dau_ky}}`, `{{dntt.so_tien}}`…) chung với chữ. Ô số phải **đứng một mình** trong ô, vì hệ thống ghi vào đó con số (hoặc công thức) để Excel còn cộng trừ được. Ví dụ sai: `Số tiền: {{dntt.so_tien}} đồng`. Đúng: ô E14 chỉ có `{{dntt.so_tien}}`, chữ "Số tiền:" để ô bên cạnh.
- Xóa, sửa hoặc xáo trộn các dấu ở cột Z của bảng (mục 4).

## 4. Hai giới hạn cần biết

**a) Mặc định, cột dữ liệu của bảng thiết bị là cố định.** Nếu bảng không có ô cột tự chọn (mục 5, "Cột tự chọn"), hệ thống ghi số liệu vào đúng các cột sau:

| Cột | Biểu Giá trị | Biểu Khối lượng |
|---|---|---|
| A | STT | STT |
| B | Tên thiết bị / loại xe | Tên thiết bị / loại xe |
| C | Đơn vị tính | Đơn vị tính |
| D | Từ ngày | Từ ngày |
| E | Đến ngày | Đến ngày |
| F | Số lượng tồn đầu kỳ / lũy kế chuyến | Số lượng tồn đầu kỳ / lũy kế chuyến |
| G | Số lượng | Số lượng |
| H | Số ngày thuê | Số ngày thuê |
| I | Đơn giá | Ghi chú |
| J | Thành tiền | – |
| K | Ghi chú | – |

Được đổi **chữ tiêu đề** của các cột (ví dụ "SL" thay "Số lượng"), độ rộng, font, hoặc **ẩn** cột. Phần đầu biểu (thông tin các bên, câu căn cứ) và phần chữ ký thì sắp xếp tự do.

Khi khách bắt dùng mẫu xếp cột khác (thêm cột "Loại phát sinh", bỏ cột tồn đầu kỳ, tiền ở cột I…), dùng **cột tự chọn** (mục 5): đặt ô `{{tb.…}}` vào đúng cột mình muốn.

**b) Mục II "Vận chuyển" là bắt buộc** ở biểu Giá trị và Khối lượng. Kỳ không có chuyến nào thì mục II chỉ còn dòng tiêu đề, không thể bỏ hẳn mục này.

## 5. Các dấu và ô dữ liệu

### Ô Z1 của mỗi sheet: sheet này là biểu nào

| Ô Z1 | Biểu |
|---|---|
| `sheet:dntt` | Giấy đề nghị thanh toán |
| `sheet:dccn` | Biên bản đối chiếu công nợ |
| `sheet:xncn` | Biên bản xác nhận công nợ |
| `sheet:gia-tri` | Biên bản đối chiếu giá trị thuê thiết bị |
| `sheet:khoi-luong` | Biên bản đối chiếu khối lượng thuê thiết bị |
| `sheet:chung` | Sheet chỉ điền ô `{{…}}`, không có bảng: bìa hồ sơ, danh mục hồ sơ, công văn, bảng tổng hợp giá trị, biên bản nghiệm thu… |
| `sheet:huong-dan` | Sheet hướng dẫn (bị bỏ khi xuất) |
| (để trống) | Sheet giữ nguyên, không điền |

Mỗi biểu chỉ được có 1 sheet, riêng `sheet:chung` có bao nhiêu sheet cũng được.

**Đối chiếu hay xác nhận công nợ:** mẫu có thể có cả `sheet:dccn` và `sheet:xncn`. Lúc bấm **Tải HSTT**, người tải chọn 1 trong 2 biên bản (mặc định: xác nhận công nợ), biên bản còn lại bị bỏ khỏi file. Mẫu chỉ có 1 trong 2 thì trang chỉ cho tải biên bản đó. Đừng để sheet khác tham chiếu công thức tới 2 sheet này, vì sheet không được chọn sẽ bị xóa.

### Cột Z của biểu Giá trị và Khối lượng: dòng mẫu của bảng

Các dấu phải nằm trên **các dòng liền nhau, đúng thứ tự**. Không chèn dòng trống hay dòng khác vào giữa, vì hệ thống dựng lại toàn bộ vùng này từ dòng mẫu.

| Dấu | Dòng | Giá trị | Khối lượng |
|---|---|---|---|
| `section:thiet-bi` | Tiêu đề "I. Thiết bị vật tư" (ở Giá trị, ô J là tổng mục I) | ✔ | ✔ |
| `row:dong-dau` | Dòng đầu của mỗi mặt hàng (tồn đầu kỳ, có STT) | ✔ | ✔ |
| `row:dong-tiep` | Các dòng phát sinh tiếp theo | ✔ | ✔ |
| `row:cong` | Dòng "Cộng" của mặt hàng | ✔ | ✔ |
| `section:van-chuyen` | Tiêu đề "II. Vận chuyển" | ✔ | ✔ |
| `row:van-chuyen` | Mỗi loại xe một dòng | ✔ | ✔ |
| `total:truoc-thue` | Tổng tiền thuê trước thuế | ✔ | |
| `total:vat` | Tiền thuế GTGT (dòng giảm trừ chèn ngay dưới, cùng định dạng) | ✔ | |
| `total:sau-thue` | Tổng tiền sau thuế | ✔ | |
| `bang-chu` | Dòng bằng chữ (không bắt buộc) | tùy | |

### Cột Z của biểu Xác nhận công nợ: các dòng của bảng công nợ

7 dấu, cũng phải **liền nhau, đúng thứ tự**. Cột dữ liệu cố định: **B** ngày, **C** nội dung, **D** số tiền (các cột khác, ví dụ STT ở A, "(1)" ở E, giữ như mẫu). Hệ thống tự điền tổng mỗi mục ở ô D.

| Dấu | Dòng |
|---|---|
| `xn:dat-coc` | Mục 1 "Số tiền đặt cọc" (D = tổng) |
| `xn:dong-dat-coc` | Mỗi lần đặt cọc / tạm ứng một dòng (ngày, "Đặt cọc lần N", số tiền) |
| `xn:tang` | Mục 2 "Số phát sinh tăng" (D = tổng) |
| `xn:dong-tang` | Mỗi khoản tăng một dòng: nợ chuyển sang (đến hết tháng làm tay, hoặc nợ đầu kỳ ghi đè) và tiền thuê sau thuế từng kỳ đã xác nhận, kỳ đang tải ở cuối (công thức trỏ sang biểu Giá trị) |
| `xn:giam` | Mục 3 "Số phát sinh giảm" (D = tổng) |
| `xn:dong-giam` | Mỗi kỳ có thanh toán một dòng ("Thanh toán tiền thuê kỳ tháng …") |
| `xn:con-lai` | Mục 4 "Công nợ còn lại" (D = mục 2 − mục 3, luôn bằng nợ cuối kỳ của biên bản đối chiếu) |

Số/ngày hóa đơn và từng lần thanh toán lấy từ khối **Dữ liệu kỳ** (luồng Xác nhận công nợ). Kỳ chưa nhập hóa đơn in "Giá trị cho thuê tháng MM/YYYY", ngày để trống; kỳ cũ chỉ có 1 số "đã thanh toán" in 1 dòng, ngày để trống.

### Ô dữ liệu `{{…}}`

Gõ đúng chữ thường, không dấu cách. Danh sách đầy đủ kèm ví dụ ở sheet `HUONG_DAN`.

- **Kỳ, hợp đồng:** `{{thang}}` (09/2026), `{{nam}}`, `{{ky.tu}}`, `{{ky.den}}`, `{{can_cu_hd}}` (câu "Căn cứ hợp đồng…"), `{{du_an.ten}}`, `{{du_an.dia_chi}}`, `{{vat_phan_tram}}` (8), `{{bang_chu}}` (tổng sau thuế bằng chữ).
- **Bên A (khách):** `{{a.ten_in_hoa}}`, `{{a.dia_chi}}`, `{{a.dien_thoai}}`, `{{a.so_tk}}`, `{{a.ngan_hang}}`, `{{a.mst}}`, `{{a.dai_dien}}`, `{{a.chuc_vu}}`.
- **Bên B (TP):** `{{b.ten_in_hoa}}`, `{{b.ten_2_dong}}`, `{{b.ten_thuong}}`, `{{b.ten_thu_huong}}`, `{{b.dia_chi}}`, `{{b.dia_chi_ngan}}`, `{{b.dien_thoai}}`, `{{b.so_tk}}`, `{{b.ngan_hang}}`, `{{b.mst}}`, `{{b.dai_dien}}`, `{{b.chuc_vu}}`, `{{b.noi_lap}}`.
- **Công nợ (ô số, đứng một mình):** `{{cn.tam_ung}}`, `{{cn.no_dau_ky}}`, `{{cn.phat_sinh}}`, `{{cn.thanh_toan}}`, `{{cn.no_cuoi_ky}}`; bằng chữ: `{{cn.bang_chu}}`; tổng tạm ứng viết trong câu: `{{cn.tam_ung_so}}` (1.679.373.734).
- **Đề nghị thanh toán:** `{{dntt.so_tien}}` (ô số), `{{dntt.bang_chu}}`.

- **Kỳ thanh toán và lũy kế** (cho mẫu của khách như Thacons; ô số đứng một mình):
  - `{{ky.so}}` số kỳ thanh toán, 2 chữ số ("02"): số hóa đơn đã nhập ở "Lịch sử công nợ trước khi dùng web" + số tháng đã xác nhận trên web trước kỳ này + 1;
  - `{{ky.tu_truoc}}` ngày cuối kỳ trước (khi khách ghi "từ ngày 25/09" thay vì 26/09); riêng kỳ 01 là ngày giao đầu tiên theo phiếu (Thacons: "từ 29/08/2026");
  - `{{ky_nay.truoc_thue}}`, `{{ky_nay.vat}}`, `{{ky_nay.sau_thue}}` giá trị kỳ này;
  - `{{lk.truoc.truoc_thue}}`, `{{lk.truoc.sau_thue}}` lũy kế đến hết kỳ trước; `{{lk.ky_nay.truoc_thue}}`, `{{lk.ky_nay.sau_thue}}` lũy kế đến hết kỳ này;
  - `{{dat_coc.tong}}` tổng đặt cọc / tạm ứng đã trả tới hết kỳ (khoản có ngày trả sau ngày cuối kỳ chưa tính); `{{khau_tru.tong}}` tổng giảm trừ kỳ này.

  Lũy kế = các hóa đơn làm tay trước khi dùng web (số trước thuế tính ngược = sau thuế ÷ (1 + VAT)) + các tháng đã **xác nhận** trên web. Tháng nào ở giữa chưa xác nhận thì không tải được HSTT dùng các ô này (hệ thống báo tháng còn thiếu). Bản tính theo khoảng ngày: các ô này để trống.

Ví dụ câu ghép: `Hai bên cùng nhau đối chiếu công nợ tiền thuê thiết bị dự án {{du_an.ten}}, {{du_an.dia_chi}} như sau:` → "… dự án Senci, KCN Phúc Điền, Hải Dương như sau:".

### Cột tự chọn của bảng thiết bị

Dùng khi mẫu của khách xếp cột khác mẫu TP. Trên các dòng mẫu có dấu ở cột Z, gõ ô `{{tb.…}}` vào đúng cột muốn ghi dữ liệu đó, mỗi ô đứng một mình. Bảng nào có ít nhất một ô kiểu này thì **mọi** dữ liệu của bảng đi theo các ô đó; bảng không có thì giữ cột cố định A–K như cũ.

| Ô | Dòng ghi | Dữ liệu |
|---|---|---|
| `{{tb.stt}}` | dòng đầu | STT mặt hàng |
| `{{tb.ten}}`, `{{tb.dvt}}` | dòng thiết bị, Cộng | Tên in, đơn vị tính |
| `{{tb.loai}}` | dòng thiết bị | "Tồn đầu kỳ" / "Phát sinh tăng" / "Phát sinh giảm" |
| `{{tb.ngay_phieu}}`, `{{tb.ngay_cuoi}}` | dòng thiết bị | Ngày nhận/trả trên phiếu, ngày tính thời gian |
| `{{tb.ngay_chung_tu}}` | dòng thiết bị | Ngày ghi trên phiếu, kể cả khi hợp đồng không tính ngày giao (Thacons: phiếu 29/08, tính từ 30/08, in "29/08" và 27 ngày). Có cột này thì ghi chú không lặp lại "Phiếu ngày…" và cột số ngày ghi số, không ghi công thức |
| `{{tb.so_phieu}}` | dòng thiết bị | Số phiếu MISA |
| `{{tb.sl_dau_ky}}` | dòng thiết bị, Cộng | Tồn đầu kỳ |
| `{{tb.sl}}` | dòng thiết bị, Cộng | Số lượng nhận (+) trả (−); dòng tồn đầu kỳ = tồn đầu kỳ; Cộng = tồn cuối kỳ |
| `{{tb.sl_tang}}`, `{{tb.sl_giam}}` | dòng thiết bị, Cộng | Số lượng nhận / trả (số dương) |
| `{{tb.sl_cong_don}}` | dòng thiết bị, Cộng | Số lượng cộng dồn sau dòng |
| `{{tb.so_ngay}}` | dòng thiết bị, Cộng | Số ngày thuê; dòng Cộng = số ngày của kỳ |
| `{{tb.don_gia}}`, `{{tb.ghi_chu}}` | dòng thiết bị | Đơn giá, ghi chú (ngày nghỉ, ngày phiếu…) |
| `{{tb.thanh_tien}}` | dòng mục I, dòng thiết bị, Cộng | Thành tiền (dòng mục I = tổng mục I) |
| `{{vc.stt}}`, `{{vc.ten}}`, `{{vc.dvt}}`, `{{vc.chuyen}}`, `{{vc.chuyen_luy_ke}}`, `{{vc.don_gia}}`, `{{vc.thanh_tien}}`, `{{vc.ghi_chu}}` | dòng `row:van-chuyen` | Vận chuyển. Bảng theo lô: ô "Lũy kế" để trống ở Dữ liệu kỳ thì lũy kế = số chuyến các kỳ đã xác nhận trên web + kỳ này (kỳ làm tay không tính, phải gõ tay) |

- "Dòng thiết bị" = dòng `row:dong-dau` và `row:dong-tiep`. Ô `tb.…` đặt trên dòng không có dấu, hoặc ô `vc.…` đặt trên dòng thiết bị, là lỗi.
- Hệ thống vẫn ghi công thức như mẫu chuẩn khi đủ cột: thành tiền = đơn giá × số ngày × `tb.sl`; số ngày = ngày cuối − ngày phiếu + 1; dòng Cộng = tổng các dòng của mặt hàng.
- **Biểu Giá trị** phải có `{{tb.thanh_tien}}` ở dòng `row:dong-dau`. Mọi tiền (thiết bị, vận chuyển, các dòng tổng, thuế, giảm trừ) ghi ở **cùng cột đó**; ô của cột đó ở dòng mục I và các dòng tổng không được nằm trong vùng gộp ô (ví dụ dòng tổng gộp A:H khi tiền ở cột I).
- Bảng dùng cột tự chọn thì không tự gộp ô STT của mỗi mặt hàng như mẫu chuẩn.
- Một ô dữ liệu được đặt **nhiều lần trên cùng một dòng** (ví dụ bảng khối lượng của Thacons lặp "Khối lượng thực hiện" sang "Khối lượng đề nghị thanh toán"): mọi ô đều được điền cùng một giá trị.

### Bảng theo lô (`sheet:theo-lo`)

Dùng cho mẫu của khách tính tiền theo **từng lô giao** và cộng dồn từ đầu hợp đồng (Thacons: "Bảng xác định giá trị khối lượng" và "Bảng tổng hợp khối lượng"). Một mẫu có bao nhiêu sheet `sheet:theo-lo` cũng được. Cần nhập trước ở hợp đồng: **khối lượng theo hợp đồng** từng mã và **số ngày tính giá trị hợp đồng**.

Dấu ở cột Z, **liền nhau, đúng thứ tự**:

| Dấu | Dòng |
|---|---|
| `section:thiet-bi` | Tiêu đề "I. Thuê giáo…" (giữ nguyên, không đặt công thức) |
| `lo:mat-hang` | Dòng của mỗi mặt hàng: STT, tên, khối lượng theo hợp đồng, tổng các lô |
| `lo:dong` | Mỗi lô giao một dòng; hàng trả thêm một dòng dưới lô bị trừ ("- Trả 16/11 (TL-03)") |
| `section:van-chuyen` | Tiêu đề "II. Vận chuyển" |
| `lo:van-chuyen` | Mỗi loại xe một dòng |
| `total:truoc-thue`, `total:vat`, `total:sau-thue` | 3 dòng tổng: có đủ cả 3 hoặc không có dòng nào (bảng khối lượng không có) |

Ô dữ liệu (mỗi ô đứng một mình):

- **Dòng mặt hàng:** `{{tb.stt}}`, `{{tb.ten}}`, `{{tb.dvt}}`, `{{tb.don_gia}}`; theo hợp đồng `{{hd.so_luong}}`, `{{hd.so_ngay}}`, `{{hd.gia_tri}}` (= số lượng × số ngày × đơn giá); tổng các lô `{{mh.sl_truoc}}`, `{{mh.sl_ky_nay}}`, `{{mh.sl_luy_ke}}`, `{{mh.tien_truoc}}`, `{{mh.tien_ky_nay}}`, `{{mh.tien_luy_ke}}`. Cột tiền của dòng mặt hàng được ghi bằng công thức SUBTOTAL các dòng lô bên dưới.
- **Dòng lô:** `{{lo.ten}}`, `{{tb.dvt}}`, `{{tb.don_gia}}`, `{{lo.ghi_chu}}`; số lượng và số ngày `{{lo.sl_truoc}}` / `{{lo.ngay_truoc}}` (đến hết kỳ trước), `{{lo.sl_ky_nay}}` / `{{lo.ngay_ky_nay}}` (kỳ này; dòng trả: số âm), `{{lo.sl_luy_ke}}` / `{{lo.ngay_luy_ke}}` (đến hết kỳ này); thành tiền `{{lo.tien_truoc}}`, `{{lo.tien_ky_nay}}`, `{{lo.tien_luy_ke}}`.
- **Dòng vận chuyển:** các ô `{{vc.…}}` ở bảng trên, thêm `{{vc.chuyen_truoc}}`, `{{vc.tien_truoc}}`, `{{vc.tien_luy_ke}}`.
- **Dòng tổng:** hệ thống ghi SUBTOTAL của cột tiền, thuế = ROUND(tổng × VAT), sau thuế = tổng + thuế, vào đúng các cột tiền đã dùng ở dòng mặt hàng.

Lưu ý:

- Sheet khác muốn lấy số từ bảng này thì dùng ô dữ liệu (`{{ky_nay.truoc_thue}}`, `{{lk.truoc.sau_thue}}`…) hoặc công thức tìm theo chữ, ví dụ `INDEX('3-Xacdinh GT KLHT'!M:M,MATCH("Tổng cộng trước thuế",'3-Xacdinh GT KLHT'!A:A,0))`. Đừng trỏ thẳng tới ô cố định như `'3-Xacdinh GT KLHT'!M37`: bảng được dựng lại nên số dòng thay đổi theo số mặt hàng và số lô.
- Công thức gõ sẵn trên dòng mẫu được chép y nguyên (không dời theo dòng), nên các dòng mẫu chỉ nên có ô `{{…}}` hoặc chữ cố định.
- Mẫu Thacons (sinh từ file làm tay kỳ 02): `~/Downloads/Thacons/Mau-HSTT-Thacons-theo-lo.xlsx`.

## 6. Tải mẫu lên, kiểm tra, tải thử, gán cho hợp đồng

Trang **Tính hóa đơn → Mẫu HSTT** (`/billing/templates`). Ai có quyền billing cũng xem và tải mẫu được; chỉ **admin** tải mẫu lên, ngừng dùng, xóa.

1. **Chọn file.** Hệ thống kiểm tra ngay và hiện báo cáo:
   - **Lỗi** (đỏ): phải sửa file rồi chọn lại, chưa lưu được. Ví dụ: `Ô dữ liệu lạ {{a.ten}}: gõ sai tên hoặc có dấu cách`, `Thiếu dấu dòng "row:cong" ở cột Z`, `Mẫu có ảnh trong Header/Footer. Đặt logo/con dấu vào ô trên trang tính, không đặt trong Header/Footer; không dùng biểu đồ, hình vẽ.`
   - **Cảnh báo** (vàng): vẫn lưu được, nhưng nên xem. Ví dụ: sheet không có Z1 mà lại có `{{…}}` (sẽ không được điền), ĐNTT không có ô `{{dntt.so_tien}}`, dấu lạ ở cột Z.
   - Danh sách sheet và vai trò hệ thống nhận ra (ví dụ "Giá trị: Đối chiếu giá trị", "Ghi chú: không vai trò, giữ nguyên").
2. **Tải file thử.** Hệ thống sinh HSTT bằng số liệu kỳ 09/2026 của Việt Panel (tổng sau thuế **800.796.900đ**) từ chính file vừa chọn, chưa lưu gì. Mở ra, xem bản in (Ctrl+P) từng sheet, so số tiền.
3. **Lưu mẫu.** Chọn **Mẫu mới** (đặt tên, ví dụ "Mẫu Việt Panel") hoặc **Phiên bản mới của mẫu có sẵn** (sửa mẫu cũ). Ghi chú phiên bản để sau này biết đã đổi gì ("đổi font, thêm logo").
4. **Gán cho hợp đồng.** Mở hợp đồng → tab **HSTT** → ô **Mẫu HSTT** → chọn mẫu → Lưu (kế toán hoặc admin). Chọn lại "Mẫu chuẩn TP" để bỏ mẫu riêng. Trang bản tính ghi rõ "Mẫu: … (v…)" ngay dưới nút **Tải HSTT**.

**Phiên bản.** Mỗi lần lưu là một phiên bản mới; hợp đồng luôn dùng **phiên bản mới nhất** của mẫu. Phiên bản cũ vẫn tải về được (mục "Lịch sử phiên bản"). Lỡ lưu nhầm: bấm **Dùng lại phiên bản này** ở phiên bản cũ, hệ thống tạo một phiên bản mới cùng nội dung file cũ (không sửa lịch sử).

**Ngừng dùng / xóa.** Mẫu đang gán cho hợp đồng thì không ngừng dùng được: bỏ gán trước. Chỉ xóa được mẫu chưa gán và chưa từng dùng để tải HSTT (mẫu TEST); mẫu đã dùng thì chỉ ngừng dùng.

**Truy vết.** Mỗi lần bấm Tải HSTT, hệ thống ghi lại hợp đồng, kỳ, mẫu và phiên bản (hoặc mẫu chuẩn), mã băm file mẫu, số tiền sau thuế, nợ cuối kỳ, người tải và thời gian, để biết file đã gửi khách sinh từ mẫu nào.

## File sinh ra

- Ô công thức không giữ số của file mẫu: Excel tự tính lại khi mở; phần xem trước không tính (điện thoại, Zalo) thấy ô trống chứ không thấy số của kỳ mẫu.
- Ô có "Wrap text" trong bảng (ghi chú, tên dài) tự giãn dòng cho đủ chữ.
- Sheet nào trong file mẫu để chiều cao dòng tự động thì file sinh ra cũng vậy; vùng in giữ đúng như file mẫu.
