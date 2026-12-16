# Thiết kế C4 + C6: link chia sẻ ngắn mang nhận diện TP, chia sẻ nhiều file

Kế hoạch: `docs/ke-hoach-feedback-tp-2026-12.md` mục C4, C6 (bản 3). **Đã duyệt 09/12/2026** (cả 5 câu hỏi mục 8 theo đề xuất), code ở nhánh `feature/share-branding`.

- Bản mẫu giao diện (5 màn): https://claude.ai/artifact/Ks5dvPVNpC9Vyi2ewegucg
- Migration: `supabase/migrations/0053_share_short_links_bundles.sql`, revert `supabase/revert/0053_share_short_links_bundles.revert.sql`.

Đã chốt 04/12/2026:
- "Đổi tên link" nghĩa là: tiêu đề là tên file/folder, có ảnh xem trước, link ngắn.
- Slogan "Xây giá trị. Dựng niềm tin".
- Số liệu trên ringlocktp.vn là số thật.
- Ảnh công trình để chỗ trống, anh thay ảnh thật sau.
- C6 chỉ chọn file trong cùng một đối tác.

## 1. Hiện trạng

- **3 kiểu link hiện có:**
  - Share 1 file: `/share/<token 48 ký tự>`, bảng `share_links`.
  - Share folder theo đối tác: `/share/folder/<token>`, bảng `folder_share_links`. Từ C2 chỉ gồm tài liệu khu Khách hàng, nhóm theo folder cấp đầu.
- **Trang share hiện tại:** một thanh trắng ghi "Tài liệu được chia sẻ" và tên file, không logo, không thông tin công ty. Dán link vào Zalo chỉ hiện "TP Internal Tool".
- **Thời hạn:** 1, 3, 7, 14 hoặc 30 ngày; thu hồi được (admin hoặc người tạo).
- **Nhật ký:** mỗi lần mở trang ghi `share.opened` / `folder_share.opened`. Khi Zalo, Facebook tự mở link để lấy ảnh xem trước, nhật ký cũng ghi thành một lượt mở.
- **Người không đăng nhập** đọc dữ liệu qua service role ở server (`lib/documents/share.ts`, `folder-share.ts`), sau khi kiểm tra token.

## 2. Link ngắn (C4)

- **Dạng link:** `https://<tên miền>/s/<12 ký tự>`, chữ số và chữ hoa/thường (base62), ví dụ `/s/7Hq2Kx9mPa4R`.
  - Mã ngẫu nhiên khoảng 71 bit, đủ khó đoán (bằng khoảng 4,7 tỷ tỷ khả năng). Mã tạo trong DB (`private.short_code()`).
  - Một trang `/s/[code]` mở được cả 3 kiểu: file, folder đối tác, bộ file (C6).
- **Link cũ vẫn mở được:** `/share/<token>` và `/share/folder/<token>` giữ nguyên, dùng chung giao diện mới.
  - Link đang có được cấp thêm mã ngắn khi chạy migration. Ô sao chép link trong portal chuyển sang link ngắn.
- **Tiêu đề khi dán link** (`generateMetadata`): `<tên file / tên bộ / tên đối tác> · Ringlock TP`.
  - Mô tả: "Tài liệu chia sẻ từ Công ty Cổ phần Tập đoàn Thiết bị Xây dựng TP".
  - `robots: noindex, nofollow`, để Google không đưa link vào kết quả tìm kiếm.
  - Link hết hạn hoặc bị thu hồi: tiêu đề chung "Ringlock TP", không lộ tên file.
- **Ảnh xem trước** (`opengraph-image.tsx`, 1200×630, màn 4 của bản mẫu):
  - Gồm logo TP, "Tài liệu chia sẻ từ Ringlock TP", tên file/bộ (tối đa 2 dòng, dài hơn thì cắt "…"), số tài liệu, slogan, ô ảnh công trình bên phải.
  - Font Be Vietnam Pro (giấy phép OFL) đóng kèm trong repo để ảnh hiện đúng dấu tiếng Việt (xem câu hỏi 1).
  - Link hết hạn: ảnh chung không có tên file.

## 3. Trang share mang nhận diện TP (C4)

Màn 1 (1 file), màn 2 (bộ file / folder), màn 3 (điện thoại 390px) của bản mẫu.

- **Header trắng:** logo TP, "Ringlock TP", tên đầy đủ công ty; nút hotline bấm gọi được.
- **Dải ảnh đầu trang:** ảnh công trình phủ lớp xanh đậm để chữ dễ đọc. Dòng "Tài liệu chia sẻ từ Ringlock TP", rồi:
  - share 1 file: slogan "Xây giá trị. Dựng niềm tin" làm tiêu đề lớn;
  - share bộ / folder: tên bộ (hoặc tên đối tác) làm tiêu đề, slogan ở dòng phụ.
  - Ảnh: `public/share-hero/hero-1.jpg` … `hero-4.jpg` (số ảnh = `HERO_COUNT` trong `lib/documents/share-code.ts`) (không đặt trong `public/share/` để khỏi trùng đường dẫn trang `/share/<token>`). Mỗi link luôn dùng cùng một ảnh (chọn theo mã link). Từ 16/12/2026 là 4 ảnh công trình thật, cắt về 1920×600 và đã bỏ EXIF. Thay ảnh thì chép đè đúng tên file; thêm hoặc bớt ảnh thì sửa `HERO_COUNT`. Ảnh nên ngang, khoảng 1920×600, dưới 400 KB.
- **Khối tài liệu** (thẻ trắng đè lên mép dưới dải ảnh):
  - 1 file: biểu tượng loại file, tên, loại tài liệu, dung lượng, ngày, hạn link; nút Mở tab mới và Tải xuống; khung xem PDF/ảnh như hiện nay (Word, Excel, ZIP chỉ có nút tải).
  - Bộ file / folder: ô tìm kiếm, danh sách nhóm theo folder, mỗi file có nút Xem (PDF, ảnh) và Tải xuống. Trên điện thoại nút xuống dòng riêng, đủ to để bấm.
- **Về Ringlock TP:** câu cam kết "Đảm bảo chất lượng, giá thành trực tiếp, đồng hành cùng dự án của bạn" và 4 số: 13 năm kinh nghiệm, 1000+ công trình, 80+ nhân viên, 300+ khách hàng (ghi trong code, sửa một chỗ).
- **Footer xanh đậm:** tên công ty, địa chỉ, hotline, email, website, Zalo, slogan, dòng "Liên kết này chỉ dành cho người được gửi".
  - Lấy từ Hồ sơ công ty (`/admin/company`) qua hàm `public_company_contact()` (chỉ trả 6 ô liên hệ, không trả MST, số tài khoản). Ô nào trống thì ẩn dòng đó.
  - Hiện hồ sơ trên production chưa có email, website, Zalo (0051 mới thêm 3 ô này): anh điền ở `/admin/company` sau khi 0051 lên production.
- **Màu, chữ:** xanh logo #0b76ba, xanh đậm #0a2f4c; font Be Vietnam Pro qua `next/font` (tải lúc build, phục vụ từ chính tên miền của mình).
- **Yêu cầu chung:** không cuộn ngang ở 375px; khi in trang chỉ in khối tài liệu và thông tin liên hệ (ẩn dải ảnh); chữ đạt độ tương phản WCAG AA.
- **Trang link hết hạn / thu hồi:** cùng header, footer; nội dung "Liên kết đã hết hạn hoặc bị thu hồi. Vui lòng liên hệ Ringlock TP để nhận link mới", kèm hotline.

## 4. Nhật ký truy cập

- Không ghi `*.opened` khi người mở là bot lấy ảnh xem trước. Nhận theo User-Agent: `facebookexternalhit`, `Facebot`, `Zalo`, `Twitterbot`, `Slackbot`, `TelegramBot`, `WhatsApp`, `LinkedInBot`, `Discordbot`, `Googlebot`, `bingbot`, `SkypeUriPreview`. Danh sách nằm trong `lib/documents/share-bots.ts`, có test.
- Ảnh xem trước (`opengraph-image`) không ghi log.
- Lượt mở / tải ghi thêm `short_code` trong `metadata` để biết link nào được mở.

## 5. Chia sẻ nhiều file trong một link (C6)

Màn 5 của bản mẫu.

- **Chọn file:** bảng tài liệu ở trang folder và trang đối tác có ô chọn đầu dòng (chỉ hiện với file mình được share).
  - Khi chọn, thanh "Đã chọn N file · Bỏ chọn · Chia sẻ các file đã chọn" hiện trên bảng.
  - Chọn file của đối tác khác (ví dụ ở trang Danh sách tài liệu, sau này) thì nút bị khóa và báo "Chỉ chọn được file của cùng một đối tác".
- **Hộp chia sẻ:**
  - Tên bộ: gợi ý sẵn "<tên folder> – <tên đối tác>", sửa được, tối đa 160 ký tự.
  - Thời hạn: 1, 3, 7, 14, 30 ngày (như share 1 file).
  - Danh sách file đã chọn.
  - Bấm "Tạo link", hộp hiện link ngắn và nút Sao chép.
- **Giới hạn:** 1–100 file một bộ. Thứ tự file giữ theo thứ tự chọn, trang share nhóm theo folder.
- **Phạm vi một bộ:** tất cả file cùng một khu và cùng một đối tác. Khu Hành chính tính là một phạm vi riêng (không trộn với khách hàng).
- **Quyền tạo:** như share 1 file hiện nay (0052):
  - Khu Khách hàng / NCC: admin, hoặc thành viên dự án chứa file.
  - Khu Hành chính: admin và người được cấp quyền.
  - Kiểm tra từng file trong DB (`share_bundle_create`). Một file không đủ quyền thì cả bộ không được tạo.
- **Sau khi tạo:** không sửa được tên, hạn, danh sách file (muốn đổi thì tạo bộ mới, thu hồi bộ cũ). Chỉ thu hồi được: admin hoặc người tạo.
  - File bị xóa thì tự biến mất khỏi bộ. Bộ còn 0 file thì trang báo "Bộ tài liệu không còn file nào".
- **Danh sách bộ đã tạo:**
  - Người tạo xem ở tab "Chia sẻ" của trang đối tác (cạnh link share folder hiện nay) và ở trang chi tiết file ("File này nằm trong 2 bộ chia sẻ").
  - Admin xem tất cả ở trang mới `/admin/shares`: cả 3 kiểu link, lọc theo kiểu, còn hiệu lực / hết hạn / đã thu hồi; thu hồi ngay tại đó.
- **"Tải tất cả" thành file zip:** để sau (đã chốt).
- **Nhật ký:** `share_bundle.created`, `share_bundle.revoked`, `share_bundle.opened`, `share_bundle.downloaded`.

## 6. Migration 0053 (đã duyệt)

`supabase/migrations/0053_share_short_links_bundles.sql`. Chỉ thêm, không xóa gì, không đụng bảng billing.

1. `private.short_code()`: sinh mã 12 ký tự base62, ngẫu nhiên đều (lấy mẫu loại bỏ).
2. `short_code` (duy nhất, tự sinh) trên `share_links` và `folder_share_links`; link đang có được cấp mã.
3. `private.can_share_document(doc)`: cùng luật với policy `share_links_insert` của 0052.
4. Bảng `share_bundles`:
   - Các cột: tên, khu, đối tác (trống chỉ khi khu Hành chính), `short_code`, hạn, thu hồi, người tạo.
   - Bảng con `share_bundle_items` (bộ, file, thứ tự). Xóa file thì dòng tự xóa (`on delete cascade`).
   - RLS:
     - Đọc: admin xem tất cả, người khác xem bộ mình tạo.
     - Sửa: chỉ để thu hồi; trigger chặn đổi các cột khác và chặn bỏ thu hồi.
     - Không có policy thêm/xóa: tạo bộ chỉ qua RPC.
5. `share_bundle_create(tên, hạn, danh sách file)`:
   - Tạo bộ và danh sách file trong 1 transaction.
   - Kiểm tra: tên 1–160 ký tự, hạn trong 31 ngày tới, 1–100 file không trùng, mỗi file tồn tại và mình được share, tất cả cùng khu và đối tác.
6. `public_company_contact()`: trả 6 ô liên hệ của hồ sơ công ty cho trang share (cả khách không đăng nhập), thay cho việc đọc bằng service role.

**Đã chạy thử trên Postgres cục bộ** (bảng giả lập tối thiểu + 0052):
- Link cũ được cấp mã 12 ký tự.
- Các trường hợp tạo được bộ:
  - nhân viên với file của dự án mình;
  - admin với file của 2 dự án cùng đối tác;
  - admin với file khu NCC;
  - người được cấp quyền với file Hành chính.
- Các trường hợp bị chặn:
  - nhân viên chọn file dự án không phải thành viên;
  - trộn khách hàng với NCC, trộn khách hàng với Hành chính;
  - nhân viên thường share file Hành chính;
  - manager (không là thành viên) share file NCC;
  - id trùng, id không tồn tại, hạn 40 ngày, tên rỗng;
  - ghi thẳng vào bảng (bỏ qua RPC);
  - khách không đăng nhập gọi RPC tạo bộ hoặc đọc thẳng hồ sơ công ty.
- Hiển thị và sửa:
  - Người khác không thấy và không thu hồi được bộ của mình.
  - Đổi tên bộ và bỏ thu hồi bị chặn.
  - Xóa file thì bộ còn lại đúng số file.
- Revert sạch, chạy lại được.

Server đọc bộ cho người không đăng nhập vẫn dùng service role (như link hiện nay), chỉ sau khi kiểm tra mã còn hạn và chưa thu hồi.

## 7. Code dự kiến

- `lib/documents/share-resolve.ts`: tìm mã ngắn trong 3 bảng, trả `{kind: file | folder | bundle, …}`. Thay `resolveShareToken`, `resolveFolderShareToken` (vẫn giữ token dài).
- `lib/documents/share-bots.ts` (+ test), `lib/documents/share-bundles.ts` (gom file theo folder, kiểm tra cùng đối tác ở client; + test).
- Route:
  - `app/s/[code]/page.tsx` (+ `opengraph-image.tsx`, `generateMetadata`).
  - `app/api/s/[code]/route.ts` (xem / tải file trong link, `?doc=` cho bộ và folder).
  - `/share/...` cũ dùng lại component.
- Giao diện:
  - `components/share/` (header, hero, thẻ tài liệu, danh sách, giới thiệu, footer).
  - Ô chọn nhiều + hộp "Chia sẻ các file đã chọn" trong `document-table.tsx` / `folder-view.tsx` / `partner-workspace.tsx`.
  - Trang `/admin/shares`.
- Actions `app/actions/share-bundles.ts` (`createShareBundle`, `revokeShareBundle`; guard `requireUser`, RLS/RPC quyết định quyền); link share 1 file và folder trả thêm link ngắn.
- Ảnh `public/share-hero/hero-1..4.jpg` (ảnh công trình thật, từ 16/12/2026), font `assets/fonts/BeVietnamPro-{Regular,Bold}.ttf` + `OFL.txt`.
- Messages vi + en, nhãn nhật ký, `lib/db/types.ts`.

## 8. Câu hỏi đã chốt (09/12/2026: theo đề xuất)

1. **Font cho ảnh xem trước:**
   - Ảnh do server vẽ nên cần file font nằm trong repo. Em đề xuất tải 2 file Be Vietnam Pro (Regular, Bold, khoảng 300 KB, giấy phép OFL cho dùng thương mại) từ kho chính thức Google Fonts (github.com/google/fonts) vào `assets/fonts/`.
   - **Anh đồng ý cho em tải không?** Nếu không, ảnh xem trước dùng font hệ thống (có thể lỗi dấu).
2. **Manager share file:**
   - Hiện manager (không là thành viên dự án) không tạo được link cho file khu NCC và folder cấp đối tác, dù xem và tải lên được (luật share từ trước, 0052 giữ nguyên).
   - Đề xuất: **giữ như hiện nay**, vì link share là đưa tài liệu ra ngoài; muốn mở thì sửa luật ở cả share 1 file lẫn bộ file.
3. **Trang `/admin/shares` (danh sách mọi link, thu hồi):** đề xuất chỉ admin. Manager xem bộ của mình ở trang đối tác.
4. **Thời hạn tối đa** của bộ file: đề xuất **30 ngày** như share 1 file (DB cho tới 31 ngày để tránh lệch giờ).
5. **Tên miền của link ngắn:** link dùng tên miền đang mở portal (production `internal.ringlocktp.vn`, dev `dev-internal.ringlocktp.vn`). Nếu anh muốn link ngắn hơn nữa (ví dụ `tp.vn/s/...`) thì cần một tên miền riêng trỏ về Vercel: để sau.
