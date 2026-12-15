# Thiết kế B2, B3, B4: danh mục đối tác dùng chung

Bản 2 của đợt 1 tháng 12/2026 (`docs/ke-hoach-feedback-tp-2026-12.md`, mục "B2, B3, B4"). Nhánh `feature/partners`.
Migration nháp: `supabase/drafts/0050_partners.sql` (+ `0050_partners.revert.sql`). Chưa để vào `supabase/migrations/` cho tới khi anh duyệt.

## 1. Hiện trạng (đếm trên production, chỉ đọc, 08/12/2026)

| Bảng | Số dòng | Ghi chú |
| --- | --- | --- |
| `clients` (công ty bên Tài liệu) | 163 | Mã `KH-0001`…`KH-0163` (nhập từ danh sách khách của kế toán). 145 dòng có MST, **không trùng MST**. 1 cặp trùng tên (`KH-0149`, `KH-0157`: "Trần Thị Ngọc Yến", không MST) |
| `projects` | 3 | Chỉ 2 công ty có dự án; 3 tài liệu |
| `billing_customers` (Bên A HSTT) | 2 | Việt Panel (MST `2300856941`, **trùng MST với `KH-0159`**) và "quyền" (khách TEST của `thacons-01`, MST giả 14 số) |
| `misa_customers` (cache MISA, chỉ đọc) | 957 | 297 khách, 403 NCC, 154 nhân viên, còn lại lai. Mã MISA tự do (`NCC0088`, `PICONS-01`, `HAMINH-02`…), không phải mã KH của web. 48 công ty khớp MST với `clients` |
| `billing_contracts` | 2 | Việt Panel (đang dùng) + `thacons-01` (test, ngừng dùng) |

Kết luận: `clients` đã gần như là danh mục đối tác, chỉ thiếu các trường Bên A. Việc ghép dữ liệu cũ rất nhỏ: 1 dòng tự ghép theo MST (Việt Panel), 1 dòng không ghép được (khách TEST).

## 2. Hướng làm: nâng `clients` thành danh mục đối tác

Không tạo bảng mới. Lý do:
- `clients` đã có mã duy nhất, 163 dòng, và là gốc của `projects` → `documents`, `project_members`, share link. Tạo bảng `partners` mới thì phải trỏ lại toàn bộ chuỗi đó, rủi ro cho phần Tài liệu.
- Bên A chỉ có 2 dòng, chuyển sang rất gọn.
- Trên UI gọi là **"Đối tác"**; tên bảng giữ `clients` (đổi tên bảng không đáng rủi ro).

`billing_customers` được **khóa ghi** (giữ lại để quay lại được), giống cách 0037 khóa bảng giá cũ.

## 3. Bảng và cột (migration 0050)

### `clients` thêm cột

| Cột template B1 | Cột DB | Ghi chú |
| --- | --- | --- |
| Mã KH / Mã NCC | `code` (có sẵn) | Duy nhất, **không phân biệt hoa thường** (index mới) |
| Tên công ty (in hoa) | `name` (có sẵn) | Bắt buộc |
| Tên công ty (chữ thường) | `name_normal` | Câu "Căn cứ" của HSTT; trống thì dùng `name` |
| Tên rút gọn | `short_name` | Tên file HSTT |
| Mã số thuế | `tax_code` (có sẵn) | **Duy nhất** (bỏ qua khoảng trắng); trống được |
| Địa chỉ, Điện thoại | `address`, `phone` (có sẵn) | |
| Email | `email` | |
| Số tài khoản, Ngân hàng | `bank_account`, `bank_name` | |
| Người đại diện, Chức vụ | `representative`, `representative_title` | |
| Người liên hệ, SĐT người liên hệ | `contact_name`, `contact_phone` | |
| Mã trên MISA | `misa_code` | Không bắt buộc khớp cache MISA (chỉ cảnh báo) |
| Ghi chú | `note` | |
| (sheet nào có mã) | `is_customer`, `is_supplier` | Ít nhất 1 cái bật. 163 công ty cũ = khách hàng |
| Cho TP thuê / Thuê của TP / Mua bán (B3) | `rents_to_tp`, `rents_from_tp`, `trades_with_tp` | Chỉ bật được khi là nhà cung cấp; chọn nhiều |

### Bên A của hợp đồng

- `billing_contract_hstt.client_id` (mới) trỏ về `clients`. App đọc Bên A từ đây; `customer_id` cũ giữ nguyên, không ghi nữa.
- `billing_customers.client_id` (mới) ghi lại dòng Bên A cũ đã chuyển sang đối tác nào.

### B4: công trình

- `projects.address` (mới): địa chỉ công trình.
- `billing_contracts.project_id` (mới, có thể trống): hợp đồng bill gắn với một công trình. Một công trình có thể có nhiều hợp đồng (nhiều kho MISA / phụ lục).
- Thêm cột vào `billing_contracts` **không đổi** `updated_at`, nên mốc md5 của `check-real-contracts.sql` giữ nguyên.

### RPC `partners_import(jsonb)`

Lưu cả lần nhập Excel trong **1 transaction**: lỗi một dòng thì không lưu dòng nào. Quy ước giống nhập đơn giá: **cột vắng = giữ nguyên, ô trống = xóa**. RPC chạy với quyền người gọi (RLS áp dụng). Mỗi lần nhập ghi 1 dòng nhật ký `partner.import` (số dòng thêm, cập nhật, đổi mã).

## 4. Chuyển dữ liệu đang có (chạy trong 0050)

1. Bên A trùng MST với một công ty → gắn vào công ty đó. **Giá trị Bên A thắng** (là cái đang in trên HSTT, đã khớp bản làm tay); trường nào Bên A trống thì giữ giá trị của công ty. **Việt Panel → `KH-0159`**: chỉ đổi 1 ô, địa chỉ `KH-0159` thành địa chỉ trên HSTT ("Thôn Đông Phù, Xã Tiên Du, Tỉnh Bắc Ninh, Việt Nam"; địa chỉ cũ bên Tài liệu nằm trong `backup-partners.sql`). Ban đầu bản nháp để giá trị công ty thắng; em đổi lại sau khi so dữ liệu thật (08/12), vì nếu không HSTT Việt Panel sẽ in địa chỉ khác.
2. Bên A không trùng MST → tạo đối tác mới, mã tạm `BENA-xxxxxxxx`. **Chỉ có "quyền" (khách TEST của `thacons-01`)**: anh đổi mã hoặc để nguyên, vì hợp đồng test không xóa được.
3. Hợp đồng nào đang có Bên A → `client_id` trỏ sang đối tác tương ứng. HSTT Việt Panel in ra **không đổi một chữ** (test golden + tải lại T09 để so).

File kiểm tra `supabase/revert/check-partners-migration.sql` (chỉ đọc) liệt kê bảng ghép Bên A ↔ đối tác, đối tác `BENA-*`, và hợp đồng chưa có `client_id`.

## 5. Phân quyền

| Việc | Ai | Thay đổi |
| --- | --- | --- |
| Xem danh mục đối tác | mọi người đã đăng nhập | Như cũ (Tài liệu cần tên công ty) |
| Thêm, sửa, nhập Excel đối tác | admin, manager, **kế toán** | Mới: kế toán sửa được (trước chỉ sửa `billing_customers`) |
| Xóa đối tác | admin | Như cũ |
| Xem công trình (tên, đối tác, địa chỉ) | quản lý tài liệu + thành viên dự án, **+ người dùng billing (cả "Chỉ xem")** | Mới: để gắn hợp đồng với công trình. Tài liệu trong công trình vẫn chỉ quản lý + thành viên xem được (RLS `documents` riêng) |
| Thêm, sửa công trình | admin, manager, **kế toán** | Mới |
| Gắn hợp đồng với công trình | admin, kế toán | Như sửa hợp đồng hiện nay |

Server: guard mới `requirePartnerEditor()` (admin, manager, kế toán) cho mọi action ghi đối tác; `canEditPartners()` ở `lib/auth/roles.ts`; thêm vào `billing-guards.test.ts` (hoặc file test guard mới).

⚠ Nhân viên thường (employee) vẫn đọc được mọi cột của `clients`, gồm số tài khoản, người đại diện. Đây là thông tin in trên hóa đơn/HSTT nên em coi là không nhạy cảm. Nếu anh muốn ẩn, em tách các cột này sang bảng riêng chỉ billing đọc được.

## 6. Nhập Excel (B2 khách hàng; B3 thêm sheet NCC; B4 thêm sheet công trình)

Đọc file mẫu B1 (`docs/mau-danh-muc-doi-tac.xlsx`, bố cục ở `lib/partners/partner-sheet.ts`, dùng chung với script sinh mẫu nên không lệch nhau).

**Ghép từng dòng với danh mục:**
1. Mã trùng mã đang có (không phân biệt hoa thường) → **Cập nhật**.
2. Mã mới nhưng MST trùng một đối tác → **Cập nhật + Đổi mã** (ví dụ `KH-0159` → mã chuẩn của công ty). Đây là cách 163 mã `KH-xxxx` chuyển sang mã chuẩn.
3. Mã trùng đối tác A nhưng MST trùng đối tác B → **Lỗi**.
4. Không trùng gì → **Thêm mới**. Nếu tên trùng một đối tác chưa có MST, dòng được đánh dấu để anh chọn: "Thêm mới" hay "Ghép vào KH-xxxx".
5. Trong file trùng mã hoặc trùng MST, thiếu cột bắt buộc, tên trống → **Lỗi**.
6. Mã trên MISA không có trong cache MISA → **Cảnh báo**, không chặn.

**Màn xem trước:** đếm Thêm mới / Cập nhật / Đổi mã / Không đổi / Lỗi; mỗi dòng cập nhật hiện các ô đổi (cũ → mới). Còn dòng lỗi thì chưa cho lưu. Lưu = gọi `partners_import`.

Sheet NHA_CUNG_CAP (B3) dùng chung không gian mã: mã có ở cả 2 sheet = 1 đối tác bật cả 2 vai trò. Nhập sheet khách hàng thì không bao giờ tắt vai trò NCC và ngược lại.

Sheet CONG_TRINH (B4, chốt 09/12/2026, không cần migration mới):

- **Ghép công trình** theo Mã công trình (không phân biệt hoa thường; mã lưu chữ hoa, 2–20 ký tự như form dự án) → Cập nhật, không có thì Thêm mới.
- **Mã KH** phải là đối tác đã có trong danh mục (nhập sheet KHACH_HANG trước). Công trình đang thuộc đối tác khác → **Lỗi**: nhập Excel không chuyển công trình sang đối tác khác.
- Tên, địa chỉ: cột vắng = giữ, ô trống = xóa (địa chỉ). Trạng thái để trống = giữ (công trình mới là "Đang thuê"). Cột Ghi chú chưa lưu (công trình chưa có ô ghi chú): cảnh báo.
- **Mã kho MISA** trùng kho của hợp đồng thật (không tính hợp đồng giả định) → gắn hợp đồng vào công trình, **chỉ khi hợp đồng chưa gắn công trình nào**. Hợp đồng đang gắn công trình khác: cảnh báo, không đổi (đổi ở form hợp đồng). Không có hợp đồng dùng kho đó: cảnh báo. Không bao giờ tạo, chuyển hay gỡ hợp đồng từ file. Hai dòng cùng kho: lỗi.
- **Không tự tạo hợp đồng bill từ file** (hợp đồng cần bảng giá, vẫn tạo ở màn Hợp đồng). Các cột hợp đồng (số HĐ, ngày ký = ngày ký trên tab HSTT, ngày bắt đầu thuê, ngày đầu kỳ, tính ngày giao/trả) chỉ để đối chiếu: khác thì cảnh báo, không ghi đè.
- Chỉ admin và kế toán (sửa được hợp đồng) mới gắn hợp đồng; manager nhập sheet này thì chỉ lưu công trình, kèm cảnh báo.
- **Ghi:** mọi công trình mới/đổi trong **1 lệnh upsert** (lỗi thì không lưu dòng nào); sau đó gắn từng hợp đồng (`update … where project_id is null`). Hợp đồng nào không gắn được (vừa có người gắn công trình khác) thì báo tên, công trình vẫn đã lưu. Nhật ký `project.imported`.
- **Xuất danh mục** điền sheet CONG_TRINH (mỗi công trình 1 dòng, kèm hợp đồng đầu tiên theo mã), file không sửa nhập lại = không đổi.
- Gắn hợp đồng làm đổi `updated_at` của hợp đồng, nên `contracts_md5` của `check-real-contracts.sql` đổi khi anh gắn hợp đồng thật (giá không đổi; chạy `billing-verify-recalc` để chắc).

## 7. Giao diện

- **Một trang "Đối tác"** `/partners` (danh sách, tìm theo mã/tên/MST, lọc Khách hàng / Nhà cung cấp, nút Nhập Excel, Tải mẫu). Link từ Admin Panel (thay "Khách hàng") và từ thanh menu Billing (thay "Khách hàng (Bên A)"). Không thêm module mới vào ô chuyển module. Route cũ `/admin/clients`, `/billing/customers` chuyển hướng sang đây.
- **Trang chi tiết đối tác** `/partners/[id]`: form gộp các trường (thay `client-forms.tsx` + `customer-form.tsx`), danh sách công trình, hợp đồng bill (B4).
- **Nhập Excel** `/partners/import`.
- **Tab HSTT của hợp đồng:** ô chọn Bên A thành combobox tìm kiếm trên danh mục đối tác (khách hàng).
- Bảng responsive, không cuộn ngang ở 375px.

## 8. File sẽ sửa (B2)

- Migration: `supabase/migrations/0050_partners.sql` (sau khi duyệt), `supabase/revert/0050_partners.revert.sql`, `supabase/revert/check-partners-migration.sql`, `supabase/revert/backup-partners.sql` (chỉ đọc: `clients`, `billing_customers`, liên kết HSTT).
- `lib/db/types.ts` (`Client` thêm cột, `BillingContractHstt.client_id`, `BillingContract.project_id`, `Project.address`).
- `lib/partners/partner-import.ts` (đọc file → dòng), `partner-match.ts` (ghép, đổi mã, lỗi), `partner-fields.ts` (ánh xạ cột template ↔ DB) + test cho cả 3.
- `lib/auth/roles.ts`, `lib/auth/dal.ts` (`canEditPartners`, `requirePartnerEditor`) + test.
- `app/actions/partners.ts` (tạo, sửa, xem trước nhập, lưu nhập); `app/actions/clients.ts` gộp vào hoặc giữ cho xóa.
- `app/(app)/partners/*` (trang mới); redirect ở `admin/clients`, `billing/customers`; `AdminNav`, `BillingNav`.
- `lib/billing/hstt-server.ts`, `app/actions/billing-hstt.ts`, `billing/contracts/hstt/contract-hstt-tab.tsx`: Bên A đọc/ghi qua `clients`.
- `scripts/dev/seed-dev.mts`: seed Bên A vào `clients`.
- `messages/vi.json`, `messages/en.json`; `CLAUDE.md`, `docs/billing-module.md`.

## 9. Kiểm tra trước khi lên production

1. Dev DB: `npm run dev-db:migrate`, chạy `check-partners-migration.sql`, thử nhập file mẫu (thêm, cập nhật, đổi mã, lỗi), thử quyền bằng tài khoản manager / kế toán / Chỉ xem / employee.
2. Production, trước và sau khi apply: `backup-billing-hstt.sql`, `backup-partners.sql`, `check-real-contracts.sql` (đúng mốc 07/12/2026), `billing-verify-recalc` (6 OK, Việt Panel T09 656.478.611đ), tải lại HSTT Việt Panel T09 so từng ô với bản trước.
3. `npx supabase db push --remote --dry-run` chỉ liệt kê `0050_partners.sql`.

## 10. Thứ tự làm

1. B2: migration 0050 (đủ cột cho B3, B4 để chỉ push 1 lần), trang Đối tác, nhập sheet KHACH_HANG, Bên A dùng danh mục.
2. B3: nhập sheet NHA_CUNG_CAP, lọc theo vai trò và quan hệ.
3. B4: công trình trên trang đối tác, nhập sheet CONG_TRINH, gắn hợp đồng ↔ công trình.
4. C1 (migration 0051).
