# Thiết kế C1: tải lên nhiều loại file

Kế hoạch: `docs/ke-hoach-feedback-tp-2026-12.md` mục C1. Đã duyệt 09/12/2026. Migration `supabase/migrations/0051_document_file_types.sql`, quay lại: `supabase/revert/0051_document_file_types.revert.sql`.

## 1. Hiện trạng (đọc production, 09/12/2026)

- `documents.mime_type` có check `= 'application/pdf'`; bucket `documents` không đặt giới hạn dung lượng hay loại file.
- Form tải lên gửi file qua **server action** (giới hạn app 25 MB, `bodySizeLimit: "26mb"`).
- Route xem/tải (`/api/documents/[id]`, `/api/share/[token]`, `/api/share/folder/[token]`) đọc cả file rồi trả về với `Content-Type: application/pdf`.
- Production có 3 tài liệu, lớn nhất 120 KB.

**Vấn đề phát hiện:** Vercel giới hạn request gửi lên một function ở **4,5 MB** (vượt thì lỗi 413), response cũng 4,5 MB trừ khi trả dạng stream. Nghĩa là hiện nay file PDF trên 4,5 MB **không tải lên được** trên production dù app ghi 25 MB; chưa ai gặp vì file thật đều nhỏ. Muốn nhận 50 MB thì phải đổi cách tải.

## 2. Loại file

| Nhóm | Đuôi | MIME lưu | Kiểm tra phần đầu file | Xem trong trình duyệt |
| --- | --- | --- | --- | --- |
| PDF | .pdf | application/pdf | `%PDF-` | Có |
| Ảnh | .jpg .jpeg | image/jpeg | `FF D8 FF` | Có |
| | .png | image/png | `89 50 4E 47 0D 0A 1A 0A` | Có |
| | .webp | image/webp | `RIFF....WEBP` | Có |
| | .heic | image/heic | hộp `ftyp` + brand heic/heix/mif1/msf1 | Không (trình duyệt không hiển thị), tải về |
| Word | .doc | application/msword | OLE `D0 CF 11 E0 A1 B1 1A E1` | Tải về |
| | .docx | …wordprocessingml.document | ZIP `50 4B 03 04` | Tải về |
| Excel | .xls | application/vnd.ms-excel | OLE | Tải về |
| | .xlsx | …spreadsheetml.sheet | ZIP | Tải về |
| Nén | .zip | application/zip | ZIP | Tải về |
| | .rar | application/vnd.rar | `Rar!\x1A\x07` | Tải về |

- **Đuôi quyết định loại**, phần đầu file phải khớp nhóm của đuôi. File `.exe` đổi tên `.pdf`/`.docx` bị từ chối. Không nhận SVG, HTML, file chạy được (không có trong danh sách).
- MIME lưu vào DB lấy theo đuôi (không tin `file.type` của trình duyệt, HEIC thường báo rỗng).
- Giới hạn **50 MB**/file, bằng mức tối đa mỗi file của gói Supabase hiện tại.
- Code: `lib/documents/file-types.ts` (`FILE_TYPES`, `detectFileType(name, head)`), test với phần đầu file thật và file đổi đuôi.

## 3. Tải lên: thẳng từ trình duyệt lên Storage

Giống cách tải video Academy đang chạy (`createSignedUploadUrl` + `uploadToSignedUrl`):

1. **`prepareDocumentUpload`** (server action, `requireUser`): kiểm tra loại tài liệu, ô xác nhận, đuôi file, dung lượng khai báo ≤ 50 MB, quyền với dự án (RLS như hiện nay; tạo dự án mới nếu chọn "dự án mới" như hiện nay). Tạo mã file, đường dẫn `projectId/fileId.<đuôi>` và URL tải lên có chữ ký (service role, sau khi đã kiểm tra quyền).
2. Trình duyệt tải file thẳng lên bucket `documents` (không đi qua Vercel). Bucket tự chặn file > 50 MB và MIME ngoài danh sách (migration 0051).
3. **`finishDocumentUpload`** (server action, `requireUser`): kiểm tra lại quyền với dự án, đọc 64 byte đầu của file đã lên Storage để so phần đầu file, lấy dung lượng thật, rồi mới ghi dòng `documents` (RLS). Sai thì **xóa file vừa tải** và báo lỗi.

File bị bỏ dở giữa bước 2 và 3 (đóng tab) nằm lại trong Storage không có dòng `documents`. Liệt kê (chỉ đọc): `npx supabase db query --remote --read-only -f supabase/revert/list-orphan-documents.sql`; dọn thì làm sau khi anh xem.

## 4. Xem và tải

- 3 route trên lấy `Content-Type` theo `documents.mime_type`, luôn kèm `X-Content-Type-Options: nosniff`.
- PDF và ảnh (trừ HEIC): mở trong trình duyệt được (`inline`); loại khác **luôn** `attachment`, kể cả khi không có `?dl=1`.
- Trả về dạng **stream** (đọc từ Storage qua URL ký ngắn hạn rồi chuyển tiếp) để file > 4,5 MB tải được trên Vercel. Vẫn kiểm tra quyền và ghi nhật ký như cũ.
- Trang tài liệu và trang share: PDF dùng khung xem như cũ; ảnh hiện `<img>`; loại khác hiện thẻ "Không xem trước được loại file này" + nút Tải về.
- Bảng hồ sơ: biểu tượng theo nhóm (PDF, ảnh, Word, Excel, file nén).

## 5. Tên chuẩn

`buildCanonicalName` / `buildStoragePath` nhận thêm đuôi file (`…_YYYYMMDD_abcd.docx`). Tài liệu cũ giữ nguyên tên `.pdf`.

## 6. Ô xác nhận

Đổi chữ thành "Tôi xác nhận đây là tài liệu chính thức (bản đã ký nếu là văn bản cần ký)". Cột `signed_attested` giữ nguyên (vẫn bắt buộc `true`).

## 7. Hồ sơ công ty

Thêm `email`, `website`, `zalo` (chữ, mặc định rỗng) vào `company_profile`, sửa ở `/admin/company`. Dùng cho chân trang share ở C4/C6, **không** in lên HSTT (HSTT không đổi).

## 8. Migration 0051 (đã duyệt 09/12/2026)

1. Đổi check `documents_mime_type_check` sang danh sách 11 MIME ở mục 2.
2. Bucket `documents`: `file_size_limit` = 50 MiB, `allowed_mime_types` = cùng danh sách.
3. `company_profile` thêm 3 cột.

Không đụng bảng billing: `check-real-contracts.sql` không đổi. Trước/sau khi apply: `backup-billing-hstt.sql` (có `company_profile`), `check-real-contracts.sql`.

## 9. File sẽ sửa

- `lib/documents/file-types.ts` (mới) + test; `lib/documents/constants.ts` (50 MB); `naming.ts` + test.
- `app/actions/documents.ts` (prepare / finish thay `uploadDocument`); `app/(app)/documents/upload/upload-form.tsx`.
- `app/api/documents/[id]`, `app/api/share/[token]`, `app/api/share/folder/[token]` (Content-Type, inline/attachment, stream); `lib/documents/share.ts`, `folder-share.ts` (trả thêm `mime_type`).
- `app/(app)/documents/[id]/page.tsx`, `app/share/[token]/page.tsx`, trang folder share, `document-table.tsx` (biểu tượng).
- `/admin/company` (form + action + validation), `lib/db/types.ts`.
- `messages/vi.json`, `messages/en.json`; `scripts/` liệt kê file mồ côi (chỉ đọc).
- `next.config.ts`: hạ `bodySizeLimit` về mức cũ cần cho các action khác (tài liệu không gửi file qua action nữa).

## 10. Chưa làm trong C1

- File PDF của Academy (bài học, tài liệu khóa học) cũng đi qua server action nên cũng vướng giới hạn 4,5 MB. Em ghi lại để làm riêng.
- Dọn file mồ côi tự động.
