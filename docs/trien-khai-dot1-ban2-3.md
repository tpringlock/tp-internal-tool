# Đưa đợt 1 bản 2 + bản 3 lên production (migration 0050–0054, kèm 0058)

> **Đã làm 15/12/2026.** Dry-run đúng 6 file, apply xong, `main` = `fbe51d4` đã deploy. Kiểm tra DB sau khi apply đều đạt (xem `CLAUDE.md`, mục Trạng thái 15/12/2026). Giữ file này làm mẫu cho lần sau.

> ⚠ Mọi lệnh `--linked` / `--remote` dưới đây chạy trên **PRODUCTION** (`surnokungqebqzzlyrsz`).
> Backup để ở `~/tp-backups/` (Mac) hoặc `C:\Users\Admin\tp-backups\` (Windows), **không** để trong repo.
> `npx supabase db push --remote` do anh tự chạy. Em chỉ chạy các lệnh đọc (`--read-only`) khi anh bảo.

## Gồm những gì

Nhánh `dev` hiện có các PR #15–#22 chưa vào `main`:

| Migration | Việc | Đụng dữ liệu cũ |
|---|---|---|
| `0050_partners.sql` | B2–B4: danh mục đối tác dùng chung, Bên A chuyển sang `billing_contract_hstt.client_id`, `billing_customers` khóa ghi, `billing_contracts.project_id` | Có: ghép Bên A với đối tác (`billing_customers`, `clients`, `billing_contract_hstt`). Không đổi `updated_at` của hợp đồng, nên mốc md5 giữ nguyên |
| `0051_document_file_types.sql` | C1: 11 loại file, bucket `documents` 50 MB, `company_profile` thêm email / website / Zalo | Chỉ đổi cấu hình bucket |
| `0052_document_folders.sql` | C2 + C3: ba khu + folder lồng nhau; mỗi dự án có 1 folder gốc, mọi tài liệu gắn vào folder gốc | Có: tạo folder gốc, điền `documents.folder_id` |
| `0053_share_short_links_bundles.sql` | C4 + C6: mã link ngắn cho link đang có, bảng chia sẻ nhiều file | Có: điền `short_code` cho link share cũ (link `/share/...` cũ vẫn mở được) |
| `0054_feedback_tickets.sql` | F1: ticket góp ý, bình luận, ảnh, bucket `feedback` | Không |
| `0058_billing_contract_import.sql` | Nhập hợp đồng bằng Excel (PR #28, duyệt 15/12/2026): chỉ thêm hàm `billing_import_contracts`, cần 0050 | Không |

0050–0054 đã chạy trên DB dev bằng `npm run dev-db:migrate` (lần lượt theo từng PR) và kiểm tra lại sau khi chạy (10/12/2026: `check-partners-migration.sql`, `check-document-folders.sql`, chỉ đọc, đều sạch).

**Code cũ trên `main` chạy tiếp được sau khi apply**, trừ một chỗ: trang `/billing/customers` cũ không lưu được Bên A nữa (0050 khóa ghi `billing_customers`). Vì vậy apply xong thì deploy code mới ngay, trong cùng buổi, ngoài giờ làm việc.

**Code mới cần đủ 0050–0054**, nên phải apply trước rồi mới deploy.

## Các bước

| # | Việc | Lệnh / cách làm | Đạt khi |
|---|---|---|---|
| 1 | Chọn giờ vắng | Báo team không sửa Bên A / đối tác / tài liệu trong khoảng 30 phút | – |
| 2 | Backup trước | Chạy từng lệnh ở mục "Backup" bên dưới, đuôi tên file `-truoc0050` | Mỗi file JSON có dữ liệu |
| 3 | Kiểm tra mốc trước | `npx supabase db query --linked --read-only -f supabase/revert/check-real-contracts.sql` | Đúng mốc trong `CLAUDE.md`: `real_contracts` = 2, `contracts_md5` = `9267f905…`, `items_md5` = `847f33c3…`, `excluded_md5` = `9b5309eb…` (`real_calculations` có thể đã tăng) |
| 4 | Lấy code | `git switch main && git pull`, rồi `git merge origin/dev` (hoặc merge PR `dev` → `main` trên GitHub nhưng **chưa** để Vercel deploy: xem bước 7) | `supabase/migrations/` có 0050–0054 và 0058 (0057 nằm ở `supabase/drafts/` cho tới khi được duyệt) |
| 5 | Dry-run | `npx supabase db push --remote --dry-run` | Chỉ liệt kê đúng 6 file 0050–0054 + 0058, dòng `Target:` là `surnokungqebqzzlyrsz` |
| 6 | Apply | `npx supabase db push --remote` | Báo đã apply 6 file |
| 7 | Deploy code | `git push origin main` (Vercel tự build Production) | Vercel báo Ready |
| 8 | Kiểm tra sau | Mục "Kiểm tra sau khi apply" | Mọi dòng đạt |
| 9 | Báo team | Hướng dẫn ngắn: Đối tác, ba khu tài liệu, link share mới, nút Góp ý | – |
| 10 | Điền thông tin công ty | `/admin/company`: email, website, Zalo (hiện ở trang share công khai) | Trang `/s/<mã>` hiện đủ liên hệ |

**Số 0055–0057 để trống:** sau khi 0058 đã apply, lúc đưa 0055 / 0056 / 0057 lên thì `db push` báo có file "nằm trước migration cuối cùng trên DB" và dừng. Khi đó dry-run lại với `--include-all` (`npx supabase db push --remote --dry-run --include-all`), kiểm tra chỉ có đúng các file mới, rồi apply với cùng cờ.

Bước 4 và 7: nếu merge PR `dev` → `main` trên GitHub thì Vercel deploy ngay. Khi đó làm bước 5–6 **trước** khi bấm merge.

## Backup (chỉ đọc)

```bash
mkdir -p ~/tp-backups
```

```bash
npx supabase db query --linked --read-only -f supabase/revert/backup-partners.sql > ~/tp-backups/partners-truoc0050.json
```

```bash
npx supabase db query --linked --read-only -f supabase/revert/backup-billing-hstt.sql > ~/tp-backups/billing-hstt-truoc0050.json
```

```bash
npx supabase db query --linked --read-only -f supabase/revert/backup-billing.sql > ~/tp-backups/billing-truoc0050.json
```

```bash
npx supabase db query --linked --read-only -f supabase/revert/backup-billing-debt-history.sql > ~/tp-backups/billing-debt-history-truoc0050.json
```

```bash
npx supabase db query --linked --read-only -f supabase/revert/check-real-contracts.sql > ~/tp-backups/check-real-contracts-truoc0050.json
```

Sau khi apply, chạy lại cùng các lệnh với đuôi `-sau0054`.

## Kiểm tra sau khi apply

| Kiểm tra | Lệnh | Đạt khi |
|---|---|---|
| Hợp đồng thật | `check-real-contracts.sql` | Giống hệt bước 3 |
| Bên A | `npx supabase db query --linked --read-only -f supabase/revert/check-partners-migration.sql` | `bena_field_diffs` rỗng, `contracts_without_client` = 0, `mismatched_links` = 0 (HSTT in Bên A y như trước) |
| Tài liệu và folder | `npx supabase db query --linked --read-only -f supabase/revert/check-document-folders.sql` | Các mục `*_mismatch` và `projects_without_root` rỗng; `project_roots` = `projects` |
| Tính lại bill | `npx tsx scripts/billing-verify-recalc.mts --project=surnokungqebqzzlyrsz` | 0 khác biệt |
| Trang thật (chỉ xem) | `/partners`, `/documents/hanh-chinh`, một trang khách hàng, `/admin/shares`, `/admin/feedback`; tải lại HSTT Việt Panel kỳ 09/2026 | Mở được; HSTT sau thuế **800.796.900đ** |
| Link share cũ | Mở một link `/share/<token>` đã gửi khách trước đây | Vẫn mở được, có giao diện TP mới |

## Nếu hỏng

- **Code lỗi, DB ổn:** Vercel → Deployments → bản trước → **Instant Rollback**. Code cũ chạy được trên DB mới (trừ sửa Bên A ở `/billing/customers`).
- **Migration lỗi giữa chừng:** mỗi file chạy trong một transaction, file lỗi tự hủy, các file trước nó đã apply vẫn giữ. Chụp lỗi gửi em, không chạy lại khi chưa rõ nguyên nhân.
- **Cần gỡ hẳn:** chạy file revert theo thứ tự ngược 0054 → 0050 trong `supabase/revert/` (đọc ghi chú đầu mỗi file trước; 0054 cần xóa ảnh trong bucket `feedback` trước). Dữ liệu tạo sau khi apply (ticket, bộ chia sẻ, folder mới) sẽ mất.

## Sau khi lên

- Cập nhật mốc `check-real-contracts.sql` trong `CLAUDE.md` nếu có thay đổi.
- Đánh dấu checklist `docs/checklist-dot1-2026-12.md` mục "Kiểm tra và đưa lên" của bản 2 và bản 3.
- Thử dán một link `/s/<mã>` vào Zalo: phải thấy tiêu đề + ảnh xem trước (dev-internal không thử được vì có đăng nhập Vercel).
