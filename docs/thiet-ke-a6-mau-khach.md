# Thiết kế A6: HSTT theo mẫu riêng của khách

Kế hoạch: `docs/ke-hoach-feedback-tp-2026-12.md` mục A6. Phạm vi anh đã xác nhận ngày 14/12/2026; thiết kế duyệt 14/12/2026, làm P1 + P2 trước.

**Trạng thái:**
- **P1 + P2 đã code xong** ở nhánh `feature/a6-template-columns`, không cần migration.
- **P3 + P4 chưa làm**: chờ duyệt SQL nháp `supabase/drafts/0057_billing_contract_quantities.sql` (chưa đưa vào `migrations/`) và câu hỏi 1–2 ở mục 12.

## 1. Phạm vi

- Mặc định, HSTT vẫn dùng **mẫu TP** như hiện nay: mẫu chuẩn hoặc mẫu riêng làm bằng công cụ GĐ4.
- Khi khách bắt dùng mẫu của họ (hiện chỉ có Thacons), kế toán dựng mẫu của khách bằng công cụ GĐ4 rồi gán cho hợp đồng đó. Việc của A6 là bổ sung cho công cụ GĐ4 những gì mẫu của khách cần mà hiện chưa có.
- **Engine tính tiền không đổi.** Tiền của cả 3 bộ mẫu đều tính được bằng engine hiện có. Riêng việc có tính ngày giao hay không thì đặt theo từng hợp đồng (A3).
- Chưa làm: báo cáo cho bên TP đi thuê (đã chuyển xuống "Để sau").

## 2. Ba bộ mẫu anh gửi (14/12/2026)

| Đối tác | Biểu | Cách làm trong A6 |
|---|---|---|
| VINA2 | ĐNTT, ĐCCN, Giá trị, Khối lượng (mẫu TP) | Làm được bằng mẫu chuẩn (tính ngày giao = Có), tổng tiền như nhau. Khác cách trình bày: file VINA2 chia theo **đoạn tồn không đổi** (mỗi dòng = cộng dồn × số ngày của đoạn), app in theo **từng phiếu** (mỗi dòng = số lượng phiếu × số ngày tới cuối kỳ). Muốn in đúng kiểu VINA2 thì cần thêm kiểu bảng "theo đoạn" (để sau) |
| Đông Hòa | ĐNTT, Công nợ | Làm được bằng mẫu GĐ4 hiện có |
| | Giá trị (mỗi phiếu một dòng, cột xếp khác mẫu TP) | **P1** cột tự chọn |
| | Khối lượng (bảng ngày × mã hàng), Theo dõi giao nhận theo mã hàng | **P5** (để sau) |
| | Vận chuyển (chuyến theo ngày, theo loại xe) | Để sau: cần nhập số chuyến theo ngày, hiện chỉ có tổng chuyến của kỳ |
| Thacons | Bìa, Danh mục hồ sơ, Công văn đề nghị thanh toán, Biên bản nghiệm thu | **P2** điền placeholder trên mọi sheet + placeholder mới |
| | Bảng tổng hợp giá trị (dòng A→N) | **P2** (lũy kế, số kỳ) + **P4** (giá trị hợp đồng) |
| | Bảng xác định giá trị, Tổng hợp khối lượng (theo lô giao, cột lũy kế) | **P3** bảng theo lô + **P4** |
| | KL kỳ (tồn đầu kỳ + phát sinh, có cột "Loại phát sinh") | **P1** cột tự chọn |

**Đối chiếu số:** các con số dưới đây em tính tay từ file và đều khớp với cách engine tính khi đặt "Tính ngày giao = Không".
- Kỳ 1 Thacons (26/08–25/09): lô giao 29/08 được 27 ngày. Bản cuối là 16.351.870đ sau thuế.
- Kỳ 2 (26/09–25/10): tồn đầu kỳ 30 ngày, lô giao 07/10 được 18 ngày. Kỳ này 24.560.604đ, lũy kế 40.912.474đ.
- Hai số kỳ 2 là mốc test của A6 (mục 10).

## 3. Hiện trạng công cụ mẫu GĐ4

- Ô Z1 khai báo vai trò sheet: `dntt`, `dccn`, `xncn`, `gia-tri`, `khoi-luong`, `huong-dan`.
- Sheet **không có vai trò** được chép nguyên, placeholder trên đó **không được điền** (chỉ cảnh báo `unmarkedPlaceholders`).
- Bảng thiết bị:
  - các dòng mẫu đánh dấu ở cột Z;
  - mỗi cột chứa một dữ liệu **cố định** (D ngày phiếu, E ngày cuối, F tồn đầu, G số lượng, H số ngày, I đơn giá, J thành tiền, K ghi chú);
  - mẫu của khách xếp cột khác đi thì không dùng được.
- Đã có sẵn:
  - chuỗi bản tính đã xác nhận của hợp đồng (`confirmedDebts`);
  - lịch sử hóa đơn trước khi dùng web (`billing_debt_history`, 0047);
  - đặt cọc (`billing_contract_advances`);
  - giảm trừ (`billing_period_deductions`);
  - số chuyến của kỳ và lũy kế chuyến (`billing_period_transport.trips` / `cumulative_trips`).

## 4. P1. Cột tự chọn trong bảng thiết bị (không cần migration)

Trên các dòng mẫu đã đánh dấu (`row:dong-dau`, `row:dong-tiep`, `row:cong`, `row:van-chuyen`), kế toán đặt **placeholder cột** vào ô nào cũng được:

| Placeholder | Dữ liệu |
|---|---|
| `{{tb.stt}}`, `{{tb.ten}}`, `{{tb.dvt}}` | STT, tên in, ĐVT |
| `{{tb.loai}}` | "Tồn đầu kỳ" / "Phát sinh tăng" / "Phát sinh giảm" |
| `{{tb.ngay_phieu}}`, `{{tb.ngay_cuoi}}` | Ngày nhận/trả trên phiếu, ngày tính thời gian |
| `{{tb.so_phieu}}` | Số phiếu MISA |
| `{{tb.sl_dau_ky}}`, `{{tb.sl}}`, `{{tb.sl_cong_don}}` | Tồn đầu kỳ, phát sinh (+/−), cộng dồn sau dòng |
| `{{tb.so_ngay}}`, `{{tb.don_gia}}`, `{{tb.thanh_tien}}`, `{{tb.ghi_chu}}` | Số ngày, đơn giá, thành tiền, ghi chú |
| `{{vc.ten}}`, `{{vc.dvt}}`, `{{vc.chuyen}}`, `{{vc.chuyen_luy_ke}}`, `{{vc.don_gia}}`, `{{vc.thanh_tien}}` | Dòng vận chuyển |

- **Tương thích ngược:** dòng mẫu không có placeholder `tb.*` / `vc.*` nào thì vẫn điền theo cột cố định A–K như hiện nay. Mẫu chuẩn và mọi mẫu đang dùng giữ nguyên, các test golden (T08, T09 = 800.796.900đ) không đổi.
- **Công thức** vẫn sinh như hiện nay, chỉ đổi chữ cột theo vị trí placeholder:
  - thành tiền = đơn giá × số ngày × số lượng;
  - có cả 2 cột ngày thì số ngày = ngày cuối − ngày phiếu + 1 − ngày nghỉ;
  - dòng Cộng = SUBTOTAL theo cột.
- Kiểm tra mẫu (`validateTemplate`):
  - placeholder cột chỉ được nằm trên dòng đã đánh dấu;
  - `tb.thanh_tien` phải có `tb.don_gia`, `tb.so_ngay`, `tb.sl` trên cùng dòng;
  - ô placeholder cột phải đứng một mình (giống placeholder số).

**Đã làm thêm so với bản nháp:**
- Lỗi `columnAmountMerged`: ô tiền ở dòng mục I / dòng tổng nằm trong vùng gộp ô (mẫu chuẩn gộp A:I ở dòng tổng, nên tiền ở cột I sẽ bị che).
- Bảng dùng cột tự chọn không tự gộp ô STT như mẫu chuẩn.

## 5. P2. Placeholder trên mọi sheet + placeholder mới (không cần migration)

- Vai trò mới `sheet:chung`: không có bảng, chỉ điền placeholder (cho Bìa, Danh mục, Công văn, Tổng hợp giá trị, Biên bản nghiệm thu). Sheet không có Z1 vẫn chép nguyên như hiện nay.
- Placeholder mới:

| Placeholder | Ý nghĩa | Nguồn |
|---|---|---|
| `{{ky.so}}` | Số kỳ thanh toán, 2 chữ số ("02") | Số hóa đơn trước web (`billing_debt_history`, kind = invoice) + số kỳ đã xác nhận trong chuỗi tới kỳ này |
| `{{ky.tu_truoc}}` | Ngày cuối kỳ trước (Thacons ghi "từ 25/09" thay vì 26/09) | `period.from − 1` |
| `{{lk.truoc.truoc_thue}}`, `{{lk.truoc.sau_thue}}` | Lũy kế đến hết kỳ trước | Σ hóa đơn trước web + Σ các kỳ đã xác nhận trước kỳ này |
| `{{lk.ky_nay.truoc_thue}}`, `{{lk.ky_nay.sau_thue}}` | Lũy kế đến hết kỳ này | lũy kế trước + kỳ này |
| `{{ky_nay.truoc_thue}}`, `{{ky_nay.vat}}`, `{{ky_nay.sau_thue}}` | Giá trị kỳ này (đã có dưới tên khác ở sheet Giá trị; đưa ra để dùng ở sheet chung) | tổng HSTT |
| `{{dat_coc.tong}}` | Tổng đặt cọc | `billing_contract_advances` |
| `{{khau_tru.tong}}` | Tổng giảm trừ kỳ này | `billing_period_deductions` |

- **Lũy kế trước thuế của các kỳ làm tay:** `billing_debt_history` chỉ lưu số sau thuế, nên số trước thuế tính ngược = sau thuế ÷ (1 + VAT), làm tròn.
  - Ví dụ kỳ 1 Thacons: 16.351.870 ÷ 1,08 = 15.140.620, đúng số trong file.
  - Kỳ nào có giảm trừ thì tính ngược sẽ lệch. Khi đó mẫu báo lỗi, không đoán.
- Bản tính theo khoảng ngày (A4) không có số kỳ và lũy kế: các placeholder này để trống, như cách A4 đang xử lý công nợ.
- **Đã làm:**
  - Số "sau thuế" là tổng sau thuế của HSTT, tức là đã trừ giảm trừ nếu kỳ đó có.
  - Mẫu có ô số kỳ / lũy kế mà thiếu tháng xác nhận thì nút Tải HSTT trả lỗi, nêu tháng còn thiếu (`HsttCumulativeMissingError`). Mẫu không dùng các ô này thì tải bình thường.
  - File thử ở `/billing/templates` dùng số giả định: kỳ 03, lũy kế trước 1.598.400.000đ.
  - Chưa làm phần "báo lỗi khi kỳ làm tay có giảm trừ": dữ liệu làm tay không lưu giảm trừ nên không biết được. Số trước thuế của kỳ làm tay luôn là số tính ngược.

## 6. P3. Bảng theo lô giao (cần P4)

Vai trò mới `sheet:theo-lo` cho bảng "Xác định giá trị" và "Tổng hợp khối lượng" của Thacons.

**Lô** = một phiếu giao (phát sinh +). Lô sống qua nhiều kỳ, và mỗi kỳ có:
- `lo.sl_*`: số lượng còn thuê;
- `lo.ngay_*`: số ngày thuê;
- `lo.tien_*`: thành tiền;

theo 3 cột: `truoc` (lũy kế đến hết kỳ trước), `ky_nay`, `luy_ke`.

**Dòng mẫu:**

| Marker (cột Z) | Placeholder |
|---|---|
| `lo:mat-hang` (mỗi mặt hàng) | `{{tb.stt}}`, `{{tb.ten}}`, `{{tb.dvt}}`, `{{hd.so_luong}}`, `{{hd.so_ngay}}`, `{{tb.don_gia}}`, `{{hd.gia_tri}}`, `{{mh.tien_truoc}}`, `{{mh.tien_ky_nay}}`, `{{mh.tien_luy_ke}}` |
| `lo:dong` (mỗi lô) | `{{lo.ten}}` ("- Lô giao 29/08 (TC-TL-01)"), `{{lo.sl_truoc}}`, `{{lo.ngay_truoc}}`, `{{lo.sl_ky_nay}}`, `{{lo.ngay_ky_nay}}`, `{{lo.sl_luy_ke}}`, `{{lo.ngay_luy_ke}}`, `{{lo.tien_truoc}}`, `{{lo.tien_ky_nay}}`, `{{lo.tien_luy_ke}}`, `{{lo.ghi_chu}}` (ví dụ "HĐ 303") |
| `lo:van-chuyen` | `{{vc.*}}` + `{{vc.chuyen_truoc}}`, `{{vc.tien_truoc}}`, `{{vc.tien_luy_ke}}` |
| `total:truoc-thue`, `total:vat`, `total:sau-thue` | Mỗi ô tổng là SUBTOTAL của cột đó, nên 4 cột tiền (hợp đồng, kỳ trước, kỳ này, lũy kế) đều tự có tổng |

**Đã chốt (16/12/2026, "làm đúng như file làm tay"):**
- Lô = một phiếu giao. Số ngày lũy kế cộng dồn (27 + 30 = 57), số lượng lũy kế = số còn ở công trình.
- Hàng trả trừ vào **lô cũ nhất trước**. Mỗi lần trả là một dòng riêng dưới lô bị trừ ("- Trả 16/11 (TL-03)"), để mọi dòng vẫn là số lượng × số ngày × đơn giá. File làm tay đợt 1–2 chưa có hàng trả, nên đây là đề xuất, chờ kế toán xem lại khi có phiếu trả đầu tiên.
- Kỳ làm tay: cách **(a)**, tính lại từ file MISA theo công thức. Kỳ làm tay nào lệch hóa đơn vì linh hoạt cho khách (Thacons HĐ 329: tồn đầu kỳ tính 29 ngày) thì ghi điều chỉnh ở `billing_hand_periods` (nháp 0057). Các trường hợp lệch: `docs/billing-rules.md` mục 7c.
- Không cần lưu `result.lots`. Lô được dựng lại từ `result.items` của các kỳ trước (kỳ đã xác nhận, cộng kỳ làm tay tính lại), vì việc chia lô chỉ phân bổ các dòng engine. Kiểm bằng test: kỳ 02 Thacons ra đúng các dòng lô của file làm tay.
- **Đã code (16/12/2026, 0057 đã duyệt):**
  - `lib/billing/lots.ts` (`splitPeriod`, `lotTable`, `lotLabel`, `returnLabel`) và `lib/billing/bill-gaps.ts`, có test.
  - Sheet `sheet:theo-lo`, dùng được nhiều sheet trong một mẫu. Mỗi bảng có dòng `lo:mat-hang`, `lo:dong`, `lo:van-chuyen`, còn 3 dòng tổng có thể có hoặc không. Điền bằng `fillTheoLo` trong `hstt-export.ts`, test `hstt-lots-export.test.ts` ra đúng các số tổng của Thacons kỳ 02.
  - `lib/billing/lots-server.ts`: `loadHandPeriods` tính lại các kỳ làm tay từ MISA rồi so với hóa đơn; `loadLots` lấy kỳ làm tay, các kỳ đã xác nhận, kỳ này và số lượng hợp đồng.
  - Route tải HSTT chỉ nạp các lô khi mẫu có bảng theo lô (bắt `HsttLotsMissingError`).
  - Tab HSTT của hợp đồng: khối "Số lượng theo hợp đồng" (`contract-quantities-editor.tsx`, action `saveContractQuantities`) và khối "Kỳ làm tay so với công thức" (`hand-periods-card.tsx`; chỉ đọc file MISA khi bấm, `?ky_lam_tay=1`; sửa bằng `saveHandPeriod`).
- Vận chuyển trong bảng theo lô: số chuyến kỳ trước = "lũy kế" nhập ở dữ liệu kỳ trừ số chuyến kỳ này.
- Giảm trừ sau thuế không in trong bảng theo lô.
- **Mẫu Thacons (18/12/2026):** file `Mau-HSTT-Thacons-theo-lo.xlsx` sinh từ file làm tay kỳ 02 (không lưu trong repo). Engine thêm: một ô `{{…}}` đặt nhiều lần trên cùng dòng thì mọi ô được điền (`columnCopies`, bảng khối lượng lặp cột "đề nghị thanh toán"), `{{tb.dvt}}` dùng được trên dòng lô. Xuất thử kỳ 02 ra đúng: trước thuế 15.140.620 / 22.741.300 / 37.881.920, sau thuế 16.351.870 / 24.560.604 / 40.912.474, ĐNTT 24.560.604. Khác file làm tay: bảng chi tiết kỳ in ngày bắt đầu tính tiền (26/09, 08/10) thay vì ngày trước đó, và có dòng "Cộng" mỗi mặt hàng; mục I/II không có tổng phụ; thêm sheet xác nhận công nợ (file tay không có).

**Cách chia lô** (`lib/billing/lots.ts`, thuần, có test):
1. Lấy các dòng engine của kỳ (`RentItemResult.lines`). Mỗi dòng phát sinh + là một lô mới, số ngày và tiền lấy đúng của dòng đó.
2. Dòng phát sinh − (hàng trả) trừ vào lô theo quy tắc anh chốt (câu hỏi 1). Tiền âm của dòng trả cũng gán vào lô bị trừ.
3. Tồn đầu kỳ chia theo các lô còn lại của kỳ trước.
4. **Kiểm tra khớp:** Σ tiền các lô = tiền của mặt hàng do engine tính. Lệch dù 1đ thì không xuất sheet theo lô và báo lỗi. Vì việc chia chỉ là phân bổ các dòng engine, tổng luôn khớp nếu code đúng; bước này để bắt lỗi.

**Lô của kỳ trước:**
- Khi tính, kết quả lưu thêm `result.lots` (JSON trong `billing_rent_calculations.result`, giống `result.checks` của A5; trigger 0045 chỉ kiểm `totalAmount`).
- Kỳ sau đọc `result.lots` của kỳ đã xác nhận ngay trước, nên lũy kế theo lô bám đúng số đã chốt.
- Kỳ làm tay trước khi dùng web (Thacons kỳ 1) chưa có `result.lots`. Em đề xuất hai cách (câu hỏi 2):
  - **(a)** tính lại kỳ đó từ file MISA tháng tương ứng, rồi so tổng với hóa đơn đã nhập ở lịch sử công nợ; lệch thì báo, không xuất;
  - **(b)** kế toán nhập tay lô đầu (mỗi lô: mã, ngày, số lượng, số ngày lũy kế). Cách này cần thêm bảng.

## 7. P4. Số lượng theo hợp đồng (migration 0057)

- Bảng mới `billing_contract_quantities`: mỗi dòng là một mã VT theo hợp đồng hoặc theo một phụ lục (số, ngày, số lượng).
- Sửa ở tab HSTT của hợp đồng, trong khối "Số lượng theo hợp đồng"; nhập được bằng cách dán từ Excel giống bảng giá.
- Để riêng khỏi `billing_price_lines` **có chủ ý**:
  - không đụng 2 RPC bảng giá (0036), file nhập giá và `billing-verify-recalc`;
  - lưu số lượng không làm đổi `billing_contracts.updated_at`, nên `contracts_md5` giữ nguyên.
- `billing_contract_hstt.contract_rent_days`: số ngày dùng để tính giá trị hợp đồng (Thacons: 30). Từ đó:
  - `{{hd.so_ngay}}`;
  - `{{hd.gia_tri}}` = Σ số lượng × số ngày × đơn giá (Thacons: 66.422.400đ, đúng số trong file).
- Cảnh báo mới trong khung "Cần kiểm tra" (A5): **vượt số lượng hợp đồng**, khi tồn cuối kỳ của mã > Σ số lượng hợp đồng + phụ lục. Chỉ nhắc, không chặn. Đây cũng là cột "SL vượt HĐ (cần đơn hàng/PL)" trong sheet theo dõi của Đông Hòa.

## 8. Migration 0057 (nháp, chờ duyệt)

File `supabase/drafts/0057_billing_contract_quantities.sql`:
- Chỉ thêm: 1 bảng, 1 cột nullable. Không đổi dòng nào đang có.
- RLS như các bảng HSTT: đọc `private.is_billing_viewer()`, ghi `private.is_billing_user()`. FK `on delete restrict`.
- Quy trình như mọi migration billing:
  1. backup `backup-billing-hstt.sql` và `check-real-contracts.sql` trước và sau;
  2. `--dry-run` chỉ liệt kê 0057;
  3. chạy trên DB dev trước.
- P1, P2 không cần migration, làm và deploy được trước.

## 9. P5. Để sau

- **Bảng ngày × mã hàng** (Khối lượng của Đông Hòa): mỗi phiếu một dòng, mỗi mã hàng một cột. Kế toán ghi mã vào tiêu đề cột (`{{mt.ma:VT0022}}`). Mã có phát sinh mà không có cột thì báo lỗi.
- **Theo dõi giao nhận theo mã hàng:** gần như đã có nhờ P4 + A5.
- **Vận chuyển theo ngày:** cần nhập số chuyến theo từng ngày / phiếu.
- **Quy đổi cây → mét** (thép hộp của Đông Hòa): chờ câu hỏi 3. Nếu MISA theo dõi bằng cây thì cần hệ số trên dòng giá, nhân vào số lượng **trước khi** đưa vào engine (engine không đổi). Việc này đổi số tiền, phải chạy `billing-verify-recalc` và làm migration riêng (0058).

## 10. Kiểm tra

- `lots.test.ts`:
  - tái tạo kỳ 1 và kỳ 2 Thacons từ dữ liệu phiếu ghi tay (fixture), có hàng trả và không có hàng trả;
  - Σ tiền lô = tiền engine.
- `hstt-template.test.ts`:
  - mẫu chuẩn ra **đúng như cũ** (golden T08, T09 = 800.796.900đ);
  - mẫu TEST dùng cột tự chọn;
  - mẫu TEST kiểu Thacons: kỳ 2 ra 24.560.604đ, lũy kế 40.912.474đ, giá trị hợp đồng 66.422.400đ.
- Thử trên dev: dùng lại hợp đồng `thacons-01` (không tạo hợp đồng test mới), file MISA giả, mẫu Thacons dựng bằng `/billing/templates`.
- `billing-verify-recalc` phải ra 0 khác biệt. P1–P4 không đổi tiền, nhưng vẫn chạy.

## 11. File sẽ sửa

- `lib/billing/hstt-placeholders.ts`: vai trò `chung`, `theo-lo`; marker `lo:*`; placeholder cột và placeholder mới.
- `lib/billing/hstt-template.ts`, `hstt-template-issues.ts`: kiểm tra mẫu mới.
- `lib/billing/hstt-export.ts`: điền theo cột tự chọn, sheet chung, sheet theo lô. Đường cũ giữ nguyên.
- `lib/billing/lots.ts` (+ test): chia lô.
- `lib/billing/hstt-data.ts`, `hstt-server.ts`: số kỳ, lũy kế, đặt cọc, số lượng hợp đồng.
- `app/actions/billing.ts`: lưu `result.lots`. `app/actions/billing-hstt.ts`: lưu số lượng hợp đồng (`requireBillingUser`).
- `lib/billing/calc-checks.ts`: cảnh báo vượt hợp đồng.
- Tab HSTT hợp đồng: khối số lượng hợp đồng, ô số ngày hợp đồng.
- `lib/db/types.ts` (cùng lúc với 0057), `messages/vi.json` + `en.json`.
- `docs/hstt/cach-tu-lam-mau.md`: hướng dẫn kế toán dùng placeholder mới; `docs/billing-module.md`.

## 12. Câu hỏi

1. Khi khách trả hàng, trừ vào lô nào:
   - **lô cũ nhất trước** (em đề xuất);
   - lô mới nhất trước;
   - hay ghi thành một dòng trả riêng như mẫu VINA2?
2. Lô của kỳ làm tay trước khi dùng web: cách **(a)** tính lại từ file MISA (em đề xuất, không cần thêm bảng), hay cách **(b)** nhập tay?
3. Trên MISA, thép hộp theo dõi bằng cây hay bằng mét? Mỗi độ dài có mã riêng không?
4. Thứ tự làm: em đề xuất P1 + P2 trước (không cần migration, đủ cho phần lớn mẫu Thacons trừ 2 bảng lũy kế theo lô), rồi P4 + P3 sau khi anh duyệt 0057. Anh đồng ý không?
