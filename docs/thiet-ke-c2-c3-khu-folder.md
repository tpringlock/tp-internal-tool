# Thiết kế C2 + C3: ba khu tài liệu và folder lồng nhau

Kế hoạch: `docs/ke-hoach-feedback-tp-2026-12.md` mục C2, C3 (bản 3). **Anh duyệt 09/12/2026**, chốt 4 câu hỏi mục 9 theo đề xuất. Migration `supabase/migrations/0052_document_folders.sql`, quay lại: `supabase/revert/0052_document_folders.revert.sql`.

Đã chốt 04/12/2026: khu Hành chính cho mọi tài khoản đang hoạt động xem; chỉ người được admin cấp quyền mới tải lên và tạo folder; xóa vẫn chỉ admin. Khu Khách hàng / Nhà cung cấp theo danh mục đối tác B2/B3, quyền xem giữ như hiện nay.

## 1. Hiện trạng (đọc production, 09/12/2026)

- Cây cố định 2 tầng: `clients` (đối tác) → `projects` (dự án = công trình từ B4) → `documents` (`project_id` bắt buộc).
- Quyền xem tài liệu: admin/manager xem hết; nhân viên xem tài liệu của dự án mình là thành viên (`project_members`). Tải lên: như quyền xem. Xóa: admin.
- Production: 163 đối tác, 3 dự án, **3 tài liệu**, 0 thành viên dự án, 1 link share folder. Chuyển dữ liệu rất nhẹ.
- Sau 0050 + B4, `projects` sẽ có thêm công trình nhập từ sheet CONG_TRINH (kế toán cũng tạo được dự án).
- File trong Storage nằm ở `<project_id>/<file_id>.<đuôi>`; bucket không có policy cho người dùng (mọi truy cập đi qua server sau khi kiểm tra quyền), nên đổi cách đặt đường dẫn không ảnh hưởng quyền.

## 2. Mô hình

```
Khu Hành chính                     Khu Khách hàng                  Khu Nhà cung cấp
├─ Pháp chế                        └─ Việt Panel (đối tác)          └─ Thép ABC (đối tác)
│  └─ Hồ sơ chứng từ                  ├─ [Dự án] Senci   ← folder gốc     └─ Hồ sơ năng lực
└─ Nhân sự                            │  └─ Nghiệm thu đợt 1
                                      └─ Hồ sơ pháp lý   ← folder cấp đối tác
```

Bảng mới **`document_folders`**:

| Cột | Ý nghĩa |
| --- | --- |
| `id` | uuid |
| `zone` | `admin` (Hành chính) / `customer` (Khách hàng) / `supplier` (Nhà cung cấp) |
| `client_id` | đối tác; trống ở khu Hành chính, bắt buộc ở 2 khu kia |
| `project_id` | dự án mà folder nằm trong; trống nếu không thuộc dự án nào |
| `parent_id` | folder cha; trống = folder cấp đầu |
| `name` | tên folder; **trống ở folder gốc của dự án** (hiện tên dự án, đổi tên dự án là folder đổi theo) |
| `depth` | cấp (folder đầu = 1), tối đa **6** |
| `created_by`, `created_at`, `updated_at` | |

Quy tắc (trigger trong DB, không tin dữ liệu gửi lên):

- Folder con **thừa hưởng** `zone`, `client_id`, `project_id` của cha. Nhờ vậy kiểm tra quyền chỉ cần đọc 1 dòng, không phải đi ngược lên cây.
- Mỗi dự án có đúng 1 **folder gốc** (`project_id` có, `parent_id` trống), tạo tự động khi tạo dự án (kể cả dự án kế toán tạo hay nhập từ Excel B4), luôn ở khu Khách hàng. Đổi đối tác của dự án thì các folder của dự án đổi theo.
- Bản 1 chỉ cho **đổi tên**: không đổi cha, không đổi khu/đối tác/dự án (nên không thể tạo vòng lặp). Chuyển folder / chuyển tài liệu sang chỗ khác: để sau.
- Tên không trùng (không phân biệt hoa thường) giữa các folder cùng cha. Xóa folder: admin, chỉ khi folder rỗng (không còn folder con, không còn tài liệu).

**`documents`** thêm `folder_id` (bắt buộc sau khi chuyển dữ liệu). `project_id` thành **có thể trống** và do trigger tự điền = `project_id` của folder, để các chỗ đang lọc theo dự án (bảng hồ sơ, share folder, số đếm) vẫn chạy với tài liệu trong dự án.

**`document_admin_uploaders`** (user_id, granted_by, granted_at): danh sách người được admin cấp quyền tải lên khu Hành chính.

## 3. Quyền

| | Khu Hành chính | Folder thuộc dự án (khu Khách hàng) | Folder cấp đối tác (không thuộc dự án), khu Khách hàng / NCC |
| --- | --- | --- | --- |
| Xem | mọi tài khoản đang hoạt động | admin, manager, thành viên dự án | admin, manager |
| Tải lên, tạo folder con, đổi tên | admin + người được cấp quyền | admin, manager, thành viên dự án | admin, manager |
| Tạo folder cấp đầu | admin + người được cấp quyền | (folder gốc tự tạo theo dự án) | admin, manager |
| Xóa tài liệu / folder rỗng | admin | admin | admin |
| Tạo link share 1 file | admin + người được cấp quyền | như hiện nay (admin, thành viên dự án) | như hiện nay (admin) |

- Manager **không tự động** được tải lên khu Hành chính (đúng chốt "chỉ người được admin cấp quyền"); admin cấp cho manager nếu cần. *(Câu hỏi 1)*
- Khu Hành chính ai cũng xem được, nên tạo link share công khai cho file Hành chính chỉ dành cho admin và người được cấp quyền, tránh nhân viên vô tình công khai giấy tờ pháp lý.
- Kế toán, Chỉ xem: ngoài khu Hành chính thì như nhân viên (thấy dự án mình là thành viên).

RLS dùng 2 hàm `security definer` mới:

- `private.can_view_folder(folder_id)`
- `private.can_upload_folder(folder_id)` (tải lên, tạo folder con, đổi tên)

Policy `documents_select` / `documents_insert` chuyển sang dùng 2 hàm này theo `folder_id`. Server action vẫn gọi guard ở dòng đầu và truy vấn bằng client có RLS như mọi chỗ khác.

## 4. Chuyển dữ liệu đang có

Trong migration 0052, chạy 1 lần:

1. Với mỗi dự án: tạo folder gốc (khu Khách hàng, đối tác của dự án).
2. `documents.folder_id` = folder gốc của dự án chứa nó; sau đó đặt `folder_id not null`.
3. File trong Storage **giữ nguyên đường dẫn**; file mới lưu ở `<folder_id>/<file_id>.<đuôi>`.

Production: 3 dự án → 3 folder gốc, 3 tài liệu được gắn folder. Link share 1 file và link share folder (theo đối tác) đang có vẫn mở được. Kiểm tra sau khi chạy bằng `supabase/revert/check-document-folders.sql` (chỉ đọc; trước khi chạy chỉ đếm tài liệu và dự án): tài liệu nào chưa có folder, folder nào sai đối tác/dự án so với dự án.

## 5. Giao diện

- **Thanh bên** (drawer dưới `lg` như hiện nay) chia 3 nhóm:
  - **Hành chính:** danh sách folder cấp đầu kèm số tài liệu.
  - **Khách hàng:** đối tác `is_customer` (như bây giờ).
  - **Nhà cung cấp:** đối tác `is_supplier`.
  Đối tác vừa là khách vừa là NCC hiện ở cả 2 nhóm, mỗi bên số tài liệu riêng.
- **Trang folder** `/documents/folders/[id]`:
  - breadcrumb: Khu › Đối tác › Dự án › folder cha › folder hiện tại (trên điện thoại rút gọn còn "‹ folder cha");
  - lưới folder con (tên, số tài liệu tính cả folder con);
  - bảng hồ sơ hiện có (`document-table.tsx`);
  - nút **Thêm folder**, **Đổi tên**, **Tải lên vào đây**, **Xóa folder** (admin, chỉ khi rỗng), chỉ hiện theo quyền (quyền thật kiểm tra ở server).
- **Trang đối tác** (`/documents/clients/[id]`, thêm `/documents/suppliers/[id]`): các thẻ dự án hiện nay thành thẻ folder (folder gốc dự án + folder cấp đối tác).
- **Trang khu Hành chính** `/documents/hanh-chinh`: lưới folder cấp đầu, nút Thêm folder.
- **Form tải lên:** ô chọn "Lưu vào folder" (có tìm kiếm, hiện đường dẫn đầy đủ, chỉ liệt kê folder mình được tải lên); mở từ trang folder thì chọn sẵn. Giữ lựa chọn "tạo dự án mới" như hiện nay.
- **Admin › Quyền tải lên Hành chính** (`/admin/document-access`, chỉ admin): danh sách tài khoản, bật/tắt quyền, ghi log.
- **Số đếm:** RPC mới đếm theo folder (đếm trong DB, không tải hết dòng về nên không vướng giới hạn 1000 dòng); số của folder cha cộng dồn folder con.
- Tìm kiếm và trang "Tất cả tài liệu": thêm đường dẫn folder dưới tên file.

**Loại tài liệu:** 8 loại hiện nay đều là giấy tờ hợp đồng. Em đề xuất thêm 3 loại dùng được ở mọi khu: **Quyết định**, **Giấy phép / chứng chỉ**, **Tài liệu khác**. *(Câu hỏi 2)*

**Tên chuẩn của file** (hiện `Đối tác_Loại_Dự án_Ngày_mã.đuôi`):

- folder trong dự án: giữ nguyên;
- folder cấp đối tác: `Đối tác_Loại_<folder cấp đầu>_Ngày_mã`;
- khu Hành chính: `Hành chính_Loại_<folder cấp đầu>_Ngày_mã`.

## 6. Share

- Link share 1 file: giữ nguyên, chạy với mọi khu (quyền tạo như bảng mục 3).
- Link share folder hiện nay (theo đối tác): giữ nguyên ý nghĩa = mọi tài liệu của đối tác đó **ở khu Khách hàng**, nhóm theo folder cấp đầu. Không bao giờ lộ tài liệu khu NCC hay Hành chính.
- Share theo từng folder, link ngắn, giao diện TP: làm ở C4/C6 ngay sau, dựa trên bảng folder này.

## 7. Migration 0052 (đã duyệt 09/12/2026)

`supabase/migrations/0052_document_folders.sql`, chỉ thêm, không xóa cột/bảng nào. Đã chạy thử trên Postgres cục bộ (bảng giả lập tối thiểu): chuyển dữ liệu, RLS theo từng vai trò, revert, chạy lại.

1. Enum `doc_type` thêm `decision`, `license`, `other` (nếu anh duyệt câu hỏi 2).
2. Bảng `document_folders` + index + trigger thừa hưởng/kiểm tra + RLS.
3. Bảng `document_admin_uploaders` + RLS (đọc: admin hoặc chính mình; ghi: admin).
4. Trigger trên `projects`: tạo folder gốc khi thêm dự án, đổi đối tác thì folder đổi theo (`security definer`, vì kế toán cũng tạo dự án).
5. `documents.folder_id` + trigger điền `project_id`; `project_id` bỏ `not null`; chuyển dữ liệu (mục 4); `folder_id` đặt `not null`.
6. Hàm `private.can_view_folder`, `private.can_upload_folder`; thay policy `documents_select`, `documents_insert`, `share_links_insert`.
7. RPC đếm: `document_folder_stats()` (theo folder), `document_counts_by_partner_zone()` (thanh bên); `document_counts_by_client()` viết lại để đi qua folder (cùng chữ ký, code cũ vẫn chạy).

Revert viết tay `0052_document_folders.revert.sql`: trả policy cũ, bỏ cột/bảng mới (chỉ chạy được khi chưa có tài liệu nằm ngoài dự án, vì `project_id` phải `not null` lại).

Không đụng bảng billing, không đổi `check-real-contracts.sql`.

## 8. Ngoài phạm vi (để sau)

- Chuyển tài liệu/folder sang chỗ khác, kéo thả.
- Cấp quyền xem theo từng folder cho từng người (hiện quyền theo khu + thành viên dự án).
- Thùng rác / khôi phục folder đã xóa.

## 9. Câu hỏi đã chốt (09/12/2026: theo đề xuất)

1. **Manager và khu Hành chính:** manager có tự động được tải lên khu Hành chính không? Em đề xuất **không**, admin cấp riêng (đúng chốt 04/12).
2. **Loại tài liệu:** thêm Quyết định, Giấy phép / chứng chỉ, Tài liệu khác? Hay anh muốn danh sách khác cho khu Hành chính?
3. **Khu Nhà cung cấp:** chỉ admin + manager xem và tải lên (NCC không có dự án nên không có "thành viên"). Kế toán có cần xem khu NCC không? Em đề xuất để sau, cấp quyền theo folder ở đợt sau nếu cần.
4. **Độ sâu tối đa 6 cấp** có đủ không?

## 10. Kiểm tra

- Vitest: hàm thuần dựng cây folder, breadcrumb, cộng dồn số đếm, tên chuẩn theo khu.
- Trên DB dev (tài khoản TEST): nhân viên thường xem được Hành chính nhưng không tải lên; nhân viên được cấp quyền tải lên/tạo folder được; nhân viên không là thành viên không thấy folder dự án; manager không thấy nút tải lên khu Hành chính khi chưa được cấp; employee không xóa được; share folder đối tác không chứa tài liệu NCC/Hành chính.
- Thử gọi thẳng PostgREST bằng tài khoản nhân viên (bỏ qua UI) để chắc RLS chặn: thêm tài liệu vào folder Hành chính, tạo folder trong dự án không phải của mình, đổi `parent_id`.
- Màn hình 375px không cuộn ngang.
