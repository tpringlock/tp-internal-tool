# Checklist đợt 1 (tháng 12/2026)

Kế hoạch đầy đủ: [ke-hoach-feedback-tp-2026-12.md](ke-hoach-feedback-tp-2026-12.md). Đánh dấu `[x]` khi xong.

Ký hiệu: **(anh)** = việc anh làm, cần tài khoản hoặc quyết định của anh. Không ghi gì = em làm.

## Quy tắc chung cho mọi mục

- Nhánh mới tách từ `origin/main`.
- Mọi server action có guard ở dòng đầu, validate bằng zod, ghi log.
- Text giao diện thêm vào cả `messages/vi.json` và `messages/en.json`.
- Logic thuần mới đều có test vitest.
- Migration: viết SQL kèm file revert, để ở `supabase/drafts/` → **(anh)** duyệt → chạy trên DB dev → test → **(anh)** apply lên production.
- Không sửa `engine.ts`, `dates.ts`, `merge-ledgers.ts`. Riêng `misa-parser.ts` chỉ được sửa ở A7.
- Trước khi báo xong một bản: `npx tsc --noEmit`, `npm run lint` (không thêm lỗi mới), `npm test`, `npm run build`.

---

## Bản 1: B1, E0, A7 + A2, A3, A4

### B1. File mẫu danh mục

- [x] Script `scripts/make-partner-template.mts` sinh `docs/mau-danh-muc-doi-tac.xlsx`.
- [x] Sheet **Khách hàng**: Mã KH*, Tên in hoa*, Tên thường, Tên rút gọn, MST, Địa chỉ, Điện thoại, Email, Số TK, Ngân hàng, Người đại diện, Chức vụ, Người liên hệ, SĐT người liên hệ, Mã trên MISA, Ghi chú.
- [x] Sheet **Công trình**: Mã KH* (chọn từ sheet Khách hàng), Mã công trình*, Tên công trình*, Địa chỉ, Mã kho MISA, Số hợp đồng, Ngày ký, Ngày bắt đầu thuê, Ngày đầu kỳ tính tiền, Tính ngày giao, Tính ngày trả, Trạng thái, Ghi chú.
- [x] Sheet **Nhà cung cấp**: các cột như sheet Khách hàng, thêm 3 cột Có/Không: Cho TP thuê, Thuê của TP, Mua bán.
- [x] Sheet **Hướng dẫn**. Ô bắt buộc tô màu; ô chọn từ danh sách có dropdown.
- [x] Test: file sinh ra đúng tên sheet và đúng cột.
- [x] Gửi file cho anh.
- [ ] **(anh)** Chuyển team điền.

### E0. Database dev + dev-internal.ringlocktp.vn

- [x] **(anh)** Tạo Supabase project dev. Trong Auth, đặt Site URL và Redirect URL là `https://dev-internal.ringlocktp.vn`.
- [x] **(anh)** DNS: thêm CNAME `dev-internal` trỏ về Vercel.
- [x] **(anh)** Vercel:
  - thêm domain và gán cho nhánh `dev`;
  - biến môi trường Preview trỏ DB dev;
  - không đặt khóa MISA cho Preview.
- [x] Tạo nhánh `dev` từ `main`, đẩy lên.
- [x] Script dựng DB dev:
  - chạy toàn bộ migration theo thứ tự;
  - **từ chối chạy nếu trỏ vào project thật**.
- [x] Seed dữ liệu "TEST": tài khoản mỗi vai trò, đối tác, công trình, hợp đồng, đơn giá, tài liệu.
- [x] Script sinh **file MISA giả** (13 và 16 cột). Test: parser đọc được, tính ra số mong đợi.
- [x] Đánh dấu trang dev (tự bật khi web không nối DB thật, không cần biến môi trường):
  - dải băng "MÔI TRƯỜNG THỬ NGHIỆM – dữ liệu không có thật";
  - ~~favicon khác màu~~: Next ưu tiên file icon, thay bằng tiền tố "[THỬ NGHIỆM]" ở tab;
  - `noindex` (đã có sẵn cho mọi trang).
- [x] `seed-gia-dinh`, `import-clients` và các script ghi khác từ chối chạy trên project thật nếu không có cờ xác nhận.
- [x] Viết `docs/moi-truong-dev.md`: file env trên máy anh, dựng lại DB dev, luồng `dev` → `main`, cấp tài khoản test cho kế toán.
- [ ] Kiểm tra trang dev:
  - mở được dev-internal;
  - đăng nhập bằng tài khoản TEST;
  - xem Vercel có chặn người ngoài không. Nếu có, báo anh cách mở cho kế toán.
- [x] Cập nhật `CLAUDE.md`: bỏ cảnh báo "không có DB dev", thêm luồng `dev` → `main`. Chuyển dòng tương ứng ra khỏi "Để sau" trong `UX_AUDIT.md`.

### A7. Tính theo ngày chứng từ

- [x] `misa-parser.ts`: đọc cột "Ngày chứng từ" vào `docDate`. File thiếu cột này thì dùng ngày hạch toán và ghi 1 cảnh báo.
- [x] `types.ts`: thêm `docDate` vào `LedgerMovement`.
- [x] `lib/billing/ledger-dates.ts` (hàm thuần):
  - đổi ngày phiếu theo: ngày chứng từ → ngày sửa tay (A2) → cách tính ngày của hợp đồng (A3, làm ở A3);
  - liệt kê các phiếu có hai ngày khác nhau.
- [x] Lấy thêm file MISA của tháng ngay sau kỳ nếu đã có. Nếu chưa có thì hiện cảnh báo vàng, không chặn việc tính.
- [x] Cảnh báo phiếu có ngày chứng từ lệch ngày hạch toán quá 14 ngày.
- [x] Dùng cùng hàm này ở: `computeRent`, `/billing/alerts`, `/billing/reports`, `billing-verify-recalc`.
- [x] Giao diện: hiện ngày chứng từ; phiếu có hai ngày khác nhau thì ghi thêm "HT dd/mm".
- [x] Test: phiếu hạch toán muộn, phiếu chứng từ thuộc kỳ trước, lệch quá 14 ngày, file thiếu cột.

### A2. Sửa tay ngày từng phiếu

- [x] Viết bản nháp migration 0048 (dùng chung cho A7, A2, A3):
  - `date_basis` và danh sách sửa ngày trên bản tính;
  - bảng `billing_voucher_overrides` + RLS;
  - 2 cột cách tính ngày trên `billing_contracts`;
  - file revert.
- [x] Cập nhật `lib/db/types.ts`.
- [x] Action lưu và xóa sửa ngày:
  - `requireBillingUser`, zod;
  - chặn khi kỳ đã xác nhận, và khi ngày mới ra ngoài kỳ;
  - ghi log;
  - tính lại thành bản nháp mới.
- [x] Nút "Sửa ngày" ở từng dòng phiếu → hộp thoại "Tính tiền từ ngày" / "Tính tiền đến hết ngày", ghi chú bắt buộc.
- [x] Diễn giải dòng ghi "(sửa tay: …)". HSTT ghi ghi chú vào cột K, ghép với ghi chú miễn tính nếu có.
- [x] Test: khóa kỳ, ngày ngoài kỳ, ghi chú ở HSTT.

### A3. Cách tính ngày theo hợp đồng

- [x] Form hợp đồng: thêm 2 ô "Tính ngày giao" (mặc định có) và "Tính ngày trả" (mặc định không). Nếu hợp đồng đã có bản tính xác nhận thì cảnh báo trước khi đổi.
- [x] Bản tính lưu lại cách tính ngày đã dùng.
- [x] Diễn giải dòng ghi rõ cách tính (ví dụ "tính cả ngày trả").
- [x] Test: đủ 4 tổ hợp; phiếu rơi đúng ngày cuối kỳ tự sang kỳ sau và kỳ sau tính đúng.

### A4. HSTT theo khoảng ngày tùy chọn

- [x] Cho tải HSTT với bản tính theo khoảng ngày tùy chọn. Tiêu đề và tên file ghi "từ … đến …", có dòng "Bản theo khoảng ngày, không thay cho HSTT kỳ".
  - Đã chốt (07/12/2026): gồm ĐNTT + Giá trị + Khối lượng, không có biên bản công nợ; vận chuyển, giảm trừ để trống.
- [x] Bản này không xác nhận được và không vào chuỗi công nợ.
- [x] Rà mọi chỗ đang chặn tải HSTT.
- [x] Test: nợ đầu kỳ và nợ cuối kỳ các kỳ chuẩn không đổi.
- [x] Viết migration 0049: nhật ký tải HSTT có thêm loại `range` + từ ngày / đến ngày; tháng và nợ cuối kỳ được để trống chỉ với loại này. Anh chọn cách này (07/12/2026) thay vì chỉ ghi activity log.
- [x] **(anh)** Duyệt SQL 0049 (07/12/2026); đã chuyển sang `supabase/migrations/` và chạy trên DB dev.

### Kiểm tra và đưa lên (bản 1)

- [x] **(anh)** Duyệt SQL 0048 (07/12/2026).
- [x] Chạy 0048 trên DB dev (07/12/2026), test A7 + A2 trên dev-internal (anh xác nhận chạy đúng; khoản lệch 511.333đ là do kế toán chỉnh tay / nhập MISA muộn).
- [x] Test A3, A4 trên dev-internal (anh, 07/12/2026).
- [x] Trước khi apply production (07/12/2026):
  - backup billing, billing-gd1, billing-hstt, billing-debt-history → `~/tp-backups/*-truoc0048.json`;
  - `check-real-contracts.sql`: đúng mốc trừ `contracts_md5` (chỉ `updated_at` Việt Panel đổi do lưu lại 02/12, xem `CLAUDE.md`).
- [x] **(anh)** Apply 0048 + 0049 lên production (`npx supabase db push --remote`; `--dry-run` chỉ liệt kê 0048 và 0049).
- [x] Sau khi apply:
  - `check-real-contracts.sql` giống hệt trước khi apply; backup `*-sau0048.json`;
  - `billing-verify-recalc`: 6 bản khớp từng dòng (Việt Panel T09 656.478.611đ); 7 bản nháp cũ thiếu file MISA (file đã bị xóa trên web), như trước khi apply;
  - Việt Panel 806.342.923đ / 800.796.900đ: test golden qua.
- [x] tsc, lint, test, build.
- [x] PR → gộp vào `dev` → test trên dev-internal → gộp vào `main` (PR #14, 07/12/2026) → kiểm tra trang thật (chỉ đọc).
- [x] Cập nhật `docs/billing-module.md`, `docs/billing-rules.md` (ngày chứng từ, sửa ngày, cách tính ngày; `billing-rules.md` mục 7a, 7b).

---

## Bản 2: B2 + B3 + B4, C1

### B2, B3, B4. Danh mục đối tác

- [x] Viết thiết kế chi tiết (`docs/thiet-ke-b2-b4-doi-tac.md`):
  - bảng dữ liệu, quyền;
  - cách ghép `clients` với `billing_customers`;
  - cách chuyển dữ liệu đang có.
- [x] **(anh)** Duyệt thiết kế (08/12/2026).
- [x] Migration 0050 + file revert (`supabase/revert/0050_partners.revert.sql`). Cập nhật `lib/db/types.ts`.
- [x] Chuyển dữ liệu đang có: chạy luôn trong 0050 (chỉ 2 dòng Bên A: Việt Panel ghép `KH-0159` theo MST, khách TEST của `thacons-01` thành `BENA-*`). Chạy thử = apply trên DB dev + `supabase/revert/check-partners-migration.sql`.
- [x] Nhập Excel sheet KHACH_HANG theo file mẫu B1: xem trước thêm mới / cập nhật / đổi mã / lỗi, chọn ghép dòng trùng tên; cột vắng thì giữ nguyên giá trị cũ. Xuất danh mục ra đúng bố cục để sửa rồi nhập lại.
- [x] Trang danh mục đối tác `/partners`: vai trò khách hàng / nhà cung cấp, quan hệ, dự án, hợp đồng dùng làm Bên A.
- [x] Bên A trên HSTT lấy từ danh mục đối tác (`billing_contract_hstt.client_id`).
- [x] B3: nhập sheet NHA_CUNG_CAP (chọn sheet khi nhập, cùng mã = cùng đối tác), lọc và hiện quan hệ với TP ở danh sách. Thanh bên Tài liệu tạm chỉ liệt kê khách hàng (NCC đã có tài liệu vẫn hiện) cho tới C2.
- [x] B4: gắn hợp đồng bill với công trình (ô Công trình ở form hợp đồng, nhập sheet CONG_TRINH theo Mã kho MISA), công trình trên trang đối tác (thêm, sửa, địa chỉ, hợp đồng của từng công trình), xuất sheet CONG_TRINH.
- [x] Test: nhập Excel, ghép dữ liệu, xuất/nhập lại, quyền (`lib/partners/*.test.ts`, `lib/auth/partner-guards.test.ts`).
- [x] Chạy 0050 trên DB dev, `check-partners-migration.sql` (10/12/2026: `bena_field_diffs` rỗng, không hợp đồng nào thiếu Bên A).
- [ ] **(anh)** Trên dev-internal: thử bằng tài khoản manager / kế toán / Chỉ xem / employee, tải lại HSTT Việt Panel so với bản trước.

### C1. Thêm loại file

- [x] `lib/documents/file-types.ts`: kiểm tra đuôi file và phần đầu nội dung file. Test với file thật và file đổi đuôi.
- [x] Viết bản nháp migration 0051 (thiết kế `docs/thiet-ke-c1-loai-file.md`, **(anh)** duyệt 09/12/2026):
  - danh sách loại file được phép;
  - thêm email, website, Zalo vào `company_profile`;
  - file revert.
- [x] Form tải lên: thêm loại file, giới hạn 50MB, đổi chữ ô xác nhận. Tải thẳng từ trình duyệt lên Storage (Vercel chặn request trên 4,5 MB), server đọc lại phần đầu file rồi mới lưu.
- [x] Tên chuẩn giữ đuôi gốc của file (`naming.ts`).
- [x] Route xem và tải trả đúng Content-Type (dạng stream, file trên 4,5 MB vẫn tải được):
  - PDF và ảnh: xem được ngay;
  - loại khác: tải về, kèm `nosniff`.
- [x] Bảng hồ sơ: biểu tượng theo loại file.
- [x] Email, website, Zalo ở `/admin/company`.

### Kiểm tra và đưa lên (bản 2)

- [x] **(anh)** Duyệt SQL 0050, 0051 → chạy trên DB dev.
- [ ] **(anh)** Test trên dev-internal.
- [x] Trước và sau khi **(anh)** apply production: backup, `check-real-contracts.sql`, `billing-verify-recalc` 0 khác biệt. Các bước: `docs/trien-khai-dot1-ban2-3.md` (bản 2 và bản 3 lên cùng một lần, 15/12/2026).
- [x] tsc, lint, test, build. PR → `dev` (#16–#19).
- [x] `dev` → `main` (15/12/2026, commit `fbe51d4`).

---

## Bản 3: C2 + C3, C4 + C6, F1

### C2, C3. Khu tài liệu và folder

- [x] Viết thiết kế chi tiết (`docs/thiet-ke-c2-c3-khu-folder.md`, nháp `supabase/drafts/0052_document_folders.sql`):
  - bảng folder dạng cây, khu tài liệu;
  - quyền xem theo cây (RLS);
  - quyền tải lên khu Hành chính do admin cấp;
  - cách chuyển mỗi dự án thành một folder.
- [x] **(anh)** Duyệt thiết kế (09/12/2026, theo các đề xuất ở mục 9).
- [x] Viết bản nháp migration 0052 + file revert + script chuyển dữ liệu (có chạy thử: Postgres cục bộ, RLS từng vai trò, revert rồi chạy lại).
- [x] Giao diện:
  - thanh bên ba khu;
  - tạo và đổi tên folder;
  - breadcrumb;
  - trên điện thoại chuyển thành drawer.
- [x] Admin: trang cấp quyền tải lên khu Hành chính (`/admin/document-access`).
- [x] Số đếm tài liệu theo folder (RPC, cộng dồn folder con).
- [ ] Test quyền: nhân viên, người được cấp quyền, admin. (Đã test ở DB cục bộ; còn thử trên dev-internal sau khi apply 0052.)

### C4. Share link mang nhận diện TP

- [x] Làm bản mẫu giao diện (https://claude.ai/artifact/Ks5dvPVNpC9Vyi2ewegucg) + thiết kế `docs/thiet-ke-c4-c6-share.md` → **(anh)** duyệt.
- [x] Migration 0053 (`supabase/migrations/0053_share_short_links_bundles.sql`, đã duyệt 09/12/2026, **chưa apply**): `short_code` cho link share + bộ chia sẻ (chạy thử trên Postgres cục bộ).
- [x] Route `/s/[code]` + `/api/s/[code]`. Link `/share/...` cũ vẫn mở được, dùng giao diện mới.
- [x] `generateMetadata` (tiêu đề = tên file/bộ/đối tác, `noindex`) + `opengraph-image.tsx` (font Be Vietnam Pro trong `assets/fonts/`). `robots.txt` cho phép `/s/` để Zalo/Facebook đọc được ảnh xem trước.
- [x] Trang share:
  - header logo + tên công ty;
  - slogan "Xây giá trị. Dựng niềm tin";
  - ảnh tạm `public/share-hero/hero-1..3.jpg` (anh chép ảnh thật đè lên đúng tên file);
  - số liệu (13 năm, 1000+ công trình, 80+ nhân viên, 300+ khách hàng; sửa ở `lib/documents/share-brand.ts`);
  - footer lấy từ Hồ sơ công ty (`public_company_contact()`).
- [x] Không ghi log truy cập khi Zalo hay Facebook tự mở link để tạo ảnh xem trước (`lib/documents/share-bots.ts`).
- [ ] Thử trên dev-internal sau khi apply 0053: màn hình 375px không có cuộn ngang, dán link vào Zalo thấy tiêu đề + ảnh.
- [ ] **(anh)** Điền email, website, Zalo ở `/admin/company` (sau khi 0051 lên production).

### C6. Share nhiều file

- [x] Bảng bộ chia sẻ + danh sách file trong bộ + RLS (nằm trong 0053).
- [x] Bảng hồ sơ (trang folder, trang đối tác, Hành chính) có ô chọn nhiều → "Chia sẻ các file đã chọn". Chỉ được chọn file trong **cùng một đối tác**.
- [x] Đặt tên bộ chia sẻ, thời hạn, thu hồi (tab "Chia sẻ" của đối tác, trang chi tiết file). Admin xem mọi link ở `/admin/shares`.
- [x] Trang share bộ file dùng giao diện C4. File bị xóa thì tự biến mất khỏi bộ.
- [ ] Test trên dev-internal: chọn file của hai đối tác khác nhau bị chặn (đã test ở DB cục bộ), link đã thu hồi không mở được.

### F1. Hòm thư góp ý, báo lỗi, ticket

- [x] Thiết kế ngắn `docs/thiet-ke-f1-gop-y.md` → **(anh)** duyệt (10/12/2026, theo các đề xuất ở mục 8).
- [x] Migration 0054 (`supabase/migrations/0054_feedback_tickets.sql`): ticket, bình luận, ảnh đính kèm + RLS (chạy thử trên Postgres cục bộ).
- [x] Nút "Góp ý" trên thanh đầu trang: tự lấy trang đang mở, dán / kéo thả / chọn ảnh chụp màn hình.
- [x] Trang "Góp ý của tôi" (`/feedback`), trang ticket (`/feedback/<id>`). Trang admin `/admin/feedback`: lọc, phân người xử lý, đổi trạng thái, bình luận.
- [x] Test quyền: người tạo chỉ xem được ticket của mình, người xử lý xem ticket được giao, admin xem tất cả (47 trường hợp trên Postgres cục bộ).
- [ ] Thử trên dev-internal: gửi góp ý có ảnh, trả lời, giao người xử lý, đổi trạng thái, xem chấm "Có cập nhật".

### Kiểm tra và đưa lên (bản 3)

- [x] **(anh)** Duyệt SQL 0052–0054 → chạy trên DB dev (`check-document-folders.sql` sạch, 10/12/2026).
- [ ] **(anh)** Test trên dev-internal.
- [x] **(anh)** Apply production theo `docs/trien-khai-dot1-ban2-3.md` (15/12/2026, cùng 0058). Kiểm tra DB sau khi apply: sạch. Anh đã xem trang thật khi đăng nhập: ổn (15/12/2026).
- [x] tsc, lint, test, build. PR → `dev` (#20–#22).
- [x] `dev` → `main` (15/12/2026, commit `fbe51d4`).

---

## Kết thúc đợt 1

- [x] Cập nhật `CLAUDE.md` (mô hình dữ liệu, trạng thái đợt 1) và `docs/billing-module.md`.
- [ ] Tóm tắt cho anh: file đã sửa, guard đã thêm, lệnh kiểm tra đã chạy, việc còn lại.
- [ ] **(anh)** Demo với giám đốc.
