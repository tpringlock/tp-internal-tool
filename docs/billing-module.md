# Tính hóa đơn tự động – module tính tiền thuê (`lib/billing`, `/billing`)

Tải file *Sổ chi tiết vật tư hàng hóa* từ MISA → upload lên hệ thống → tính tiền thuê thiết bị của một dự án trong một kỳ (hoặc một khoảng ngày). Quy tắc nghiệp vụ nằm ở `docs/billing-rules.md`.

Engine tính **tiền thuê thiết bị** (mục I của BB đối chiếu giá trị). Từ GĐ3, vận chuyển, VAT, giảm trừ, công nợ được nhập ở khối **Dữ liệu kỳ** và app xuất **HSTT 4 biểu** (ĐNTT, ĐCCN, Giá trị, Khối lượng) từ bản tính đã xác nhận: xem phần [Hồ sơ thanh toán (HSTT)](#hồ-sơ-thanh-toán-hstt-gđ3).

## Quyền

- Chỉ **admin** và **kế toán** (role `accountant`, migration 0026) vào được `/billing`. Manager và nhân viên không thấy card ở trang chủ, không thấy app trong menu "Ứng dụng", gõ URL thì bị đưa về trang chủ.
- Guard: `requireBillingUser()` (`lib/auth/dal.ts`), `canUseBilling()` (`lib/auth/roles.ts`). RLS: `private.is_billing_user()` (0027/0028).
- Kế toán **không** vào Admin Panel. Mỗi người chỉ có một role, nên đổi một manager sang kế toán thì người đó mất Admin Panel.
- Chỉ admin: xóa hợp đồng, xóa file MISA, hủy bản tính đã xác nhận, trang **Đối chiếu Excel**.

## Giao diện `/billing`

| Trang | Nội dung |
|---|---|
| `/billing` | Tính tiền thuê (GĐ2): chọn hợp đồng + **mẫu kỳ** + tháng kết thúc kỳ, hoặc **khoảng ngày**. Hệ thống **tự lấy bản đang dùng của các file tháng phủ kỳ** (`pickMonthFiles` → `mergeLedgers`) và liệt kê trước khi tính; thiếu tháng thì báo "Thiếu file tháng MM/YYYY" và không cho tính. File cũ nhiều tháng chỉ còn ở mục **Dự phòng**. Bấm Tính → tự lưu **bản nháp** và mở trang kết quả. **Kiểm tra trước (A5):** chọn xong hợp đồng + kỳ, màn tính tự đọc các file MISA đó (`precheckRent`, chỉ đọc) và báo mã chưa có đơn giá (vẫn tính được, tạm tính 0đ; nút thêm mã vào bảng giá) cùng các điểm "Cần kiểm tra". |
| `/billing/calculations/[id]` | Cảnh báo, tổng hợp theo thiết bị, chi tiết từng phiếu (cột Diễn giải = `explain`). Tải Excel · Xác nhận · Xóa nháp · Hủy xác nhận (admin). **Cần kiểm tra (A5):** cảnh báo khi tính (phiếu lệch ngày quá 14 ngày, file) + cảnh báo của trung tâm cảnh báo cho riêng kho hợp đồng trong kỳ (âm mới trong kỳ, mã/tên khác MISA; âm sẵn từ đầu kỳ thu gọn), lưu ở `result.checks` lúc tính. Chỉ nhắc: Xác nhận không bị chặn, hộp xác nhận ghi "Còn N cảnh báo cần kiểm tra, vẫn xác nhận?". Bản tính trước A5 không có `checks`. |
| `/billing/history` | Lịch sử, lọc theo hợp đồng / trạng thái / loại (kỳ HSTT hay khoảng ngày). |
| `/billing/uploads` | File MISA đã tải (kỳ dữ liệu, bản 13/16 cột, cảnh báo). |
| `/billing/contracts`, `/billing/contracts/[id]` | Hợp đồng, đơn giá theo ngày, mã MISA gộp vào từng dòng, mã không tính tiền, ngày miễn tính riêng. Mã chưa khai báo khi tính → link "Thêm các mã này vào hợp đồng". |
| `/billing/excluded-ranges` | Ngày miễn tính chung (Tết…) hoặc riêng hợp đồng. |
| `/billing/reports` | **Báo cáo tiền thuê nhiều dự án** (GĐ2, chỉ tính và xem, không ghi DB; cả "Chỉ xem" dùng được): chọn nhiều dự án (tìm kiếm, lọc trạng thái, chọn tất cả), mẫu kỳ + tháng hoặc khoảng ngày. Tự lấy file tháng đang dùng phủ kỳ, thiếu tháng thì dừng. Kết quả: tổng hợp theo mã VT (đơn giá khác nhau → "Theo dự án"), danh sách dự án giảm dần + tổng, dự án lỗi ở cuối kèm lý do; bấm dự án → `/billing/reports/project/[id]` (từng phiếu). Xuất Excel (`POST /api/billing/reports/xlsx`): Tổng hợp, Danh sách dự án, mỗi dự án 1 sheet, công thức H=E−D+1, J=I×H×G, SUBTOTAL + giá trị tính sẵn. Hợp đồng giả định chỉ hiện khi bật công tắc, có băng đỏ. Code: `rent-report.ts` (thuần), `rent-report-server.ts`, `rent-report-export.ts`, action `app/actions/billing-reports.ts`. Đo 02/10/2026 trên file T08+T09 thật + 209 cấu hình giả định (211 kho): đọc file ~1,1s, tính 0,05s, Excel 199 sheet 0,7s, tổng ~2,2s (`maxDuration = 60`). |
| `/billing/alerts` | **Trung tâm cảnh báo** (GĐ2, chỉ đọc, mọi vai trò billing): chọn mẫu kỳ + tháng ("Tháng dương lịch" = 1 tháng dữ liệu) hoặc khoảng ngày (URL chia sẻ được). 5 loại: tồn âm (tồn cuối ngày < 0; chia **Âm mới trong kỳ** (tồn đầu kỳ ≥ 0: ngày âm đầu tiên + phiếu xuất ngày đó + tồn thấp nhất, hiện mặc định) và **Âm sẵn từ đầu kỳ** (tồn đầu kỳ < 0: số dư đầu kỳ, thẻ riêng thu gọn); Excel có cột Nhóm; kho công ty tách riêng), thiếu đơn giá (giống engine, `findUnknownCodes`), kho chưa có hợp đồng (bỏ kho công ty; hợp đồng giả định chỉ tính khi bật công tắc), kho/mã trong bảng giá không có trong file tháng nào đang dùng, lệch tên/ĐVT (bảng giá + tên kho hợp đồng, so với danh mục MISA đã lưu như `/billing/prices`). Lọc loại, tìm kho/hợp đồng/mã, bật/tắt kho công ty, xuất Excel (`/api/billing/alerts/xlsx`, cùng bộ lọc). Code: `alerts.ts` (quy tắc), `alert-list.ts` (client-safe), `alerts-server.ts` (dùng lại `loadBillingContracts` + `loadPeriodLedger` của báo cáo), `alerts-export.ts`, `company-warehouses.ts`. |
| `/billing/periods` | **Mẫu kỳ** (0040): ngày bắt đầu 1–28 + 1/3/6/12 tháng. Mọi người xem, chỉ admin thêm/sửa/xóa. Hợp đồng gán **mẫu kỳ mặc định** ở tab Chung. |
| `/billing/compare` | **Chỉ admin.** Đối chiếu với tool Excel (xem dưới). |
| `/partners`, `/partners/[id]` | Bên A của HSTT là một **đối tác** trong danh mục dùng chung (0050, B2; `docs/thiet-ke-b2-b4-doi-tac.md`). `/billing/customers*` chỉ còn chuyển hướng sang đây. Xóa đối tác: chỉ admin, không xóa được khi còn dự án hoặc hợp đồng dùng. B4: mỗi đối tác có danh sách công trình (dự án) kèm hợp đồng bill của từng công trình; hợp đồng gắn công trình ở ô **Công trình** của form hợp đồng (`billing_contracts.project_id`) hoặc khi nhập sheet CONG_TRINH (theo Mã kho MISA, chỉ gắn hợp đồng chưa có công trình). |
| `/billing/contracts/[id]?tab=hstt` | Tab **HSTT** của hợp đồng: Bên A, loại/ngày ký HĐ, dự án, câu "Căn cứ…", VAT, nợ ban đầu, bảng giá vận chuyển, tạm ứng. |
| `/admin/company` | **Chỉ admin.** Thông tin công ty (Bên B). |

**Vòng đời bản tính:** nháp → đã xác nhận → đã hủy. Bản đã xác nhận bị khóa (trigger `billing_calc_guard`); mỗi hợp đồng + kỳ chỉ có một bản xác nhận. **Không xác nhận được** khi:
- khoảng ngày **không trùng đúng kỳ của hợp đồng** (`period_start_day`, 1 tháng, cắt theo `contract_start`): mẫu kỳ khác hoặc khoảng ngày tự chọn được lưu với `period_month = null`, chỉ để tra cứu (`matchContractMonth` / `presetPeriodFor` trong `period-presets.ts`);
- hợp đồng giả định;
- có mặt hàng **số lượng lẻ** (thường do nguyên vật liệu nằm nhầm trong kho cho thuê): hiện băng đỏ, vẫn lưu nháp được, kế toán sửa mã hàng rồi tính lại.

## Luồng xử lý

```
file .xlsx MISA ──parseMisaLedger──▶ Ledger ──(mergeLedgers nếu nhiều file)──▶ Ledger
                                                        │
               ContractConfig + Period ─────────────────┤
                                                        ▼
                                          buildRentInput   (lọc kho, gộp mã, tồn đầu kỳ, phiếu trong kỳ)
                                                        ▼
                                          calculateRent    (hàm thuần: SL × ngày × đơn giá)
                                                        ▼
                                          RentResult ──exportRentXlsx──▶ .xlsx theo mẫu BB đối chiếu giá trị
```

| File | Vai trò |
|---|---|
| `ledger-dates.ts` | **Ngày tính của phiếu (A7, A2, migration 0048):** đổi `date` của phiếu thành ngày chứng từ (`date_basis = 'document'`, mọi bản tính mới) hoặc ngày sửa tay (`billing_voucher_overrides`) **trước** khi vào engine; cảnh báo hai ngày lệch quá 14 ngày; ghi "HT dd/mm" / "sửa tay" lên dòng. `computeRentWithDates` dùng chung cho màn tính, báo cáo, cảnh báo (chỉ ngày chứng từ, không áp sửa tay) và `billing-verify-recalc` (tính lại theo `date_basis` + `voucher_overrides` đã lưu; bản cũ là `'posting'`). Màn tính lấy thêm file tháng liền sau kỳ (`pickMonthFilesWithLag`), thiếu thì cảnh báo vàng. |
| `day-rules.ts` | **Cách tính ngày theo hợp đồng (A3, cột `count_delivery_day` / `count_return_day` của 0048, dùng được ở client):** mặc định tính ngày giao, không tính ngày trả (= cách tính cũ, Việt Panel không đổi). Bỏ "Tính ngày giao" thì phiếu giao tính từ hôm sau; bật "Tính ngày trả" thì phiếu trả trừ từ hôm sau. `ledger-dates.ts` dời ngày phiếu của kho hợp đồng trước engine (phiếu sửa tay thì không dời); phiếu đúng ngày cuối kỳ sang kỳ sau, kèm cảnh báo. Bản tính lưu cách tính đã dùng; đổi trên hợp đồng chỉ ảnh hưởng bản tính mới (form cảnh báo nếu đã có bản xác nhận). Dòng ghi "(không tính ngày giao)" / "(tính cả ngày trả)" + "Phiếu dd/mm"; HSTT ghi ngày trên phiếu ở cột K (`lineNote`). |
| `voucher-overrides.ts` | Quy tắc Sửa ngày (dùng được ở client): phiếu trả "tính đến hết X" lưu ngày X+1; ngày phải trong kỳ của bản tính; khóa khi ngày rơi vào kỳ đã xác nhận (trigger 0048 chặn thêm ở DB). Action `saveVoucherDate` / `deleteVoucherDate` lưu rồi tính lại thành bản nháp mới; ghi chú in ở cột K HSTT. |
| `misa-parser.ts` | Đọc file MISA 13 hoặc 16 cột, tìm cột theo header, kiểm tra tồn cộng dồn. `normalizeCode` gộp dấu cách thừa trong mã kho/mã hàng (MISA có `"INTECH  - 1"`). |
| `merge-ledgers.ts` | Ghép các file tháng liên tiếp (ví dụ T8 + T9 để tính kỳ 26/08–25/09). |
| `engine.ts` | `buildRentInput` (MISA → đầu vào) và `calculateRent` (hàm thuần). |
| `dates.ts` | Ngày dạng chuỗi ISO, không phụ thuộc múi giờ. `billingPeriod("2026-08")` = 26/07–25/08. |
| `export-xlsx.ts` | Xuất mục "I. Thiết bị vật tư" theo cột của HSTT hiện tại. |
| `contracts/vietpanel-senci.ts` | Hợp đồng mẫu (seed 0029, dữ liệu test). |
| `contract-config.ts` | Hàng DB → `ContractConfig`, tách/kiểm tra danh sách mã (dùng được ở client). |
| `ledger-checks.ts` | `findUnknownCodes`, `warningsForWarehouse` (server, vì import parser/exceljs). |
| `calc-checks.ts` | **A5:** `contractChecks` = `buildAlerts` của trung tâm cảnh báo cho 1 hợp đồng (theo ngày chứng từ, không áp sửa tay), lọc kho của hợp đồng. Nhóm/đếm cho giao diện: `groupCalcChecks`, `attentionCount` (`alert-list.ts`, client-safe). `billing-verify-recalc` không so `checks` (phụ thuộc danh mục MISA lúc tính). |
| `periods.ts`, `amounts.ts` | Kỳ/tháng, gợi ý file phủ kỳ; làm tròn 4 số lẻ, phát hiện số lượng lẻ. |
| `server.ts`, `queries.ts` | Đọc file từ Storage, nạp hợp đồng/hợp đồng giả định, truy vấn dùng chung (server-only). |
| `compare.ts` | Tính mọi hợp đồng giả định cho trang đối chiếu. |
| `demo-seed.ts`, `seed/gia-dinh-excel-contracts.json` | Dữ liệu giả định (đơn giá Excel) → hàng DB. |

**Không sửa logic** `engine.ts`, `misa-parser.ts`, `dates.ts`, `merge-ledgers.ts` nếu chưa hỏi chủ dự án. Bản cập nhật của module được so sánh từng file rồi mới chép đè.

## Hồ sơ thanh toán (HSTT, GĐ3)

Kế hoạch và khảo sát file làm tay: `docs/hstt/hstt-export-plan.md` (mục 8 "Đã biết", mục 9 "Việc còn nợ").

**Luồng:** tính tiền (kỳ 26 → 25) → nhập **Dữ liệu kỳ** trên trang bản tính → **xác nhận** → **Tải HSTT (4 biểu)**.

- **Dữ liệu kỳ** (bảng `billing_period_*`, theo hợp đồng + ngày đầu kỳ, dùng chung cho mọi bản tính của kỳ): số chuyến G, lũy kế F, "Tính ngay"/"Tính cuối kỳ" từng loại xe; giảm trừ sau thuế; Bên A đã thanh toán; nợ đầu kỳ (tự tính, có thể ghi đè). Tổng xem trước ngay trên trang: trước thuế, VAT, sau thuế, nợ cuối kỳ, bằng chữ.
- **Khóa:** kỳ đã có bản tính **xác nhận** thì không sửa được dữ liệu kỳ (`periodEditBlock` trong `savePeriodInputs`, kiểm từ DB trước mọi lệnh ghi; test `hstt-lock.test.ts`). Muốn sửa: admin hủy xác nhận. Chỉ xem: xem và tải HSTT, không sửa gì.
- **Nợ đầu kỳ** (`openingDebtFor` / `openingDebtInfo`): các tháng **≤ `opening_debt_month`** của hợp đồng là tháng làm tay → bản tính của các tháng đó (kể cả đã xác nhận) bị bỏ qua và **không tải được HSTT** ("Kỳ … đã làm HSTT bằng tay"). Kỳ đầu tiên sau đó lấy `opening_debt`; các kỳ sau lấy nợ cuối của kỳ trước **đã xác nhận** (thiếu kỳ nào thì báo kỳ đó). Ghi đè nợ đầu kỳ ở một kỳ thì chuỗi bắt đầu lại từ số ghi đè.
- **Tải HSTT** chỉ khi: bản tính đã xác nhận, theo kỳ, không phải hợp đồng giả định, đủ Bên A/Bên B/ngày ký/số HĐ/dự án, tính được nợ đầu kỳ. Thiếu thì trang và route (`/api/billing/calculations/[id]/hstt`, 409) liệt kê từng thứ thiếu, không sinh file.
- **Hai luồng, chọn ở header trang bản tính** (`debt-flow-menu.tsx`, chỉ giữ trên URL `?bien_ban=dccn`; mỗi lần mở trang mặc định là XNCN):
  - **Xác nhận công nợ (mặc định)** – `xncn-period-form.tsx`: vận chuyển, giảm trừ, **số + ngày hóa đơn** của kỳ, **từng lần thanh toán** (ngày, nội dung, số tiền; bảng `billing_period_payments`, migration 0046), công nợ chuyển sang (ghi đè được), và bảng **xem trước biên bản** cập nhật ngay. `paid_in_period` = tổng các lần thanh toán (`periodPaid` trong `hstt-data.ts`), nên chuỗi nợ đầu kỳ giữ nguyên cách tính.
  - **Đối chiếu công nợ (luồng cũ)** – `period-inputs-form.tsx`: như trước (1 ô đã thanh toán). Kỳ đã có các lần thanh toán thì ô này chỉ hiển thị tổng, không sửa (sửa ở luồng XNCN). Hai form dùng chung `period-sections.tsx`.
  - Route tải nhận `?bien_ban=xncn|dccn` (mặc định xncn), `buildHstt(..., { debtForm })` bỏ sheet còn lại (mẫu thiếu biểu được chọn → 409, trang báo trước).
- **XNCN** (`hstt-ledger.ts`, `xncnLedger`): đặt cọc (`billing_contract_advances`, có ngày); phát sinh tăng = nợ chuyển sang (số dư tháng làm tay hoặc nợ đầu kỳ ghi đè, theo `debtChain`) + tiền thuê sau thuế từng kỳ đã xác nhận (có hóa đơn thì "Giá trị cho thuê theo hóa đơn số …" + ngày) + kỳ đang tải; phát sinh giảm = từng lần thanh toán (kỳ cũ không có dòng: 1 dòng tổng); còn lại = tăng − giảm, phải bằng nợ cuối kỳ ĐCCN (lệch thì không sinh file). Sheet của biên bản này tên **DCCN** (giống file làm tay; khác sheet **ĐCCN** của biên bản đối chiếu), vai trò ô Z1 vẫn là `sheet:xncn`; mẫu chuẩn sinh bằng `scripts/make-hstt-xncn-sheet.mts`.
- **Lịch sử công nợ trước khi dùng web** (migration 0047, bảng `billing_debt_history`): khối cuối tab HSTT của hợp đồng (`debt-history-editor.tsx`, action `saveDebtHistory`). Nhập từng hóa đơn (ngày, số HĐ, số tiền) và từng lần thanh toán (ngày, nội dung, số tiền) của các tháng làm tay; dán được 3 cột Ngày tháng | Nội dung | Số tiền từ biên bản tay (`debt-history-paste.ts`). Chỉ lưu được khi Σ hóa đơn − Σ thanh toán = `opening_debt`, nên chuỗi nợ và các kỳ đã xác nhận không đổi số. Có lịch sử thì XNCN in từng dòng thay cho dòng "Công nợ đến hết tháng …" (`DebtHistory.baseLines`); nếu sau đó `opening_debt` bị sửa mà lịch sử không còn khớp thì lịch sử bị bỏ qua và tải XNCN bị từ chối (409) tới khi sửa lại. Backup: `supabase/revert/backup-billing-debt-history.sql`.
- **Sinh file** (`hstt-export.ts`): điền `docs/hstt/hstt-template.xlsx` (đi kèm bundle qua `outputFileTracingIncludes` trong `next.config.ts`): nhân bản dòng theo cột Z, dựng lại merge, công thức kèm giá trị tính sẵn + `fullCalcOnLoad`, vùng in đúng khối, chiều cao dòng theo số dòng chữ. Tên file `HSTT T09.2026 - Việt Panel - TP.xlsx`.
- **Bản theo khoảng ngày (A4):** bản tính theo khoảng ngày (`period_month` null, chưa hủy, không cần xác nhận) tải được HSTT gồm ĐNTT + Giá trị + Khối lượng, **không có biên bản công nợ**, không vận chuyển/giảm trừ (không lấy dữ liệu kỳ, kể cả khi ngày đầu trùng ngày đầu kỳ) và **không vào chuỗi công nợ**. "Tháng {{thang}}" thành "Từ ngày … đến ngày …"; dòng "Bản theo khoảng ngày, không thay cho HSTT kỳ" ghi dưới tiêu đề mỗi biểu (`addRangeNote`, không có dòng trống thì ghi lên header trang). Tên file `HSTT 01.09.2026-15.09.2026 - … - TP.xlsx`. Nhật ký `billing_hstt_exports` loại `range` (migration 0049); lượt tải theo kỳ ghi y như trước 0049.

| File | Vai trò |
|---|---|
| `number-to-words.ts` | Số tiền bằng chữ theo văn phong HSTT. |
| `hstt-totals.ts` | Vận chuyển, VAT (`ROUND` như Excel), giảm trừ, nợ cuối kỳ, chuỗi nợ đầu kỳ. |
| `hstt-data.ts` | Quy tắc khóa, nguồn nợ đầu kỳ, dòng vận chuyển in ra, danh sách còn thiếu (client-safe). |
| `hstt-server.ts` | Nạp toàn bộ dữ liệu HSTT của một bản tính qua RLS (trang + route). |
| `hstt-export.ts`, `hstt-text.ts` | Điền file mẫu; câu "Căn cứ…" và tên file. |
| `app/actions/billing-hstt.ts` | Action: công ty, khách hàng, tab HSTT hợp đồng, dữ liệu kỳ. |

### Nhập / xuất hợp đồng bằng Excel

Trang `/billing/contracts/import` (kế toán + admin), nút **Nhập Excel** / **Xuất Excel** ở danh sách hợp đồng, **Xuất Excel hợp đồng này** ở trang hợp đồng (cả Chỉ xem).
- **Một file cho cả hợp đồng**, mỗi sheet một loại dữ liệu, dòng nào cũng có Mã kho (`lib/billing/contract-sheet.ts`): `HOP_DONG` (thông tin hợp đồng + tab HSTT, Bên A tìm theo mã hoặc MST đối tác), `VAN_CHUYEN`, `TAM_UNG`, `LICH_SU_CONG_NO`, `DON_GIA` (bố cục file giá, không có cột Tên kho / Số HĐ / Khách hàng).
- **Quy tắc:** sheet / cột vắng = giữ; ô trống = xóa, trừ các ô không thể trống (Có/Không, ngày đầu kỳ, VAT, khách hàng, công trình, loại HĐ) = giữ. Mã kho có trong một sheet danh sách thì danh sách đó được thay toàn bộ (dòng chỉ có Mã kho = xóa hết). Mã kho chưa có hợp đồng thì tạo mới. Xe đã dùng trong kỳ thì chuyển sang không dùng thay vì xóa. Lịch sử công nợ phải khớp nợ đầu kỳ.
- **Code:** `contract-import.ts` (đọc + đối chiếu + payload, test `contract-import.test.ts`), `contract-export.ts` (xuất / file mẫu, cùng bố cục), `contract-import-server.ts` (đọc trạng thái hiện tại), actions `app/actions/billing-contract-import.ts` (xem trước → xác nhận; xác nhận đọc lại file, so dấu vân tay với bản xem trước), route `/api/billing/contracts/{template,export}`.
- **Ghi một lần:** RPC `billing_import_contracts` (**0058**, đã duyệt 15/12/2026, cần 0050): kiểm tra dữ liệu không đổi kể từ lúc xem trước (`updated_at`, số dòng), ghi hợp đồng, HSTT, danh sách, rồi gọi `billing_import_price_lines` trong cùng transaction. Lỗi ở đâu cũng không ghi gì. Chưa apply 0058 thì xem trước và xuất chạy được, bấm Xác nhận báo lỗi.

### Mẫu HSTT riêng cho khách (GĐ4)

Hướng dẫn cho kế toán: `docs/hstt/cach-tu-lam-mau.md`. Admin tải mẫu `.xlsx` riêng lên `/billing/templates`, kế toán/admin gán mẫu cho hợp đồng ở tab HSTT; nút **Tải HSTT** dùng phiên bản mới nhất của mẫu đã gán, không gán thì dùng mẫu chuẩn.

- **Quy ước mẫu** (`hstt-placeholders.ts`): ô **Z1** khai báo vai trò sheet (`sheet:dntt|dccn|xncn|gia-tri|khoi-luong`, `sheet:huong-dan` bị bỏ khi xuất); engine tìm biểu theo Z1, mẫu có thể chỉ có một số biểu, sheet không có Z1 giữ nguyên. Dấu dòng ở cột Z phải liền nhau, đúng thứ tự. Cột dữ liệu bảng thiết bị cố định (A–K), mục II Vận chuyển bắt buộc.
- **Mẫu của khách (A6, P1 + P2, thiết kế `docs/thiet-ke-a6-mau-khach.md`):** cột tự chọn `{{tb.*}}` / `{{vc.*}}` trên các dòng mẫu của bảng (`columnMap` trong `hstt-template.ts`, `mappedTablePlan` trong `hstt-export.ts`; bảng không có thì giữ cột A–K, mẫu chuẩn không đổi); vai trò `sheet:chung` (nhiều sheet, chỉ điền placeholder); placeholder số kỳ và lũy kế (`{{ky.so}}`, `{{lk.*}}`, `{{ky_nay.*}}`, `{{dat_coc.tong}}`, `{{khau_tru.tong}}`) tính bằng `cumulativeFor` (`hstt-totals.ts`) từ hóa đơn làm tay (`billing_debt_history`) + các tháng đã xác nhận (`confirmedValues`); thiếu tháng thì route tải trả 409 (`HsttCumulativeMissingError`). Test: `hstt-customer-template.test.ts`.
- **Kiểm tra** (`validateTemplate` trong `hstt-template.ts`): lỗi chặn lưu (placeholder lạ, ô số ghép chữ, thiếu/trùng/hở dấu dòng, trùng vai trò, công thức/liên kết ra file ngoài, macro, > 2MB, biểu đồ, hình vẽ, ảnh trong Header/Footer); cảnh báo vẫn lưu được. Câu thông báo: `HsttTemplates.issue.<code>` (test `hstt-template-issues.test.ts`).
- **Tải file thử**: `POST /api/billing/hstt-templates/preview` (admin) sinh HSTT từ file đang tải lên bằng dữ liệu T09/2026 Việt Panel (`__fixtures__/hstt-t09-2026-vietpanel.json`, 800.796.900đ), không lưu gì.
- **Mẫu chuẩn để chỉnh**: `GET /api/billing/hstt-templates/standard` (`buildEditableTemplate`: hiện cột Z + sheet `HUONG_DAN`).
- **Truy vết**: mỗi lần tải HSTT ghi `billing_hstt_exports` (mẫu + phiên bản hoặc mẫu chuẩn, sha256 file mẫu, số tiền, người tải); không ghi được log thì không trả file.
- Thử nhanh một file mẫu không cần DB: `npx tsx scripts/hstt-check-template.mts <mau.xlsx> --out=thu.xlsx`.

| File | Vai trò |
|---|---|
| `hstt-placeholders.ts` | Vai trò sheet, dấu dòng, danh sách placeholder (client-safe). |
| `hstt-template.ts` | `validateTemplate`, `inspectWorkbook` (dùng chung với engine), `buildEditableTemplate`. |
| `hstt-template-issues.ts` | Hiển thị báo cáo kiểm tra (client-safe). |
| `hstt-templates-server.ts` | Mẫu của hợp đồng, đọc file từ bucket `billing-templates`, mẫu chuẩn, dữ liệu file thử. |
| `app/actions/billing-hstt-templates.ts` | Kiểm tra, lưu, dùng lại phiên bản, ngừng/dùng lại, xóa (admin); gán mẫu (kế toán + admin). |

**Thêm một hợp đồng mới cho HSTT:**
1. **Đối tác** (`/partners`) → thêm hoặc nhập Excel đối tác làm Bên A (tên in hoa, tên viết thường dùng trong câu "Căn cứ", tên rút gọn cho tên file, MST, TK, đại diện).
2. Hợp đồng → **tab HSTT**: chọn Bên A, loại HĐ, ngày ký, tên + địa chỉ dự án (số HĐ sửa ở tab Chung), VAT; kiểm tra câu "Căn cứ" xem trước (sửa tay nếu cần).
3. **Nợ ban đầu** = nợ cuối kỳ của tháng cuối cùng làm tay + tháng đó. Các tháng đến hết tháng đó không xuất HSTT trên web.
4. Bảng giá vận chuyển (mỗi loại xe một dòng; xe đã dùng ở kỳ nào thì chỉ "Ngừng dùng", không xóa) và các khoản tạm ứng + ghi chú.
5. Tháng web đầu tiên: tính → nhập dữ liệu kỳ → xác nhận → tải HSTT, so với bản tay một kỳ trước khi gửi khách.

## Nguyên tắc an toàn (đừng bỏ)

- **Dừng hẳn, không tính tiếp** khi: file không phủ trọn kỳ, **không tìm thấy kho** của hợp đồng trong file, hoặc hợp đồng chưa có dòng đơn giá nào. Thông báo lỗi của engine hiện nguyên văn trên giao diện. Tính thiếu tiền một cách âm thầm còn tệ hơn báo lỗi.
- **Mã chưa có đơn giá thì tính 0đ, không dừng** (chủ dự án chốt 26/12/2026: kế toán thêm giá sau). `withUnpricedCodes` (`lib/billing/ledger-checks.ts`) đưa các mã này cho engine như mã giá 0; engine không đổi. Không được im lặng: khung vàng liệt kê mã trước khi tính và trên trang bản tính (`result.unpricedCodes`), một dòng trong `warnings` (có trong file Excel, đếm vào câu hỏi lúc xác nhận), và mục "Thiếu đơn giá" ở `/billing/alerts`. Hệ thống không tự ghi dòng giá 0 vào bảng giá, vì dòng giá 0 nghĩa là "cố ý không tính tiền". Có giá rồi thì tính lại; bản đã xác nhận phải hủy xác nhận trước.
- Đơn giá là **số nguyên VND**. Thành tiền có thể **lẻ** khi số lượng lẻ (engine thêm cảnh báo). Tổng tiền lưu ở `numeric(20,4)`, làm tròn 4 số lẻ khi lưu để bỏ sai số số thực, **không làm tròn đến đồng**. Hiển thị và Excel: số nguyên như cũ (`1.055.061.425đ`), chỉ hiện phần lẻ khi có (`-665.017,5đ`).
- Mỗi dòng kết quả có `explain` và `ref` (số chứng từ) để kế toán đối chiếu.
- `warnings` luôn hiển thị: tồn âm, phiếu thuộc kỳ trước, tồn trong file lệch tồn cộng dồn, số lượng lẻ…
- Bản tính lưu kèm `contract_snapshot` (cấu hình hợp đồng lúc tính): sửa giá sau này không đổi lịch sử, file Excel luôn khớp số đã tính.

## Database và deploy

Migration (tạo file mới, không sửa file cũ):

| File | Nội dung |
|---|---|
| `0026_accountant_role_enum.sql` | Role `accountant` (file riêng vì quy tắc enum của Postgres). |
| `0027_billing.sql` | Bảng `billing_*`, `private.is_billing_user()`, trigger vòng đời, bucket Storage **`billing`** (private, 10MB, chỉ .xlsx, không có storage policy: đọc/ghi qua server sau khi kiểm quyền). |
| `0028_billing_rls.sql` | RLS. |
| `0029_billing_seed_vietpanel.sql` | Seed hợp đồng Việt Panel/Senci. |
| `0030_billing_save_contract_config.sql` | RPC lưu đơn giá + mã loại trừ trong 1 transaction. |
| `0031_billing_custom_range.sql` | Tính theo khoảng ngày (`period_month` null, không xác nhận được). |
| `0032_billing_demo_and_decimal.sql` | `is_demo`, unique (`misa_kho`, `is_demo`), `total_amount numeric(20,4)`, trigger chặn xác nhận hợp đồng giả định. |
| `0033`–`0037` | GĐ1: role "Chỉ xem", file MISA theo tháng, bảng giá phẳng, cutover (xem `docs/billing-gd1-trien-khai.md`). |
| `0038_billing_hstt.sql` | GĐ3, chỉ thêm bảng: `company_profile` (Bên B, 1 dòng, chỉ admin sửa), `billing_customers` (Bên A), `billing_contract_hstt` (1:1 hợp đồng, bảng phụ để không đổi `billing_contracts`), `billing_transport_prices`, `billing_contract_advances`, `billing_period_inputs` / `_transport` / `_deductions`. RLS: đọc `is_billing_viewer`, ghi `is_billing_user`. Quay lại: `supabase/revert/0038_billing_hstt.revert.sql`. |
| `0044_billing_period_lock.sql` | Khóa dữ liệu kỳ HSTT ở DB khi kỳ đã có bản tính xác nhận (trước đó chỉ khóa ở server action). |
| `0045_billing_calc_integrity.sql` | DB không tin số tiền được gửi lên khi xác nhận: chặn sửa `total_amount` / `result` / `contract_snapshot` của bản nháp qua API. |
| `0046_billing_period_payments.sql` | Biên bản xác nhận công nợ: số / ngày hóa đơn của kỳ, bảng `billing_period_payments` (từng lần thanh toán; `paid_in_period` = tổng). |
| `0047_billing_debt_history.sql` | `billing_debt_history`: hóa đơn và thanh toán trước khi dùng web, nhập ở tab HSTT hợp đồng. |
| `0048_billing_voucher_dates.sql` | A7 + A2 + A3: `date_basis` + `voucher_overrides` trên bản tính, bảng `billing_voucher_overrides` (trigger khóa kỳ đã xác nhận), `count_delivery_day` / `count_return_day` trên hợp đồng và bản tính. Quy tắc: `docs/billing-rules.md` mục 7a. |
| `0049_billing_hstt_range_exports.sql` | A4: `billing_hstt_exports.kind` (`period` / `range`) + `period_from` / `period_to`; tháng và nợ cuối kỳ để trống với `range`. |
| `0050_partners.sql` | B2–B4: `clients` thành danh mục đối tác (thêm cột Bên A, vai trò KH/NCC, quan hệ), Bên A chuyển sang `billing_contract_hstt.client_id`, `billing_customers` khóa ghi (giữ `client_id` = đối tác đã chuyển sang), kế toán sửa được đối tác/dự án, `projects.address`, `billing_contracts.project_id`, RPC `partners_import`. Kiểm tra: `supabase/revert/check-partners-migration.sql`; backup: `backup-partners.sql`; quay lại: `0050_partners.revert.sql`. |
| `0039_billing_hstt_seed_vietpanel.sql` | Seed TP + Việt Panel từ HSTT T08/2026 (nợ ban đầu 2.906.447.532 cuối 08/2026). |
| `0041_billing_hstt_templates.sql` | GĐ4, chỉ thêm: `billing_hstt_templates`, `billing_hstt_template_versions` (không sửa; bản đang dùng = số phiên bản lớn nhất; `reused_from` cho "Dùng lại phiên bản này"), `billing_contract_hstt_templates` (bảng phụ, không có dòng = mẫu chuẩn), `billing_hstt_exports` (log tải HSTT, giữ lại khi xóa hợp đồng), RPC `billing_add_hstt_template_version`, bucket **`billing-templates`** (private, 2MB). RLS: đọc Chỉ xem; quản lý mẫu: admin; gán: kế toán + admin. Quay lại: `supabase/revert/0041_billing_hstt_templates.revert.sql`. |
| `0040_billing_period_presets.sql` | GĐ2, chỉ thêm bảng: `billing_period_presets` (seed "26→25 (1 tháng)", "Tháng dương lịch"; ghi: chỉ admin) + bảng phụ `billing_contract_period_presets` (mẫu mặc định của hợp đồng; ghi: admin + kế toán; `on delete restrict`: mẫu đang được hợp đồng dùng thì không xóa được, chỉ "Ngừng dùng"). Bản tính không thêm cột: `upload_ids` đã trỏ đúng phiên bản file tháng. Quay lại: `supabase/revert/0040_billing_period_presets.revert.sql`. |
| `0057_billing_contract_quantities.sql` | A6 P3/P4 (đã duyệt 16/12/2026, apply production 22/12/2026): bảng `billing_contract_quantities` (số lượng theo hợp đồng / phụ lục), `billing_hand_periods` (điều chỉnh của kỳ làm tay: ngày không tính, số chuyến), cột `billing_contract_hstt.contract_rent_days`. Chỉ thêm. Revert: `supabase/revert/0057_billing_contract_quantities.revert.sql`. |
| `0058_billing_contract_import.sql` | Nhập hợp đồng bằng Excel: chỉ thêm hàm `billing_import_contracts` (ghi hợp đồng + HSTT + vận chuyển + tạm ứng + lịch sử công nợ + đơn giá trong một transaction). Cần 0050. |

Không cần biến môi trường mới: dùng `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` sẵn có. `exceljs` chạy ở runtime Node (server action, route `/api/billing/calculations/[id]/xlsx`).

> ⚠ **`.env.local` hiện trỏ tới project PRODUCTION `surnokungqebqzzlyrsz`**. `npm run dev` trên localhost ghi thẳng vào dữ liệu thật; các script seed cũng vậy. Thử thao tác ghi thì dùng database dev + dev-internal.ringlocktp.vn (E0, `docs/moi-truong-dev.md`).

`supabase/revert/0032_billing_demo_and_decimal.revert.sql` là bản revert **chỉ để dự phòng**, không phải migration (nằm ngoài `migrations/` để `db push` không chạy). **Không chạy** khi chỉ muốn dọn dữ liệu giả định: code hiện tại cần schema của 0032. `supabase/revert/check-real-contracts.sql` in số lượng + MD5 của hợp đồng thật để so trước/sau khi seed hoặc dọn.

## Dữ liệu giả định (đối chiếu với tool Excel)

`lib/billing/seed/gia-dinh-excel-contracts.json`: 209 "hợp đồng", mỗi kho MISA một hợp đồng, mỗi mã hàng một dòng, **đơn giá GIẢ ĐỊNH** lấy từ sheet DATA ĐƠN GIÁ của tool Excel (7 tổ hợp Excel không có giá → 0đ). Chỉ để so hai hệ thống, **không dùng để lập HSTT**.

- Tách biệt với dữ liệu thật: cờ `is_demo`, tên có tiền tố **"[GIẢ ĐỊNH] "**, chỉ hiện khi bật công tắc **"Hiện dữ liệu giả định"** ở sidebar (cookie, chỉ là tùy chọn hiển thị), băng đỏ trên trang hợp đồng/kết quả, **không xác nhận được** (action + trigger DB).
- Seed / xóa (bắt buộc `--project` trùng với URL đang cấu hình, để không chạy nhầm database; trên project thật phải thêm cờ `--production`):

```bash
npm run seed:gia-dinh -- --project=<project-ref>       # upsert 209 hợp đồng, thay toàn bộ dòng giá
npm run seed:gia-dinh:xoa -- --project=<project-ref>   # xóa mọi bản tính + hợp đồng giả định
npx supabase db query --linked -f supabase/revert/check-real-contracts.sql   # kiểm tra hợp đồng thật không đổi
```

- Mã hợp đồng giả định được chuyển về dạng không dấu (`gia-dinh-319-5`); ĐVT rỗng trong Excel được điền "—" (chỉ để hiển thị).

**Trang `/billing/compare` (chỉ admin):** chọn file MISA đã tải + khoảng ngày → tính toàn bộ hợp đồng giả định → bảng tiền thuê theo kho, sắp giảm dần, dòng **"Tổng các kho có tiền > 0"** để so với sheet "BÁO CÁO TIỀN THUÊ". Không lưu gì, không áp ngày miễn tính (Excel không có). Kho bị engine từ chối nằm cuối bảng kèm thông báo lỗi.

## Test

```bash
npm test          # toàn repo; lib/billing có ~60 test
npx tsc --noEmit
```

- `engine.golden.test.ts`: tái tạo **9 kỳ HSTT thật** của Việt Panel, khớp từng dòng và từng đồng.
- `misa-e2e.test.ts`: 2 file MISA thật (13 và 16 cột), dựng lại kỳ 06/2026 (1.045.798.558đ), các trường hợp phải dừng (kể cả "Không tìm thấy kho", mã kho 2 dấu cách).
- `merge-ledgers.test.ts`: tách một file làm hai rồi ghép lại, kết quả giống hệt.
- `excel-parity.test.ts`: chạy engine cho mọi kho với đơn giá giả định, khớp **100% tổ hợp kho–mã** với số tool Excel (01–30/06 và 01–15/06); VIETPANEL-01 tháng 6 = 1.055.061.425đ.
- `compare.test.ts`: tổng theo kho của trang đối chiếu khớp Excel.
- `seed.test.ts`, `demo-seed.test.ts`: seed Việt Panel (0029) và seed giả định khớp dữ liệu nguồn, qua được validation của app.
- `export-xlsx.test.ts`, `amounts.test.ts`: định dạng số nguyên/số lẻ, làm tròn 4 số lẻ.
- `number-to-words.test.ts` (18 ca thật), `hstt-totals.test.ts`, `hstt-data.test.ts`, `hstt-lock.test.ts`.
- `hstt-export.test.ts`: **golden HSTT T08/2026** so từng ô (giá trị, merge, font, viền, định dạng số, độ rộng cột) với khối T08 của `docs/hstt/hstt-t08-2026-vietpanel.xlsx`.

**Thêm một hợp đồng thật:** lấy 1–2 HSTT đã gửi khách, tạo fixture giống `vietpanel-senci-golden.json`, viết test tương tự để chắc engine ra đúng từng đồng.

## Chạy thử không cần giao diện

```bash
npx tsx scripts/billing-preview.mts <file-misa.xlsx> 2026-09 ra-file.xlsx
```

## Tải file từ MISA

Mở **Sổ chi tiết vật tư hàng hóa**, chọn Kho `<<Tất cả>>`, kỳ **trọn 1 tháng** (01 → cuối tháng), rồi upload ở `/billing/uploads`. Mỗi tháng có 1 bản đang dùng; tải lại tháng đó thì tạo phiên bản mới. Khi tính, hệ thống tự lấy các tháng phủ kỳ (kỳ 26/07–25/08 cần file tháng 7 và tháng 8) và ghép bằng `mergeLedgers`.

Cả bản 13 cột lẫn 16 cột (có cột Giá trị) đều đọc được.

## Kho công ty (trung tâm cảnh báo)

Kho của TP hoặc kho TP đi thuê, không phải dự án của khách: tồn âm được tách nhóm riêng, không bị báo "chưa có hợp đồng". **Chỉ nhận diện theo danh sách** `COMPANY_WAREHOUSE_RULES` trong `lib/billing/company-warehouses.ts` (so mã kho sau `normalizeCode`, không phân biệt hoa thường), không đoán theo tên kho. Sửa danh sách thì sửa cả bảng này và `company-warehouses.test.ts`.

| Quy tắc | Giá trị | Ý nghĩa |
|---|---|---|
| trùng mã | `TP/PHÚ THỌ` | Kho tổng TP (Phú Thọ) |
| trùng mã | `TP/ĐAN PHƯỢNG` | Kho tổng TP (Đan Phượng) |
| trùng mã | `KHO068` | Kho CCDC văn phòng |
| mã kết thúc bằng | `dithue` | Kho đi thuê (`TEC-dithue`, `HÀ MINH dithue`, `Vinagroup-dithue`, `ZUHANG-dithue`) |
| mã bắt đầu bằng | `NCC ` | Kho nhà cung cấp (`NCC LINH CƯỜNG`) |

Kho `…chothue` (ZUHANG-chothue, HÀ MINH chothue…) là kho cho khách thuê, **không** phải kho công ty.

**Chờ kế toán xác nhận** (hiện đang coi là kho dự án, chưa có trong danh sách): `Đức Hòa`, `HOAN MẠNH`, `THĂNG LONG`, `GAO`.

## Chưa làm (theo thứ tự ưu tiên)

1. Ngày Tết chính xác từ kế toán (giao diện nhập ngày miễn tính đã có).
2. HSTT: lưu dữ liệu kỳ trong 1 transaction + khóa ở DB (migration số trống tiếp theo, xem plan mục 9); xuất file cộng dồn nhiều tháng.
3. Phiếu bị sót của kỳ đã chốt: cần cơ chế "dòng điều chỉnh" nhập tay. Engine đã tính đúng số ngày nếu truyền phiếu có ngày trước kỳ.
4. Báo cáo tiền thuê: **nhóm dự án đã lưu** (plan mục 4) – bỏ qua ở GĐ2, cần bảng DB mới.
5. Kho công ty: hiện là danh sách trong code (`lib/billing/company-warehouses.ts`); nếu cần admin tự sửa trên web thì phải có bảng DB + trang quản lý.
