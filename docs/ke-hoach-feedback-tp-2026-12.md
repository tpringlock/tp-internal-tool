# Kế hoạch theo góp ý buổi họp tháng 12/2026

Nguồn: ghi chú và transcript buổi họp góp ý TP Internal Tool, tổng kết ngày 04/12/2026.

**Định hướng chung:** Trước mắt dồn sức cho tính bill, để kế toán test được bill tháng 11 với vài dự án thật và so với số đã chốt với khách. Sau đó nối quản lý tài liệu với tính bill. Kho, ngân hàng và công nợ là phần dài hơi, làm sau. Cập nhật lớn 2 tuần một lần.

## Danh sách việc

| Mã | Việc | Đợt |
|---|---|---|
| A1 | Nạp dữ liệu để test bill T11 cho vài khách ngoài Việt Panel | 2 |
| A2 | Sửa tay ngày của từng phiếu trên hệ thống, kèm ghi chú | 1 |
| A3 | Mỗi hợp đồng một cách tính ngày (2 ô tick: tính ngày giao, tính ngày trả) | 1 |
| A4 | Xuất HSTT/biên bản theo khoảng ngày tùy chọn | 1 |
| A5 | Cảnh báo ngay trong màn tính: thiếu đơn giá, tồn âm | 3 |
| A6 | HSTT theo mẫu riêng của khách (đổi phạm vi 14/12, trước là "báo cáo cho nhà cung cấp") | 3 |
| A7 | Tính bill theo **ngày chứng từ** thay vì ngày hạch toán | 1 |
| B1 | File Excel mẫu danh mục khách hàng, công trình, nhà cung cấp | 1 |
| B2 | Nhập khách hàng bằng Excel vào một danh mục dùng chung (Bên A + công ty bên Tài liệu) | 1 |
| B3 | Tách nhà cung cấp riêng, chia nhóm cho thuê / đi thuê / mua bán | 1 |
| B4 | Nối công trình với hợp đồng bill | 1 |
| C1 | Tải lên thêm zip, rar, doc, docx, xls, xlsx, ảnh | 1 |
| C2 | Ba khu Hành chính / Khách hàng / Nhà cung cấp (Hành chính: mọi nhân viên xem, chỉ người được admin cấp quyền mới tải lên) | 1 |
| C3 | Tự tạo folder, folder lồng trong folder | 1 |
| C4 | Share link ngắn, tiêu đề là tên file/folder, có ảnh xem trước, trang share mang nhận diện TP | 1 |
| C5 | Kho tải biên bản giao/nhận lên ngay, nối tài liệu với tính bill | 3 |
| C6 | Chia sẻ nhiều file đã chọn trong một link (bulk sharing) | 1 |
| D1 | Academy chia khóa học theo bộ phận | 3 |
| D2 | Khóa học hướng dẫn dùng phần mềm trên Academy | anh tự làm |
| E0 | Môi trường thử nghiệm riêng (Supabase dev) + trang dev-internal.ringlocktp.vn để test trực tiếp | 1 |
| E1 | Sao lưu tự động hàng ngày về máy của công ty | tầm nhìn |
| E2 | Cloud giữ khoảng 3 năm, dữ liệu cũ hơn chuyển về ổ cứng công ty | tầm nhìn |
| E3 | Máy chủ riêng | tầm nhìn |
| E4 | Máy OCR riêng của công ty: đọc tài liệu sang tính bill, là bước đầu của máy chủ riêng | tầm nhìn |
| E5 | Nâng Supabase lên gói Pro | anh làm, chưa chốt ngày |
| F1 | Hòm thư góp ý, báo lỗi, ticket ngay trên web | 1 |

**Để sau:** báo cáo phải thu, phải trả, ngân hàng, công nợ nhà cung cấp; kết nối ngân hàng; module kho riêng; AI đọc hợp đồng để lấy đơn giá; OCR tài liệu tải lên để đưa dữ liệu sang tính bill (xem mục "Tầm nhìn: OCR" cuối file).

**Đã chốt với anh (04/12/2026):**

- A3 có 2 ô tick theo từng hợp đồng. Mặc định giữ đúng cách tính hiện nay.
- A5: bỏ cảnh báo "vượt số lượng hợp đồng" khỏi kế hoạch. Sẽ hỏi đầy đủ ở buổi demo đợt 2 rồi bổ sung sau nếu cần.
- C2: khu Hành chính cho mọi tài khoản đang hoạt động xem. Chỉ người được admin cấp quyền mới tải file lên và tạo folder; xóa vẫn chỉ admin.
- C4 "đổi tên link" nghĩa là: tiêu đề là tên file/folder, có ảnh xem trước (og:image), link ngắn. Trang share phải cho khách thấy đây là trang của TP: chuyên nghiệp, đúng chủ đề và văn hóa công ty.
- A7 được duyệt đưa vào đợt 1, kể cả phần phải sửa `misa-parser.ts`.
- E1–E3 (sao lưu về máy công ty, máy chủ riêng) chỉ là tầm nhìn, chưa làm trong 3 đợt. Sao lưu tạm cũng chưa cần vì dữ liệu trên hệ thống còn ít; làm khi có máy riêng.
- E0 (môi trường thử nghiệm riêng) đưa vào đợt 1, kèm trang **dev-internal.ringlocktp.vn** dùng database dev để test trực tiếp.
- E5: anh dự kiến nâng Supabase Pro, ghi vào kế hoạch.
- A7: ngày hạch toán khác ngày chứng từ chỉ khi linh hoạt cho khách, bình thường không muộn. Lấy mức lệch tối đa **14 ngày**.
- C4: slogan "Xây giá trị. Dựng niềm tin". Số liệu trên ringlocktp.vn là số thật. Ảnh công trình để chỗ trống, anh thay ảnh thật sau.
- D2: anh tự làm khóa học hướng dẫn trên Academy.
- F1: làm hòm thư góp ý, báo lỗi, tạo ticket trên web.
- Buổi demo sau đợt 1: anh tự lên lịch với giám đốc.
- Sắp lại đợt (04/12/2026): đợt 1 gồm B1, C1+C4, A7+A2, A3, A4, B2, B3, B4, C2, C3, F1 và C6 (mới). A1 chuyển sang đợt 2. E0 giữ ở đợt 1, làm ngay sau B1.
- C6 (mới): chọn nhiều file để share chung một link, giống share folder nhưng chỉ gồm những file được chọn. Chỉ được chọn file trong cùng một đối tác.
- OCR: chạy model local trên **một máy riêng của công ty** (E4), không chạy trên trình duyệt, không gửi cho dịch vụ AI bên ngoài. Máy này là nền tảng cho máy chủ riêng sau này.

---

## Đợt 1: kế hoạch chi tiết

### Thứ tự làm

Đợt 1 giờ khá lớn, em đề xuất chia làm 3 bản cập nhật, mỗi bản khoảng 2 tuần theo nhịp đã nói trong họp:

| Bản | Việc | Vì sao xếp vậy |
|---|---|---|
| 1 | B1, E0, A7 + A2, A3, A4 | B1 đầu tiên để team điền dữ liệu trong lúc em code. E0 ngay sau đó để mọi tính năng có thao tác ghi đều test được trên môi trường thử nghiệm. Sau đó là toàn bộ phần tính bill; A7, A2, A3 dùng chung một hàm đổi ngày phiếu |
| 2 | B2 + B3 + B4, C1 | Danh mục khách hàng, nhà cung cấp, công trình dùng chung cho cả bill lẫn tài liệu, nên phải có trước C2 |
| 3 | C2 + C3, C4 + C6, F1 | Cây folder mới (C2, C3) quyết định share folder hoạt động thế nào, nên C4 và C6 làm ngay sau để không phải làm lại |

### Migration cần có

Số thứ tự tạm, chốt khi viết. Chỉ thêm, không sửa migration cũ. SQL để ở `supabase/drafts/` cho tới khi anh duyệt, kèm file revert.

| Số (tạm) | Việc | Nội dung |
|---|---|---|
| 0048 | A7, A2, A3 | `date_basis` + danh sách sửa ngày trên `billing_rent_calculations`; bảng `billing_voucher_overrides` + RLS; 2 cột cách tính ngày trên `billing_contracts` |
| 0049 | A4 | Đánh dấu bản tính theo khoảng ngày tùy chọn (nếu cần cột mới) |
| 0050 | B2, B3, B4 | Danh mục đối tác dùng chung, vai trò khách hàng / nhà cung cấp, nhóm quan hệ, nối công trình với hợp đồng |
| 0051 | C1 | Mở rộng loại file cho `documents`; thêm email, website, Zalo vào `company_profile` |
| 0052 | C2, C3 | Khu tài liệu, bảng folder dạng cây, quyền tải lên theo khu |
| 0053 | C4, C6 | `short_code` cho link share; bảng share nhiều file |
| 0054 | F1 | Bảng ticket, bình luận, ảnh đính kèm |

Mỗi migration đụng billing: chạy các file backup billing và `check-real-contracts.sql` trước và sau, mốc md5 không được đổi (thêm cột vào `billing_contracts` không làm đổi md5 vì `updated_at` không đổi). Sau đó `billing-verify-recalc` phải ra 0 khác biệt.

**B2–B4 và C2–C3 là hai thay đổi lớn nhất.** Trước khi code mỗi phần, em viết bản thiết kế chi tiết (bảng, quyền, cách chuyển dữ liệu đang có) để anh duyệt riêng.

---

### B1. File mẫu danh mục khách hàng

Script `scripts/make-partner-template.mts` sinh ra file `docs/mau-danh-muc-doi-tac.xlsx`, gồm 4 sheet:

- **Khách hàng:**
  - Mã KH (bắt buộc), Tên in hoa (bắt buộc), Tên thường, Tên rút gọn, MST.
  - Địa chỉ, Điện thoại, Email, Số tài khoản, Ngân hàng.
  - Người đại diện, Chức vụ, Mã khách trên MISA, Ghi chú.
- **Công trình:** Mã KH, Mã công trình, Tên công trình, Địa chỉ, Kho MISA, Ngày bắt đầu thuê, Kỳ chốt (ví dụ 26→25), Trạng thái.
- **Nhà cung cấp:** cột giống sheet Khách hàng, thêm cột "Quan hệ với TP" (Cho TP thuê / TP cho thuê / Mua bán, chọn được nhiều).
- **Hướng dẫn** cách điền.

Các cột này khớp với `billing_customers` (Bên A) và `clients`, để B2, B3 nhập thẳng file vào được.

### E0. Môi trường thử nghiệm riêng + trang dev-internal.ringlocktp.vn

**Hiện trạng:** `.env.local` và Vercel preview đều trỏ vào database thật. Vì vậy mọi lần test đều chỉ được đọc, test thao tác ghi thì chạm dữ liệu thật.

**Mục tiêu:** có trang **https://dev-internal.ringlocktp.vn** chạy bản code mới nhất đang thử, dùng **database dev riêng**. Mọi người vào đó test trực tiếp, kể cả thao tác ghi, mà không ảnh hưởng trang thật `internal.ringlocktp.vn`.

**Nguyên tắc** (đã chốt trước đây trong `UX_AUDIT.md`): không chép dữ liệu thật sang dev, không link CLI vào project thật.

**Cách hoạt động:**

| | Trang thật | Trang dev |
|---|---|---|
| Địa chỉ | internal.ringlocktp.vn | dev-internal.ringlocktp.vn |
| Nhánh code | `main` | `dev` (nhánh mới, chạy lâu dài) |
| Database | Supabase hiện tại (`surnokungqebqzzlyrsz`) | Supabase dev mới |
| Dữ liệu | Thật | Chỉ dữ liệu giả, tên có tiền tố "TEST" |

Luồng làm việc mới: code xong → gộp vào `dev` → tự lên dev-internal → test → gộp vào `main` → lên trang thật.

**Anh làm** (cần tài khoản và quyền quản trị của anh):

1. **Supabase:** tạo project mới, gói Free, ví dụ tên `tp-internal-dev`. Trong phần Auth của project này, đặt Site URL và Redirect URL là `https://dev-internal.ringlocktp.vn`, để email đặt lại mật khẩu trỏ đúng trang dev.
2. **DNS của ringlocktp.vn:** thêm bản ghi CNAME `dev-internal` trỏ về Vercel, theo đúng giá trị Vercel hiển thị khi thêm domain.
3. **Vercel:**
   - Thêm domain `dev-internal.ringlocktp.vn` vào project và gán cho nhánh `dev`.
   - Biến môi trường của bản Preview trỏ vào Supabase dev. Bản Production giữ nguyên.
   - Không đặt khóa MISA cho Preview, để trang dev không kéo dữ liệu thật từ MISA về.
4. Em không đọc hay sửa file `.env`, không giữ khóa.

**Em làm:**

- **Dựng database dev:** script chạy lần lượt toàn bộ migration vào project dev, và chạy lại được từ đầu khi cần.
- **Dữ liệu giả "TEST":** tài khoản theo từng vai trò, đối tác, công trình, hợp đồng, đơn giá, tài liệu.
- **File MISA giả:** script sinh file "Sổ chi tiết vật tư hàng hóa" với mã kho, mã hàng, số liệu bịa, đúng cấu trúc 13/16 cột. Không dùng file mẫu trong `lib/billing/__fixtures__/` vì đó là dữ liệu thật của Việt Panel.
- **Nhận diện trang dev:** dải băng "MÔI TRƯỜNG THỬ NGHIỆM – dữ liệu không có thật" luôn hiện ở đầu trang, favicon khác màu, và chặn Google đánh chỉ mục. Mục đích là không ai nhầm trang dev với trang thật.
- **Chặn chạy nhầm:** các script ghi dữ liệu (`seed-gia-dinh`, `import-clients`, …) từ chối chạy trên project thật nếu không có cờ xác nhận riêng.
- **Hướng dẫn `docs/moi-truong-dev.md`:**
  - cách đặt file env trên máy anh (mặc định trỏ dev);
  - cách dựng lại database dev;
  - luồng `dev` → `main`;
  - cách cấp tài khoản test cho kế toán.

**Cần kiểm tra khi làm:** Vercel có thể bật lớp bảo vệ cho các bản không phải production, chặn người không có tài khoản Vercel. Nếu lớp này chặn cả domain dev, em sẽ báo anh cách mở cho kế toán vào test. Trang dev vẫn có đăng nhập của app như bình thường.

**Sau khi xong:**

- Cập nhật cảnh báo "không có database dev" trong `CLAUDE.md`.
- Chuyển dòng tương ứng ra khỏi mục "Để sau" của `UX_AUDIT.md`.
- Ghi luồng `dev` → `main` vào quy trình làm việc.
- Từ đó mọi tính năng có thao tác ghi đều test trên dev-internal trước khi lên trang thật.

### A7. Tính theo ngày chứng từ

**Hiện trạng:** Parser lấy cột "Ngày hạch toán" ([misa-parser.ts:63](../lib/billing/misa-parser.ts)). File MISA có sẵn cột "Ngày chứng từ" nhưng đang bị bỏ qua. Trong 2 file mẫu của Việt Panel (865 dòng), không dòng nào có hai ngày khác nhau.

**Cách làm:**

- **`misa-parser.ts`** (file lõi, đã được duyệt):
  - Đọc thêm cột "Ngày chứng từ" vào trường mới `docDate` của `LedgerMovement`. Trường `date` vẫn là ngày hạch toán như cũ.
  - File không có cột này thì `docDate` lấy bằng ngày hạch toán, kèm 1 cảnh báo.
  - Không sửa `engine.ts`, `dates.ts`, `merge-ledgers.ts`.
- **File mới `lib/billing/ledger-dates.ts`** (hàm thuần): nhận sổ đã ghép, trả về sổ mới với ngày của mỗi phiếu là:
  - ngày chứng từ;
  - hoặc ngày đã sửa tay, nếu phiếu đó có sửa tay (A2).

  Hàm này cũng liệt kê các phiếu có hai ngày khác nhau, để hiện trên màn tính. Sau này A3 dùng lại đúng chỗ này.
- **Phiếu có hai ngày lệch nhau** (tối đa **14 ngày**, theo anh chốt):
  - MISA xuất sổ theo ngày hạch toán. Ví dụ phiếu có chứng từ ngày 24/11 nhưng hạch toán ngày 03/12 sẽ nằm trong file tháng 12.
  - Kỳ kết thúc ngày 25, cộng 14 ngày là sang tháng sau, nên khi tính, hệ thống lấy thêm **file của tháng ngay sau kỳ** nếu đã có. Chiều ngược lại (chứng từ muộn hơn hạch toán) cũng được xử lý theo cùng cách.
  - Nếu chưa có file tháng sau: hiện cảnh báo vàng "Chưa có file tháng 12, phiếu hạch toán muộn có thể chưa được tính". Cảnh báo này không chặn việc tính.
  - Phiếu nào lệch **quá 14 ngày** thì hiện cảnh báo riêng để kế toán kiểm tra, vì có thể là nhập nhầm ngày.
- **Bản tính lưu thêm `date_basis`:** các bản tính cũ là `posting`, bản tính mới là `document`. Nhờ vậy `billing-verify-recalc` vẫn tính lại đúng được các bản tính cũ.
- **Cảnh báo (`/billing/alerts`) và báo cáo (`/billing/reports`)** dùng cùng hàm này để số liệu khớp nhau.
- **Hiển thị:** cột ngày trên màn tính và HSTT là ngày chứng từ. Phiếu có hai ngày khác nhau thì ghi thêm "HT dd/mm".

**Test:**

- Parser đọc được ngày chứng từ, và xử lý được file thiếu cột này.
- `ledger-dates`: phiếu hạch toán muộn nằm ở file tháng sau; phiếu có chứng từ thuộc kỳ trước thì vào tồn đầu kỳ; phiếu lệch quá 14 ngày có cảnh báo.
- `verify-recalc` ra 0 khác biệt.
- Việt Panel vẫn ra 806.342.923đ và 800.796.900đ.

### A2. Sửa tay ngày từng phiếu

Ví dụ: phiếu trả FQM 18 ngày 25/11, khách xin chỉ tính tiền thuê đến hết ngày 22/11.

- **Bảng `billing_voucher_overrides`:**
  - Cột: hợp đồng, số chứng từ, ngày gốc, ngày tính mới, ghi chú (bắt buộc), người sửa, thời điểm sửa.
  - Mỗi phiếu của mỗi hợp đồng chỉ có 1 dòng.
  - RLS: Chỉ xem được đọc, kế toán và admin được ghi.
- **Trên trang bản tính:** mỗi dòng phiếu có nút **Sửa ngày**, mở một hộp thoại:
  - Phiếu giao: "Tính tiền từ ngày".
  - Phiếu trả: "Tính tiền đến hết ngày".
  - Ghi chú bắt buộc nhập.

  Lưu xong, hệ thống tính lại thành một bản nháp mới. Bản nháp cũ vẫn được giữ.
- **Quy tắc:**
  - Ngày sửa áp cho cả phiếu, tức mọi mã hàng của phiếu đó trong kho hợp đồng.
  - Ngày mới phải nằm trong cùng kỳ với ngày gốc.
  - Kỳ đã có bản tính được xác nhận thì không sửa được, giống cách khóa dữ liệu kỳ hiện nay.
  - Mọi lần sửa đều ghi log.
- **Không sửa engine.** Ngày đã sửa được thay vào trước khi đưa vào tính (qua `ledger-dates.ts`). Bản tính lưu lại danh sách các lần sửa đã dùng để tính.
- **Cách hiện:**
  - Dòng diễn giải: "… × 27 ngày (sửa tay: tính đến 22/11)".
  - HSTT: dòng của phiếu ghi ghi chú ở cột K. Nếu dòng đó đã có ghi chú ngày miễn tính thì ghép hai ghi chú lại.

### A3. Mỗi hợp đồng một cách tính ngày

- **Trên hợp đồng có 2 ô tick:** "Tính ngày giao" (mặc định có), "Tính ngày trả" (mặc định không). Mặc định đúng cách tính hiện nay, nên Việt Panel không đổi.
- **Không sửa engine.** Dùng lại `ledger-dates.ts` của A7/A2:
  - Bỏ "Tính ngày giao": phiếu giao được tính từ ngày hôm sau.
  - Có "Tính ngày trả": phiếu trả được trừ từ ngày hôm sau.
  - Phiếu rơi đúng ngày cuối kỳ thì tự chuyển sang kỳ sau, và kỳ sau tính đúng từ ngày đầu kỳ. Có test cho trường hợp này.
- **Bản tính lưu cách tính đã dùng**, để tính lại các bản cũ vẫn đúng.
- **Đổi cách tính** chỉ ảnh hưởng các bản tính mới. Nếu hợp đồng đã có bản tính được xác nhận thì hiện cảnh báo trước khi lưu.
- **Diễn giải dòng** ghi rõ, ví dụ "… × 30 ngày (tính cả ngày trả)".

### A4. Xuất HSTT theo khoảng ngày tùy chọn

**Hiện trạng:** đã tính được theo khoảng ngày bất kỳ, nhưng chỉ xác nhận và tải HSTT khi khoảng ngày trùng đúng kỳ hợp đồng.

- **Bản tính theo khoảng ngày tùy chọn tải được HSTT**, tiêu đề và tên file ghi rõ "từ … đến …".
- **Không xác nhận được và không vào chuỗi công nợ.** Nợ đầu kỳ, nợ cuối kỳ vẫn chỉ đi theo các kỳ chuẩn, để số công nợ không bị cộng trùng.
- Trên file tải về có dòng nhỏ "Bản theo khoảng ngày, không thay cho HSTT kỳ" để khách và kế toán không nhầm.
- Kỳ riêng theo dự án (ví dụ CNC chốt ngày 22) vẫn dùng mẫu kỳ như hiện nay, xác nhận bình thường.
- Cần kiểm tra lại toàn bộ chỗ đang chặn tải HSTT để mở đúng cho trường hợp này.

### B2, B3, B4. Danh mục đối tác dùng chung (dàn ý, thiết kế chi tiết duyệt riêng)

**Hiện trạng:** có 3 danh mục tách rời: `clients` (công ty bên Tài liệu), `billing_customers` (Bên A của HSTT), `misa_customers` (lấy từ MISA, chỉ đọc).

- **B2 – Một danh mục đối tác:**
  - Mỗi đối tác có một mã duy nhất (mã KH theo quy chuẩn của công ty).
  - Bên Tài liệu và Bên A của HSTT cùng trỏ về danh mục này, sửa một chỗ là cập nhật khắp nơi.
  - **Nhập Excel** đúng theo file mẫu B1: xem trước từng dòng (thêm mới / cập nhật / lỗi) rồi mới lưu; cột vắng thì giữ nguyên, giống cách nhập đơn giá hiện nay.
  - Dữ liệu đang có được chuyển sang và ghép theo mã/MST. Dòng nào không tự ghép được thì liệt kê để anh chọn.
- **B3 – Nhà cung cấp:**
  - Một đối tác có thể vừa là khách hàng vừa là nhà cung cấp.
  - Nhóm quan hệ với TP: cho TP thuê, TP cho thuê, mua bán (chọn được nhiều).
  - Nhập Excel nhà cung cấp theo sheet riêng của file mẫu.
- **B4 – Công trình:**
  - Công trình (dự án) nằm dưới đối tác.
  - Hợp đồng bill gắn với một công trình, nên từ công trình xem được hợp đồng, bản tính và tài liệu liên quan.

### C1. Tải lên nhiều loại file

- **Loại file được nhận:**
  - PDF.
  - Ảnh: JPG, PNG, WebP, HEIC.
  - Văn bản, bảng tính: DOC, DOCX, XLS, XLSX.
  - File nén: ZIP, RAR.
- **Dung lượng tối đa:** 50 MB, bằng mức tối đa mỗi file của gói Supabase hiện tại. Hiện đang là 25 MB.
- **Kiểm tra cả đuôi file lẫn phần đầu nội dung file**, để file đổi đuôi không lọt qua (`lib/documents/file-types.ts`, có test). Không nhận SVG, HTML, file chạy được.
- **Tên chuẩn** của tài liệu giữ đuôi gốc của file (sửa `naming.ts`).
- **Xem và tải:**
  - PDF và ảnh (trừ HEIC) xem được ngay trong trình duyệt.
  - Các loại khác luôn tải về.
  - Áp dụng cho cả trang nội bộ lẫn trang share.
  - Bảng hồ sơ có biểu tượng theo loại file.
- **Ô "đã ký":** đổi chữ thành "Tôi xác nhận đây là tài liệu chính thức (bản đã ký nếu là văn bản cần ký)".
- **Migration (tài liệu):** thay ràng buộc `mime_type = 'application/pdf'` bằng danh sách loại file được phép.

### C2, C3. Khu tài liệu và folder (dàn ý, thiết kế chi tiết duyệt riêng)

**Hiện trạng:** chỉ có Công ty → Dự án → Tài liệu; tài liệu bắt buộc thuộc một dự án.

- **C2 – Ba khu:**
  - **Hành chính:** mọi tài khoản đang hoạt động xem được. Chỉ người được admin cấp quyền mới tải lên và tạo folder.
  - **Khách hàng, Nhà cung cấp:** theo danh mục đối tác của B2/B3. Quyền xem giữ như hiện nay (nhân viên thấy dự án mình là thành viên).
  - Xóa vẫn chỉ admin.
- **C3 – Folder:**
  - Người có quyền tải lên thì tạo, đổi tên folder được; folder lồng nhiều cấp.
  - Ví dụ khu Hành chính: "Pháp chế" → "Hồ sơ chứng từ".
  - Tài liệu đang có được giữ nguyên chỗ: mỗi dự án hiện tại trở thành một folder.
- **Cần làm kỹ:** quyền xem theo cây folder (RLS), số đếm tài liệu ở thanh bên, đường dẫn breadcrumb, và giao diện trên điện thoại.

### C4. Share link

- **Link ngắn:** dạng `/s/<12 ký tự>`. Mã ngẫu nhiên khoảng 71 bit nên vẫn khó đoán. Các link `/share/<token>` cũ vẫn mở được.
- **Thông tin hiện khi dán link (`generateMetadata`):**
  - Tiêu đề: tên file hoặc folder · Ringlock TP.
  - Có `noindex`, để Google không đưa link vào kết quả tìm kiếm.
- **Ảnh xem trước (`opengraph-image.tsx`):**
  - Gồm logo TP, tên file/folder, dòng "Tài liệu chia sẻ từ Ringlock TP".
  - Đóng kèm font tiếng Việt (Be Vietnam Pro, giấy phép OFL) để hiện đúng dấu.
  - Link đã hết hạn hoặc bị thu hồi: hiện ảnh chung, không lộ tên file.
- **Giao diện trang share mang nhận diện TP.** Khách mở link phải thấy ngay đây là trang của TP:
  - **Header:** logo TP và tên đầy đủ "Công ty Cổ phần Tập đoàn Thiết bị Xây dựng TP", màu chủ đạo xanh #0b76ba (màu logo).
  - **Slogan:** "Xây giá trị. Dựng niềm tin", đặt trên dải ảnh đầu trang và trong ảnh xem trước.
  - **Dải ảnh đầu trang:** ảnh công trình giàn giáo ringlock của TP, phủ lớp màu xanh để chữ dễ đọc. Trước mắt dùng ảnh tạm (`public/share/hero-1.jpg` … `hero-3.jpg`); anh chỉ cần chép ảnh thật đè lên đúng tên file đó, không phải sửa code.
  - **Khối tài liệu:** tên file, loại, dung lượng, ngày, nút Xem / Tải. Share folder thì có danh sách theo dự án và ô tìm kiếm.
  - **Khối giới thiệu ngắn:** số liệu thật trên ringlocktp.vn: 13 năm kinh nghiệm, hơn 1000 công trình, hơn 80 nhân viên, hơn 300 khách hàng; cam kết "Đảm bảo chất lượng, giá thành trực tiếp, đồng hành cùng dự án của bạn".
  - **Footer:** địa chỉ, hotline, email, website, Zalo. Lấy từ hồ sơ công ty ở `/admin/company` để sửa một chỗ là cập nhật khắp nơi, không ghi cứng trong code. Hồ sơ công ty hiện có địa chỉ, điện thoại; migration 0049 thêm email, website, Zalo.
  - Không cuộn ngang ở màn hình 375px, chữ in rõ khi khách in trang.
  - **Làm bản mẫu giao diện cho anh duyệt trước khi code.**
  - **Ảnh thật:** anh thay sau, như ghi ở trên.
- **Nhật ký truy cập:** khi Zalo hay Facebook tự mở link để lấy ảnh xem trước thì không tính là một lượt mở, để nhật ký không bị nhiễu.

### C6. Chia sẻ nhiều file trong một link (bulk sharing)

- **Chọn nhiều file** ở bảng hồ sơ (ô chọn đầu dòng) → nút "Chia sẻ các file đã chọn".
- **Một link chung** dạng `/s/<12 ký tự>`, dùng cùng trang share mang nhận diện TP của C4. Trang liệt kê đúng các file đã chọn, mỗi file có nút Xem / Tải.
- **Đặt tên cho bộ chia sẻ** (ví dụ "Hồ sơ thanh toán T11 – Việt Panel"); tên này là tiêu đề trang và hiện trên ảnh xem trước.
- **Thời hạn và thu hồi** giống share link hiện nay. Admin xem được danh sách các bộ chia sẻ và thu hồi được.
- **Quyền:** người tạo phải xem được tất cả file đã chọn, và chỉ chọn được file trong **cùng một đối tác** (đã chốt), để tránh gửi nhầm tài liệu của khách này cho khách khác.
- **File bị xóa sau đó** thì tự biến mất khỏi bộ chia sẻ.
- **"Tải tất cả" thành một file zip:** để sau, vì tạo zip nhiều file lớn dễ vượt giới hạn của Vercel. Trước mắt tải từng file.
- **Bảng mới:** bộ chia sẻ và danh sách file trong bộ, kèm RLS; ghi log mỗi lần mở như share link hiện nay.

### F1. Hòm thư góp ý, báo lỗi, ticket

Hướng đã thống nhất (chi tiết viết khi bắt đầu bản 3):

- **Nút "Góp ý / Báo lỗi"** luôn có trên thanh đầu trang, mọi người dùng được.
- **Một ticket gồm:** loại (góp ý, báo lỗi, yêu cầu tính năng), tiêu đề, mô tả, module; trang đang mở được tự điền; ảnh chụp màn hình đính kèm.
- **Trạng thái:** Mới → Đang xử lý → Đã xong / Không làm. Có trao đổi qua bình luận ngay trong ticket.
- **Quyền:** người tạo thấy ticket của mình; admin thấy tất cả, phân người xử lý, đổi trạng thái.
- Cần bảng mới + RLS (migration riêng), và nơi lưu ảnh chụp màn hình.

### Kiểm tra trước khi báo xong

- `npx tsc --noEmit`, `npm run lint` (không thêm lỗi mới), `npm test`, `npm run build`.
- `billing-verify-recalc` ra 0 khác biệt.
- Kiểm tra mốc `check-real-contracts.sql`.
- Test trên **dev-internal.ringlocktp.vn** (database dev), được test cả thao tác ghi. Trang thật chỉ kiểm tra đọc sau khi lên.

### Nhánh

- `feature/billing-voucher-dates`: B1, A7, A2, A3, A4.
- `feature/partners`: B2, B3, B4.
- `feature/documents-files-share`: C1, C4, C6.
- `feature/document-folders`: C2, C3.
- `feature/feedback-tickets`: F1.
- `chore/dev-env`: E0. Sau E0, mọi nhánh gộp vào `dev` để test trên dev-internal trước, rồi mới gộp vào `main`.

### Còn cần hỏi

Hiện không còn câu hỏi mở cho đợt 1.

---

## Đợt 2: kế hoạch chi tiết

### A1. Test bill tháng 11

- **Team gửi:**
  1. 2–3 khách/công trình đem test.
  2. Đơn giá theo mẫu `docs/mau-nhap-don-gia.xlsx`.
  3. File MISA tháng 10, 11, và 12 khi có.
  4. Số bill tháng 11 đã chốt với khách, để so.
- **Em nạp:**
  - Tạo hợp đồng và nhập giá qua giao diện.
  - Mọi lần ghi lên production đều hỏi anh trước.
  - Backup và chạy `check-real-contracts.sql` trước và sau mỗi lần nạp. Mốc `real_contracts` sẽ tăng, em sẽ cập nhật lại mốc trong `CLAUDE.md`.
- **So kết quả** với số đã chốt. Mọi chỗ lệch được ghi lại kèm nguyên nhân.


---

## Đợt 3: kế hoạch (nháp 10/12/2026, chờ anh duyệt)

Đợt 3 gồm A5, A6, C5, D1. Mỗi việc dưới đây ghi hiện trạng, cách làm em đề xuất và câu hỏi cần anh chốt. A6 và C5 cần migration; mỗi việc có thiết kế chi tiết riêng để anh duyệt trước khi code, như đợt 1.

**Thứ tự đề xuất:** A5 trước (nhỏ, không cần migration, dùng ngay khi test bill A1), rồi D1, C5, A6 (A6 cần file mẫu từ team).

### A5. Cảnh báo ngay trong màn tính (xong 14/12/2026, PR #24 + #25, đã ở dev)

**Hiện trạng:**
- Màn tính đã chặn khi có mã hàng chưa có đơn giá, liệt kê các mã đó.
- Kết quả có cảnh báo "tồn cuối kỳ âm", nhưng chỉ xét ngày cuối kỳ.
- Trung tâm cảnh báo `/billing/alerts` có đủ 5 loại cảnh báo nhưng là trang riêng, phải tự mở.

**Đề xuất (không cần migration):**
- **Trước khi bấm Tính:** chọn hợp đồng + kỳ xong, form tự kiểm tra và hiện ngay các mã thiếu đơn giá, kèm nút mở bảng giá của hợp đồng, đã lọc sẵn các mã đó.
- **Trên trang kết quả:** một khung "Cần kiểm tra" gom các cảnh báo của riêng hợp đồng này, dùng chung quy tắc với `/billing/alerts` (`lib/billing/alerts.ts`):
  - tồn âm **trong kỳ** (ngày âm đầu tiên + phiếu gây âm), không chỉ cuối kỳ;
  - mã trong bảng giá nhưng không có trong file tháng;
  - lệch tên / ĐVT so với MISA;
  - phiếu lệch ngày chứng từ quá 14 ngày (đã có, chuyển vào khung này).
- **Xác nhận:** cảnh báo không chặn xác nhận (như hiện nay). Khi xác nhận, nếu còn cảnh báo thì hiện hộp "Còn N cảnh báo, vẫn xác nhận?".

**Câu hỏi:**
1. Có cảnh báo nào nên **chặn** xác nhận không (ví dụ tồn âm trong kỳ), hay chỉ nhắc?

### A6. HSTT theo mẫu riêng của khách (đổi phạm vi 14/12/2026, anh đã xác nhận)

Thiết kế chi tiết (nháp, chờ duyệt): `docs/thiet-ke-a6-mau-khach.md`. SQL nháp: `supabase/drafts/0057_billing_contract_quantities.sql`.

Bản nháp 10/12 hiểu A6 là "TP đi thuê". Anh gửi 3 bộ hồ sơ mẫu ngày 14/12 (Đông Hòa T11, Thacons T09–T10, VINA2 T09–T11). Trong cả 3 bộ, **TP là bên cho thuê** (Bên A), đối tác là bên thuê, hóa đơn do TP xuất. Từ phía khách, TP là "nhà cung cấp" của họ. Vì vậy em đề xuất đổi A6 thành: **làm HSTT theo mẫu khách bắt buộc**, còn mặc định vẫn dùng mẫu TP tự làm. Phần "TP đi thuê" chuyển xuống "Để sau".

**Ba bộ mẫu em đọc được:**

| Đối tác | Mẫu | Cách tính ngày | So với app hiện nay |
|---|---|---|---|
| VINA2 | Mẫu TP: ĐNTT, ĐCCN, Giá trị, Khối lượng; tồn theo từng đoạn ngày, cộng dồn nhiều tháng trong 1 file | Tính ngày giao, không tính ngày trả | Trùng mẫu chuẩn của app (như Việt Panel). Dùng được ngay cho test bill A1 |
| Đông Hòa | Mẫu TP biến thể: Giá trị theo **từng lần giao** (mỗi dòng = 1 phiếu, số ngày tính tới cuối kỳ), Khối lượng dạng **bảng ngày × mã hàng**, thêm sheet "Theo dõi giao nhận theo mã hàng" (so với số lượng trong hợp đồng, báo vượt hợp đồng) và sheet "Vận chuyển" (số chuyến theo ngày, loại xe) | **Không tính ngày giao** (ghi chú trong file: ngày bắt đầu tính = ngày PGN + 1) | Tiền ra giống nhau (khi chưa có hàng trả), chỉ khác cách trình bày. Thép hộp theo dõi bằng **cây** nhưng tính giá theo **mét** (cột Quy đổi m/cây): app chưa có hệ số quy đổi |
| Thacons | **Mẫu của Thacons** (tổng thầu bắt buộc): Bìa, Danh mục hồ sơ, Công văn đề nghị thanh toán, Bảng tổng hợp giá trị (dòng A→N: giá trị hợp đồng, đặt cọc, lũy kế kỳ trước, kỳ này, khấu trừ M1–M5), Bảng xác định giá trị (theo **lô giao / số PGN**, cột lũy kế kỳ trước, kỳ này, lũy kế hết kỳ này), Tổng hợp khối lượng, Biên bản nghiệm thu. TP vẫn tự làm thêm bản đối chiếu theo mẫu Đông Hòa để soát với MISA | **Không tính ngày giao**. Kỳ 1: TP làm 28 ngày (16.737.494đ), bản Thacons chốt 27 ngày (16.351.870đ), kỳ 2 lấy 16.351.870đ làm lũy kế kỳ trước | Tiền tính được bằng engine hiện có (A3 đặt "Tính ngày giao" = Không). Mẫu GĐ4 **chưa** làm được: cần số kỳ thanh toán, lũy kế, số lượng theo hợp đồng, bảng theo lô giao |

**Kết luận:**
- Cách tính tiền không phải sửa engine: khác biệt duy nhất là có tính ngày giao hay không, A3 đã cho đặt riêng từng hợp đồng.
- Phần thiếu nằm ở **mẫu xuất** và vài số liệu mới.

**Đề xuất (làm dần, theo thứ tự):**
1. **Số lượng theo hợp đồng** trên từng dòng bảng giá (kèm phụ lục). Dùng cho cột "Theo hợp đồng" của Thacons và cảnh báo "vượt hợp đồng, cần phụ lục" như sheet theo dõi của Đông Hòa (thêm vào khung Cần kiểm tra của A5).
2. **Hệ số quy đổi** trên dòng bảng giá (ví dụ thép hộp 6 m/cây): số lượng MISA × hệ số = số lượng tính tiền, ĐVT in là mét.
   - Chỗ này đụng cách engine nhận số lượng, nên em sẽ hỏi anh trước khi sửa lõi.
   - Cách khác là quy đổi ngay trên MISA, nếu kế toán đang làm vậy.
3. **Placeholder mới cho mẫu GĐ4:**
   - số kỳ thanh toán (01, 02… đếm theo bản tính đã xác nhận của hợp đồng);
   - lũy kế đến hết kỳ trước / kỳ này (trước thuế, sau thuế), lấy từ chuỗi bản tính đã xác nhận;
   - giá trị theo hợp đồng.
   - Cho phép điền placeholder ở sheet không có vai trò (Bìa, Danh mục).
4. **Kiểu bảng mới cho mẫu GĐ4:**
   - "theo lô giao": mỗi phiếu giao là một dòng, có cột lũy kế kỳ trước / kỳ này;
   - "bảng ngày × mã hàng" cho sheet Khối lượng dạng Đông Hòa.
   - Lô giao chỉ chia được khi chưa có hàng trả, hoặc khi chốt quy tắc trừ hàng trả vào lô nào (lô cũ nhất trước?).
5. Kế toán tự làm mẫu Thacons bằng công cụ GĐ4 (`/billing/templates`), gán cho hợp đồng Thacons. Hợp đồng khác giữ mẫu chuẩn.

**Câu hỏi:**
2. ~~File mẫu~~: đã có (14/12). Anh xác nhận giúp: A6 đổi thành "HSTT theo mẫu khách" như trên, đúng không? Nếu anh vẫn cần báo cáo cho bên TP đi thuê, em để việc đó vào "Để sau". Ngoài Thacons còn khách nào bắt làm theo mẫu riêng không? Em sẽ ưu tiên những kiểu bảng nhiều khách cùng cần.
3. Khi khách có hàng trả, Thacons trừ hàng trả vào lô giao nào: lô cũ nhất trước, hay ghi riêng thành dòng trả như mẫu VINA2?
4. Thép hộp trên MISA đang theo dõi bằng cây hay bằng mét? Mỗi độ dài có một mã riêng không?

### C5. Tải biên bản giao/nhận lên ngay, nối tài liệu với tính bill

**Hiện trạng:**
- Tài liệu đã có loại "Biên bản giao nhận" (`handover_minutes`).
- Mỗi dự án có folder riêng (C2).
- Hợp đồng bill gắn với dự án / công trình (B4).
- Nhân viên chỉ tải lên được dự án mình là thành viên.

**Đề xuất:**
- **Trang tải nhanh trên điện thoại** (`/documents/bien-ban`):
  - chọn công trình;
  - chụp một hoặc nhiều ảnh, hoặc chọn PDF;
  - nhập **số phiếu MISA** (ví dụ NK00123) và ngày;
  - bấm Gửi. Các ảnh của một lần gửi gộp thành một tài liệu.
  - Tài liệu tự vào folder "Biên bản giao nhận" của dự án, đặt tên theo phiếu.
- **Nối với bill:** tài liệu có thêm cột số phiếu.
  - Trang bản tính hiện biểu tượng biên bản cạnh từng phiếu, bấm vào là mở.
  - Phiếu chưa có biên bản thì có dấu "chưa có biên bản".
  - Trang hợp đồng có danh sách "Phiếu thiếu biên bản" của kỳ.
- Cần migration (cột số phiếu + ngày trên `documents`, có thể thêm quyền tải biên bản).

**Câu hỏi:**
5. Ai tải biên bản: thủ kho / lái xe? Họ có là thành viên của từng dự án không? Nếu không, em đề xuất một quyền riêng "tải biên bản giao nhận" do admin cấp, giống quyền khu Hành chính: tải được vào mọi dự án nhưng **chỉ tải**, không xem tài liệu khác.
6. Một biên bản có thể gồm nhiều phiếu MISA không (một chuyến xe giao nhiều phiếu)?
7. Có cần ghép nhiều ảnh thành **một file PDF** không, hay để nguyên nhiều ảnh trong một tài liệu?

### D1. Academy chia khóa học theo bộ phận

**Hiện trạng:** mọi khóa học đã xuất bản đều hiện cho mọi người. Tài khoản chưa có thông tin bộ phận.

**Đề xuất:**
- **Bảng bộ phận** (Kế toán, Kinh doanh, Kho, Kỹ thuật…), admin sửa ở trang Người dùng. Mỗi người thuộc **một hoặc nhiều** bộ phận.
- **Mỗi khóa học chọn bộ phận:**
  - không chọn = mọi người (như hiện nay);
  - có chọn = chỉ người thuộc bộ phận đó thấy và học được.
  - Admin / manager luôn thấy hết.
- **Trang Academy** chia nhóm "Dành cho bộ phận của bạn" và "Khóa học chung". Có thể lọc theo bộ phận.
- **Thống kê** tiến độ học theo bộ phận ở trang quản lý khóa học.
- Cần migration: bảng bộ phận, người ↔ bộ phận, khóa học ↔ bộ phận, RLS khóa học theo bộ phận.

**Câu hỏi:**
8. Danh sách bộ phận của TP hiện nay?
9. Khóa học của bộ phận khác: **ẩn hẳn**, hay vẫn thấy nhưng ghi "dành cho bộ phận X" và không mở được?
10. Có cần khóa học **bắt buộc** theo bộ phận (nhắc người chưa học) không, hay để sau?

### Migration dự kiến (số tạm)

| Số | Việc | Nội dung |
|---|---|---|
| 0055 | D1 | Bộ phận, người ↔ bộ phận, khóa học ↔ bộ phận, RLS |
| 0056 | C5 | Số phiếu + ngày trên `documents`, quyền tải biên bản |
| 0057 | A6 | Số lượng theo hợp đồng / phụ lục (bảng riêng) + số ngày hợp đồng. Quy đổi cây → mét để 0058 nếu cần |

---

## Anh làm

### E5. Nâng Supabase Pro

- Theo bảng giá Supabase em biết, gói Pro có backup DB hàng ngày (giữ 7 ngày), project không bị tạm dừng khi ít dùng, giới hạn dung lượng DB và Storage cao hơn. Em sẽ kiểm tra lại đúng thông tin lúc anh nâng.
- Sau khi nâng: em nâng giới hạn tải file ở C1 nếu cần (hiện 50 MB do gói Free), cập nhật dòng "Chưa có backup" trong `CLAUDE.md`, và hướng dẫn anh thử khôi phục một bản backup vào project dev.

### D2. Khóa học hướng dẫn trên Academy

Anh tự làm. Nếu Academy thiếu tính năng gì cho khóa học này thì anh báo em.

### Buổi demo sau đợt 1

Anh tự lên lịch với giám đốc.

---

## Tầm nhìn: OCR tài liệu → tính bill

Chưa làm trong 3 đợt. Ghi lại để tính sau khi phần quản lý tài liệu (C1–C3) đã xong.

**Ý tưởng:** tài liệu tải lên (hợp đồng, phụ lục, biên bản giao nhận, phiếu xuất/nhập) được đọc tự động, bóc ra dữ liệu có ích và đưa sang phần tính bill, để kế toán đỡ nhập tay.

**Có làm được không:** được. Cách hợp lý hiện nay là dùng model AI đọc được ảnh/PDF (vừa nhận chữ vừa hiểu bảng biểu), thay vì OCR thuần chỉ ra chữ thô.

**Đã chốt: chạy model local trên một máy riêng (E4).**

| Cách chạy | Kết luận |
|---|---|
| Trên trình duyệt (Transformers.js, Tesseract.js, WebGPU) | Không chọn. Mỗi máy phải tải model nặng, tốc độ tùy máy người dùng, model đủ nhỏ thì đọc tiếng Việt và bảng biểu kém |
| Trên Vercel (nơi web đang chạy) | Không được. Không có GPU, giới hạn thời gian và bộ nhớ |
| Dịch vụ AI bên ngoài | Không chọn. Đưa tài liệu ra ngoài công ty |
| **Máy riêng của công ty có GPU, chỉ để chạy OCR** | **Chọn.** Web giữ nguyên; tài liệu không rời khỏi hệ thống của công ty |

**Cách máy OCR làm việc với web:**

- Web tạo một "việc cần đọc" khi có tài liệu cần OCR (bảng hàng đợi mới).
- Máy OCR tự hỏi định kỳ, lấy việc, đọc tài liệu, gửi kết quả nháp về. Máy chỉ kết nối ra ngoài, **không phải mở cổng mạng** của công ty.
- Máy dùng một tài khoản riêng chỉ được đọc tài liệu trong hàng đợi và ghi kết quả nháp, không dùng khóa quản trị toàn quyền.
- Máy tắt hoặc mất mạng thì việc chờ trong hàng đợi, web vẫn chạy bình thường.

**Model ứng viên** (danh sách trên Hugging Face thay đổi nhanh, chốt khi thử):

- Qwen2.5-VL / Qwen3-VL 3B–7B: đọc tiếng Việt tốt, hiểu bảng, trả dữ liệu có cấu trúc. Ứng viên chính.
- PaddleOCR / PaddleOCR-VL, dots.ocr: chuyên tài liệu, nhẹ, nhanh.
- VietOCR, Tesseract (tiếng Việt): nhẹ, không cần GPU, chỉ ra chữ thô. Dùng làm phương án dự phòng.

**Lộ trình:**

1. **Thử trước, chưa mua máy.** Chọn 5–10 tài liệu thật (hợp đồng, phụ lục có bảng giá, biên bản giao nhận). Chạy thử 2–3 model trên MacBook của anh (Ollama/MLX). Đo tỉ lệ đọc đúng mã vật tư, đơn giá, ngày, số lượng.
2. **Nếu đủ tốt thì đầu tư máy OCR.** Model 3B cần card khoảng 8–12GB VRAM, model 7B khoảng 16–24GB. Chọn cấu hình và báo giá lúc đó.
3. **Làm phần web:** hàng đợi OCR, màn duyệt bản nháp (xem tài liệu và số bóc ra cạnh nhau), rồi lần lượt các tính năng bên dưới.
4. **Mở rộng máy thành nền tảng máy chủ riêng:** sao lưu hàng ngày về máy này (E1), lưu trữ dữ liệu cũ (E2), và về lâu dài là máy chủ riêng (E3). Vì vậy khi chọn máy nên tính dư ổ cứng, chạy 24/7, có UPS.

**Nên làm theo thứ tự lợi ích:**

1. **Hợp đồng / phụ lục → bảng đơn giá.** Đọc bảng giá trong hợp đồng, ra bản nháp đơn giá theo mã vật tư để kế toán soát rồi bấm lưu. Mỗi hợp đồng chỉ làm 1 lần, đúng chỗ đang tốn công nhập nhất.
2. **Thông tin khách hàng → danh mục khách hàng.** Đọc tên, MST, địa chỉ, người đại diện, tài khoản ngân hàng từ hợp đồng.
3. **Biên bản giao nhận → đối chiếu với MISA.** Dùng để kiểm tra chéo số lượng và ngày với file MISA, báo chỗ lệch. Không thay MISA làm nguồn tính.

**Nguyên tắc nếu làm:**

- Dữ liệu bóc ra luôn là **bản nháp**, người duyệt rồi mới vào hệ thống. Không bao giờ tự xác nhận bản tính.
- Mỗi số bóc ra kèm chỗ nó nằm trong tài liệu, để soát nhanh.

**Điều cần cân nhắc:**

- **Bảo mật dữ liệu:** đã giải quyết bằng cách chạy model trên máy của công ty. Cần giữ kỹ khóa truy cập trên máy OCR và đặt máy ở nơi an toàn.
- **Chất lượng file:** chữ viết tay và ảnh chụp mờ đọc kém. Biên bản theo mẫu in sẵn sẽ đọc tốt hơn nhiều, nên chuẩn hóa mẫu biên bản trước.
- **Chi phí:** chủ yếu là tiền máy một lần và tiền điện, không tính theo trang. Cần một người trong công ty trông máy (bật lại khi mất điện, cập nhật hệ điều hành).
