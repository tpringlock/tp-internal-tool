# Thiết kế F1: hòm thư góp ý, báo lỗi, ticket

Kế hoạch: `docs/ke-hoach-feedback-tp-2026-12.md` mục F1 (bản 3). **Anh đã duyệt 10/12/2026**, theo các đề xuất ở mục 8.

- Migration: `supabase/migrations/0054_feedback_tickets.sql`, revert `supabase/revert/0054_feedback_tickets.revert.sql`.
- Nhánh: `feature/feedback-tickets` (tách từ `dev`, đã có C4 + C6).

Hướng đã thống nhất 04/12/2026:
- Nút "Góp ý / Báo lỗi" luôn có trên thanh đầu trang.
- Một ticket có loại, tiêu đề, mô tả, module, trang đang mở và ảnh chụp màn hình.
- Trạng thái: Mới → Đang xử lý → Đã xong / Không làm. Trao đổi bằng bình luận ngay trong ticket.
- Người tạo thấy ticket của mình. Admin thấy tất cả, phân người xử lý, đổi trạng thái.

## 1. Gửi góp ý

**Nút trên thanh đầu trang:** biểu tượng bong bóng chat cạnh menu tài khoản, chữ "Góp ý" từ màn hình `sm` trở lên. Mọi tài khoản đang hoạt động đều thấy. Bấm vào mở hộp "Gửi góp ý / báo lỗi":

| Ô | Cách điền |
|---|---|
| Loại | 3 nút chọn: **Báo lỗi** · **Góp ý** · **Yêu cầu tính năng**. Mặc định Báo lỗi |
| Tiêu đề | Bắt buộc, tối đa 200 ký tự |
| Mô tả | Tối đa 5.000 ký tự. Khi chọn Báo lỗi, ô có gợi ý: "Bạn đã làm gì? Bạn mong đợi gì? Thực tế ra sao?" |
| Module | Tự chọn theo trang đang mở (Tài liệu, Đào tạo, Tính bill, Đối tác, Quản trị, Khác), sửa được |
| Trang đang mở | Tự điền (đường dẫn + bộ lọc trên URL), hiện chữ xám. Có ô tick "Gửi kèm trang đang mở" (mặc định bật) |
| Ảnh chụp màn hình | Tối đa 3 ảnh PNG / JPG / WebP, mỗi ảnh tối đa 5 MB. Dán thẳng (Ctrl+V sau khi chụp bằng Win+Shift+S hoặc Cmd+Shift+4), kéo thả, hoặc bấm chọn file. Trên điện thoại chọn từ thư viện ảnh |

- **Gửi kèm tự động** (để em sửa lỗi nhanh hơn): trình duyệt, kích thước màn hình, phiên bản web đang chạy (mã commit). Không gửi dữ liệu trên trang.
- **Sau khi gửi:** thông báo "Đã gửi góp ý #12", có link mở ticket.
- **Ảnh tải thẳng từ trình duyệt lên Storage** (như C1), vì Vercel chặn body trên 4,5 MB. Server kiểm tra lại loại file theo phần đầu file và dung lượng thật; sai thì xóa.

## 2. Góp ý của tôi: `/feedback`

- Mở từ menu tài khoản ("Góp ý của tôi") và từ thông báo sau khi gửi.
- **Danh sách:** số ticket, tiêu đề, loại, module, trạng thái (màu), ngày gửi, lần cập nhật cuối.
- **Dấu chấm xanh "Có cập nhật"** khi có bình luận hoặc trạng thái mới từ sau lần mở trước. Nút trên thanh đầu trang cũng có chấm khi có ticket như vậy.
- **Lọc:** đang mở (Mới, Đang xử lý) / đã đóng (Đã xong, Không làm).

## 3. Trang ticket: `/feedback/<id>`

- **Đầu trang:** `#12 · Tiêu đề`, loại, module, trạng thái, người gửi, ngày gửi, người xử lý, link "Trang đang mở" (bấm mở lại đúng trang đó trong portal).
- **Mô tả + ảnh:** ảnh hiện dạng hình nhỏ, bấm xem cỡ lớn.
- **Dòng trao đổi** theo thời gian:
  - bình luận của mọi người (kèm ảnh nếu có);
  - sự kiện tự ghi: "Admin A đổi trạng thái: Mới → Đang xử lý", "Admin A giao cho Nguyễn B".
- **Ô bình luận** cuối trang, đính kèm được tối đa 3 ảnh.
- **Người xử lý** có thêm ô đổi trạng thái.
- **Admin** có thêm ô đổi trạng thái, ô chọn người xử lý, nút Xóa ticket (spam, trùng).
- Mở trang thì ticket tính là "đã xem" với người gửi.

## 4. Quản lý góp ý: `/admin/feedback` (chỉ admin)

- Mục mới trong menu Admin: "Góp ý & báo lỗi", kèm số ticket đang ở trạng thái Mới.
- **Bảng:** số, tiêu đề, loại, module, người gửi, người xử lý, trạng thái, cập nhật cuối.
- **Lọc:** trạng thái, loại, module, người xử lý ("Chưa giao" / từng người), tìm theo tiêu đề.
- Bấm vào dòng mở trang ticket (mục 3), xử lý tại đó.

## 5. Quyền

| Việc | Người gửi | Người xử lý | Admin | Người khác |
|---|---|---|---|---|
| Gửi ticket | mọi tài khoản đang hoạt động | | | |
| Xem ticket, ảnh, bình luận | ✓ | ✓ | ✓ | ✗ |
| Bình luận, đính kèm ảnh | ✓ | ✓ | ✓ | ✗ |
| Đổi trạng thái | ✗ | ✓ | ✓ | ✗ |
| Giao người xử lý | ✗ | ✗ | ✓ | ✗ |
| Sửa tiêu đề / mô tả / loại / module | ✗ | ✗ | ✓ | ✗ |
| Xóa ticket | ✗ | ✗ | ✓ | ✗ |

- Không ai sửa được nội dung đã gửi (trừ admin). Muốn bổ sung thì viết bình luận.
- Bình luận và ảnh không sửa, không xóa được; xóa ticket thì mất cả.
- Tài khoản bị khóa không xem, không gửi được.
- Tất cả kiểm tra ở DB (RLS + trigger), server action chỉ kiểm tra dữ liệu nhập.

## 6. Migration 0054

`supabase/migrations/0054_feedback_tickets.sql`. Chỉ thêm, không đụng bảng cũ, không đụng billing.

1. **`feedback_tickets`:**
   - các cột: số tự tăng (`#12`), loại, tiêu đề, mô tả, module, trang đang mở, thông tin trình duyệt (`context`), trạng thái, người xử lý, người gửi, các mốc thời gian;
   - `last_activity_at` (bình luận / sự kiện mới nhất) và `creator_seen_at` (người gửi mở lần cuối) để hiện "Có cập nhật".
2. **`feedback_comments`:** bình luận (`comment`) và sự kiện (`status`, `assign`). Sự kiện chỉ do trigger ghi; người dùng không tự viết được.
3. **`feedback_attachments`:** ảnh của ticket hoặc của một bình luận. Chỉ PNG / JPEG / WebP, tối đa 5 MB.
4. **Bucket riêng `feedback`** (private, 5 MB, chỉ ảnh). Không có policy Storage: server kiểm tra quyền qua bảng rồi mới dùng service role, như bucket `documents`.
5. **RLS:**
   - Xem: người gửi, người xử lý, admin.
   - Gửi: chính mình, trạng thái Mới, chưa có người xử lý.
   - Sửa: theo bảng mục 5, kiểm tra bằng trigger `feedback_tickets_guard`. Trigger cũng ghi sự kiện, đặt `closed_at` khi Đã xong / Không làm, xóa `closed_at` khi mở lại.
   - Xóa: admin.
6. **Bình luận mới** cập nhật `last_activity_at`. Bình luận của chính người gửi tính luôn là đã xem.

**Đã chạy thử trên Postgres cục bộ** (47 trường hợp, đều đúng ý):
- **Gửi:**
  - Nhân viên gửi được.
  - Bị chặn: gửi thay người khác, gửi kèm trạng thái hoặc người xử lý, tiêu đề rỗng, loại sai.
- **Xem:**
  - Người khác, kể cả manager chưa được giao, không thấy.
  - Admin thấy.
  - Người được giao thấy ngay sau khi được giao.
- **Sửa:**
  - Người gửi không sửa được tiêu đề, trạng thái, người xử lý.
  - Người xử lý đổi được trạng thái; không đổi được người xử lý hay mô tả.
  - Người xử lý không đánh dấu "đã xem" thay người gửi được.
- **Bình luận và sự kiện:**
  - Không tự viết được sự kiện, không bình luận thay người khác, không bình luận rỗng.
  - Dòng trao đổi có đủ sự kiện giao người, đổi trạng thái và bình luận.
- **"Có cập nhật":** bật khi có hoạt động mới, tắt khi người gửi mở ticket hoặc tự bình luận.
- **Ảnh:**
  - Bị chặn: file PDF, ảnh 6 MB, gắn ảnh vào bình luận của người khác.
  - Người ngoài không thấy ảnh.
- **Đóng / mở lại:** `closed_at` có khi Đã xong, mất khi admin mở lại.
- **Tài khoản bị khóa:** không thấy, không gửi được.
- **Xóa:**
  - Người gửi không xóa được ticket.
  - Admin xóa ticket thì bình luận và ảnh mất theo.
- **Revert và chạy lại:** sạch.

## 7. Code dự kiến

- `lib/feedback/`:
  - `feedback.ts`: loại, trạng thái, module theo đường dẫn, kiểm tra ảnh. Logic thuần, có test.
  - `feedback-server.ts`: tải danh sách, ticket, dòng trao đổi.
- Actions `app/actions/feedback.ts` (`requireUser`; riêng việc của admin dùng `requireAdmin`):
  - `createFeedback`, `prepareFeedbackUpload` / `finishFeedbackUpload`;
  - `commentFeedback`, `setFeedbackStatus`, `assignFeedback`, `deleteFeedback`, `markFeedbackSeen`.
- Route `/api/feedback/attachments/[id]`: kiểm tra quyền qua RLS rồi trả ảnh (`nosniff`).
- Giao diện:
  - `components/feedback-button.tsx` (nút + hộp gửi, trong `TopNav`);
  - trang `app/(app)/feedback/` (danh sách, chi tiết);
  - `app/(app)/admin/feedback/`;
  - link "Góp ý của tôi" trong `UserMenu`.
- Messages vi + en, nhãn nhật ký (`feedback.created`, `feedback.commented`, `feedback.status_changed`, `feedback.assigned`, `feedback.deleted`), `lib/db/types.ts`.

## 8. Đã chốt (10/12/2026)

1. **Ảnh chụp màn hình:** em đề xuất người dùng **tự chụp rồi dán / chọn ảnh**, không chụp tự động.
   - Chụp tự động cần thêm thư viện vẽ lại trang (html2canvas…). Ảnh vẽ lại hay lệch (khung PDF, ảnh, font) và dễ chụp cả số liệu nhạy cảm mà người gửi không để ý.
   - Dán ảnh (Ctrl+V) nhanh gần bằng, và người gửi thấy rõ mình gửi gì.
2. **Người xử lý:** admin giao được cho **mọi tài khoản đang hoạt động** (ví dụ kế toán xử lý góp ý về bill). Người được giao xem, bình luận, đổi trạng thái ticket đó. Hay anh muốn chỉ admin/manager?
3. **Thông báo:** trước mắt chỉ trong web (chấm "Có cập nhật" trên nút, số ticket mới trong menu Admin). Gửi email / Zalo khi có ticket mới cần dịch vụ gửi thư riêng: để sau.
4. **Ai thấy ticket của ai:** chỉ người gửi, người xử lý, admin. Người khác không thấy, kể cả khi báo trùng lỗi. Admin gộp ticket trùng bằng cách đóng "Không làm" kèm bình luận "trùng #10".
5. **Nút trên thanh đầu trang:** hiện cho mọi người, kể cả tài khoản "Chỉ xem" (`billing_viewer`).
