@AGENTS.md

# TP Internal Tool — hướng dẫn cho Claude Code

Portal nội bộ của Ringlock TP (ringlocktp.vn). Một app Next.js duy nhất, gồm 4 module:

| Module                | Route        | Ai vào được                                            |
| --------------------- | ------------ | ------------------------------------------------------ |
| Quản lí tài liệu      | `/documents` | mọi người: khu Hành chính ai cũng xem; khu Khách hàng / NCC: employee chỉ thấy dự án mình là thành viên |
| TP Academy            | `/academy`   | mọi người                                              |
| Tính hóa đơn tự động  | `/billing`   | admin + accountant; billing_viewer chỉ xem và tải HSTT (trang `/billing/compare`: chỉ admin) |
| Admin Panel           | `/admin/*`   | admin + manager (users, activity, docs: chỉ admin)     |
| Đối tác (danh mục chung) | `/partners` | admin, manager, kế toán sửa; billing_viewer chỉ xem (không phải module, link từ Admin và Billing) |

## Stack

- Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind v4, lucide-react.
- Supabase: Postgres + Auth + Storage, gọi bằng `@supabase/ssr` / `supabase-js`. **Không dùng Prisma.**
- next-intl (hiện chỉ bật locale `vi`, nhưng `messages/en.json` vẫn phải giữ đồng bộ).
- zod, vitest. Form dùng `useFormAction` + server action (không dùng react-hook-form).
- UI kit tự viết trong `components/ui/`. **Không dùng shadcn/Radix**, đừng cài thêm thư viện UI.
- Next 16 có thay đổi lớn: `middleware.ts` đổi thành `proxy.ts`, `params`/`searchParams` là Promise. Khi không chắc API, đọc `node_modules/next/dist/docs/` trước khi viết (xem AGENTS.md).

## Lệnh

```bash
npm run dev          # dev server
npx tsc --noEmit     # typecheck (lỗi "LayoutProps" tự hết sau khi chạy dev/build 1 lần)
npm run lint         # ESLint
npm test             # vitest
npm run build        # build production
```

Trước khi báo xong việc: chạy `npx tsc --noEmit`, `npm run lint`, `npm test`. Việc lớn thì chạy thêm `npm run build`.
Lint hiện có sẵn 2 lỗi cũ ("Cannot create components during render" ở academy/my-courses). Đó là nợ cũ, chỉ được phép không thêm lỗi mới.

## Cấu trúc

- `app/(app)/`: các trang cần đăng nhập. `layout.tsx` render `TopNav` (logo + `ModuleSwitcher` + `UserMenu`) và `AppMain`.
  - `AppMain` (`components/app-main.tsx`): `/documents/*` full-width, không breadcrumb. Các module khác nằm trong container `max-w-6xl` và có `PageHeader` (breadcrumb).
  - `documents/layout.tsx`: sidebar khách hàng (`client-sidebar.tsx`). `documents/document-table.tsx` là bảng hồ sơ dùng chung.
  - `admin/layout.tsx`: guard `requireContentManager()` + `AdminNav`.
  - `billing/layout.tsx`: guard `requireBillingViewer()` + `BillingNav`. Trang billing dùng `requireBillingViewer()` và ẩn nút sửa theo `canEditBilling()`; mọi action ghi dùng `requireBillingUser()` (admin + kế toán), `lib/auth/billing-guards.test.ts` kiểm tra điều này. Chi tiết module ở `docs/billing-module.md`, quy tắc nghiệp vụ ở `docs/billing-rules.md`.
- `app/(auth)/`: login, quên mật khẩu, đặt lại mật khẩu.
- `app/actions/*.ts`: server actions (mỗi domain 1 file). `app/api/*`: route handlers (tải file, stream video, share link, MISA sync).
- `lib/auth/dal.ts`: `getSessionUser`, `requireUser`, `requireContentManager`, `requireBillingUser`, `requireAdmin` (server-only). `lib/auth/roles.ts`: `canManageContent`, `canUseBilling` (client-safe).
- `lib/app-modules.ts`: danh sách module cho switcher. Thêm module mới thì sửa ở đây và thêm key `AppModules.<id>` trong messages.
- `lib/db/types.ts`: kiểu DB viết tay, **phải cập nhật cùng lúc với migration**.
- `supabase/migrations/NNNN_*.sql`: schema + RLS, đánh số tăng dần. `supabase/revert/`: file revert viết tay (không phải migration, không để `db push` chạy).
- `lib/billing/`: module tính tiền thuê (engine, parser MISA, xuất Excel) + helper của app. **Không sửa logic `engine.ts`, `misa-parser.ts`, `dates.ts`, `merge-ledgers.ts` khi chưa hỏi chủ dự án.**

## Mô hình dữ liệu

- `clients` (đối tác, = "công ty" bên Tài liệu, = Bên A của HSTT từ 0050) → `projects` (dự án, = "thư mục") → `documents` (tài liệu chính thức; PDF, ảnh, Word, Excel, ZIP/RAR từ 0051). Từ 0050 `clients` là **danh mục đối tác dùng chung** (B2): thêm cột Bên A, `is_customer` / `is_supplier`, quan hệ NCC; mã duy nhất không phân biệt hoa thường, MST duy nhất. Sửa ở `/partners` (`requirePartnerEditor`: admin, manager, kế toán; `requirePartnerViewer` thêm billing_viewer), nhập Excel qua RPC `partners_import` (`lib/partners/`). Thiết kế: `docs/thiet-ke-b2-b4-doi-tac.md`.
- **Khu và folder (C2 + C3, 0052):** `document_folders` (cây, `zone` = `admin` Hành chính / `customer` / `supplier`; folder con thừa hưởng zone/đối tác/dự án; mỗi dự án có 1 folder gốc `name` null do trigger tạo; chỉ đổi tên, chưa chuyển chỗ; tối đa 6 cấp). `documents.folder_id` bắt buộc, `project_id` do trigger điền theo folder (null ngoài dự án). Quyền: `private.can_view_folder` / `can_upload_folder`, mirror ở `lib/documents/folders.ts` (`canUploadToFolder`…). Hành chính: mọi tài khoản xem; tải lên/tạo folder/share file chỉ admin + `document_admin_uploaders` (trang `/admin/document-access`). Folder cấp đối tác (không thuộc dự án): admin + manager. Route: `/documents/hanh-chinh[/<folder>]`, `/documents/{clients,suppliers}/<đối tác>[/folders/<folder>]`. Thiết kế: `docs/thiet-ke-c2-c3-khu-folder.md`.
- `project_members`: employee chỉ thấy dự án/tài liệu của dự án mình là thành viên. RLS `project_members` chỉ cho admin đọc toàn bộ.
- `profiles.role`: `employee` | `manager` | `accountant` | `billing_viewer` | `admin`. `billing_viewer` ("Chỉ xem", 0033/0034) xem được toàn bộ `/billing`, tải file và xuất Excel, không sửa gì; ngoài billing như employee. Role ban đầu lấy từ `app_metadata` (xem migration 0023). `accountant` (kế toán, 0026) chỉ mở thêm `/billing`, không vào Admin Panel; mỗi người chỉ có 1 role.
- Academy: `courses` → `chapters` → `lessons` (+ quiz, notes, files, progress).
- `misa_*`: cache dữ liệu từ MISA AMIS (read-only), xem `docs/misa-integration.md`.
- Billing: `billing_contracts` (1 hợp đồng = 1 kho MISA) → `billing_price_lines` (0036: 1 dòng = 1 mã VT; `ten_vt`/`dvt` theo MISA, `print_name`/`print_dvt` ghi đè khi in HSTT, đơn giá 0 = không tính tiền; gộp thành `ContractConfig` bằng `lib/billing/price-lines.ts`), `billing_price_imports` (nhật ký nhập Excel), `billing_excluded_ranges`, `billing_misa_uploads` (file ở bucket private `billing`) + `billing_misa_month_files` (0035: file theo tháng, phiên bản, 1 bản đang dùng/tháng), `billing_rent_calculations` (nháp → xác nhận → hủy; `total_amount numeric(20,4)`). `billing_contract_items` / `billing_excluded_codes` đã **khóa ghi** từ 0037, chỉ giữ để quay lại. RLS: đọc `private.is_billing_viewer()`, ghi `private.is_billing_user()`.
- HSTT (0038): `company_profile` (Bên B, 1 dòng id=1, chỉ admin sửa), `billing_customers` (Bên A cũ; **khóa ghi từ 0050**, Bên A nằm ở `clients` qua `billing_contract_hstt.client_id`), `billing_contract_hstt` (1:1 hợp đồng: Bên A, loại/ngày ký, dự án, câu Căn cứ, VAT, `opening_debt` + `opening_debt_month`), `billing_transport_prices`, `billing_contract_advances`, `billing_period_inputs` + `billing_period_transport` + `billing_period_deductions` (dữ liệu kỳ theo hợp đồng + `period_from`). Tiền là `bigint` (VND nguyên).
- **Dữ liệu giả định** (`is_demo = true`, tên "[GIẢ ĐỊNH] ", đơn giá Excel, chỉ để đối chiếu): ẩn trừ khi bật công tắc, không bao giờ xác nhận được. Seed/xóa: `npm run seed:gia-dinh -- --project=<ref>` / `npm run seed:gia-dinh:xoa -- --project=<ref>` (trên project thật phải thêm `--production`). Kiểm tra hợp đồng thật trước/sau: `supabase/revert/check-real-contracts.sql`.

## Quy tắc bắt buộc

### Bảo mật và phân quyền

- **Mọi server action / route handler đều phải gọi guard ở dòng đầu**: `requireUser`, `requireContentManager`, `requireBillingUser` hoặc `requireAdmin`. Ẩn nút trên UI không phải là phân quyền.
- Truy vấn dữ liệu bằng `createClient()` từ `lib/supabase/server.ts` để RLS được áp dụng.
- `createAdminClient()` (service role, bỏ qua RLS) chỉ dùng **sau khi đã kiểm tra quyền**, và chỉ cho Storage, tạo user Auth, hoặc log truy cập share link.
- Xóa client/project/document chỉ admin được làm. Manager được tạo/sửa client, project và nội dung academy.
- Khi thêm bảng mới: viết migration mới kèm RLS (bật RLS + policy dùng `private.is_admin()`, `private.is_content_manager()`, `private.is_project_member()`).
- **Không bao giờ sửa migration đã có**. Luôn tạo file mới với số tiếp theo.
- Không đọc, in ra hay commit `.env*` (trừ `.env.example`).
- ⚠ `.env.local` đang trỏ tới **PRODUCTION** (`surnokungqebqzzlyrsz`). `npm run dev`, script seed và `supabase db query --linked` đều chạm dữ liệu thật: hỏi trước khi ghi.
- Môi trường thử nghiệm (E0, `docs/moi-truong-dev.md`): DB dev riêng + `dev-internal.ringlocktp.vn` (nhánh `dev`, Vercel Preview). Khóa dev nằm trong `.env.dev` (chỉ `npm run dev-db:migrate` / `dev-db:seed` đọc, cả hai từ chối project thật). Quy trình: nhánh tính năng → PR vào `dev` → thử trên dev-internal → PR `dev` → `main`. Dữ liệu dev là tài khoản/dữ liệu TEST và file MISA giả (`lib/billing/fake-misa.ts`); không copy dữ liệu thật sang dev. Script ghi chạy được trên DB thật (`seed:gia-dinh`, `import-clients.mjs`) cần cờ `--production` (`lib/dev/target.ts`).
- `supabase/revert/0032_billing_demo_and_decimal.revert.sql` chỉ để dự phòng. Dọn dữ liệu giả định thì chỉ dùng `seed:gia-dinh:xoa`, **không** chạy file revert (code cần schema 0032).

### Server actions

- Validate input bằng zod (`lib/validation.ts`), trả về `FormState` (`{ error?, success?, fieldErrors? }` từ `app/actions/auth.ts`).
- Ghi log bằng `logActivity(supabase, { action: "<entity>.<verb>", ... })`.
- Sau khi thay đổi dữ liệu tài liệu, dự án hoặc khách hàng: gọi `revalidatePath("/documents", "layout")` (sidebar và số đếm nằm trong layout), cùng với các path admin liên quan.
- Khi xóa: `.delete().select(...)` để biết RLS có lọc mất dòng nào không.

### UI

- Label và text hiển thị đều qua next-intl (`useTranslations` / `getTranslations`). Thêm key vào **cả** `messages/vi.json` **và** `messages/en.json`.
- Màu chính: `text-primary` / `bg-primary` / `hover:bg-primary-hover` (#0b76ba, trùng màu logo). Nền `bg-background`.
- Dùng `cn()` từ `lib/utils.ts`. Icon dùng lucide-react.
- Dropdown dùng `components/ui/dropdown-menu.tsx`, modal dùng `components/ui/dialog.tsx`, toast dùng `components/ui/toast.tsx`.
- Bảng: class `responsive-table` + `data-label` trên mỗi `td` để tự thành card trên mobile. Ô hành động không có `data-label`.
- Header sticky cao 64px: phần tử sticky bên dưới dùng `top-16` hoặc `top-24`.
- Mobile-first: không được có cuộn ngang ở 375px. Sidebar chuyển thành drawer dưới `lg` (AdminNav dưới `md`).
- Ngày giờ dùng `formatDate` / `formatDateTime` / `formatBytes` / `formatVND` trong `lib/format.ts` (đã cố định timezone ICT để tránh hydration mismatch). Số lượng/đơn giá/tiền của billing dùng `formatNumber` (kiểu Việt Nam, chỉ hiện phần lẻ khi có).
- Text trong messages đi qua ICU (next-intl): không viết `<<…>>` hay `<` trần (bị hiểu là thẻ). `lib/messages.test.ts` kiểm tra vi/en đồng bộ key và parse được.
- Theo quy tắc React 19 / eslint: không `setState` đồng bộ trong `useEffect`. Nếu cần reset state khi prop hoặc pathname đổi thì so sánh ngay trong lúc render.

### Code style

- File dùng line ending **LF** (repo lưu LF trong index; `.gitattributes` ép `eol=lf` trên mọi hệ điều hành, kể cả Windows). Đừng chuyển sang CRLF.
- Comment trong code viết tiếng Anh, text UI viết tiếng Việt.
- Ưu tiên Server Components. Chỉ dùng `"use client"` khi cần state, event hoặc hook trình duyệt.
- Thêm test vitest cho logic thuần mới (đặt `*.test.ts` cạnh file).

## Lưu ý đã biết

- Supabase giới hạn mặc định 1000 dòng mỗi query. Số đếm hồ sơ ở `documents/layout.tsx` và trang khách hàng đang tính bằng cách tải hết các dòng, nên sẽ sai khi vượt 1000 (nên chuyển sang RPC đếm).
- `package-lock.json` từng lệch với `package.json`. Nếu `npm ci` lỗi thì chạy `npm install` rồi commit file lock.

## Cách làm việc

- Việc lớn (nhiều file, đụng DB/RLS): lên kế hoạch trước, liệt kê file sẽ sửa và migration cần có, chờ duyệt rồi mới code.
- Không tự `git push`, không chạy `supabase db push` lên project thật. Migration để người dùng tự apply.
- Chưa có backup (Supabase free). Cân nhắc nâng Pro trước khi billing dùng dữ liệu thật.
- **`supabase db push` luôn apply TẤT CẢ file đang chờ** trong `supabase/migrations/`, không có cách chọn từng file. Trước khi push: `npx supabase db push --remote --dry-run` (lệnh đầy đủ; từ CLI bản 12/2026 **phải có `--remote`**, thiếu thì lệnh nhắm vào DB local trên Docker) phải liệt kê đúng và chỉ những file đã duyệt, dòng `Target:` ghi project `surnokungqebqzzlyrsz`. File chưa duyệt thì không để trong thư mục `migrations/` (đặt ở nơi khác, ví dụ `supabase/drafts/`, cho tới khi được duyệt).
- Cuối việc: tóm tắt file đã sửa, những chỗ kiểm tra quyền đã thêm, và các lệnh kiểm tra đã chạy.

## Billing – quy tắc bắt buộc

- ⚠ `.env.local` trỏ tới **PRODUCTION** (`surnokungqebqzzlyrsz`). DB dev chỉ dùng qua `.env.dev` / dev-internal (`docs/moi-truong-dev.md`). `npm run dev`, mọi script và `supabase db query --linked` đều chạm dữ liệu thật: **mọi lệnh ghi lên DB phải hỏi trước** (đọc thì được).
- Migration:
  - gửi SQL cho chủ dự án duyệt trước;
  - backup (`supabase/revert/backup-billing.sql`, `backup-billing-gd1.sql`, `backup-billing-hstt.sql` (HSTT 0038 + mẫu kỳ 0040, có dữ liệu thật Bên A/B, dữ liệu kỳ), `backup-billing-debt-history.sql` (0047), `backup-partners.sql` (0050), `backup-billing-quantities.sql` (0057)) và `check-real-contracts.sql` (so MD5) **trước và sau** khi apply. Các file backup chỉ đọc (`npx supabase db query --linked --read-only -f …`); output để ở `~/tp-backups/` (máy Mac) / `C:\Users\Admin\tp-backups\` (máy Windows), không để trong repo;
  - `npx supabase db push --remote` do chủ dự án tự chạy; `--dry-run` phải chỉ liệt kê đúng file mới.
- Không sửa 4 file lõi: `lib/billing/engine.ts`, `misa-parser.ts`, `dates.ts`, `merge-ledgers.ts`.
- Không chạy `supabase/revert/0032_billing_demo_and_decimal.revert.sql`. Dọn dữ liệu giả định chỉ bằng `npm run seed:gia-dinh:xoa -- --project=surnokungqebqzzlyrsz --production`.
- Không sửa giá hợp đồng Việt Panel thật (`vietpanel-senci`, kho `VIETPANEL-01`). Số chuẩn: kỳ 08/2026 (26/07→25/08) = **806.342.923đ** (tiền thiết bị); HSTT kỳ 09/2026 sau thuế = **800.796.900đ** (thiết bị 656.478.611, khớp bản làm tay). Sau mọi thay đổi đụng giá/tính tiền: `npx tsx scripts/billing-verify-recalc.mts --project=surnokungqebqzzlyrsz` phải ra **0 khác biệt**.
- Không tự `git push`. Dữ liệu tạo khi test đặt tiền tố **"TEST"** và liệt kê lại để xóa.
- **Mốc `check-real-contracts.sql`** (22/12/2026, trước/sau 0057): `real_contracts` = 2, `contracts_md5` = `acbcbd588ed8be43ee5e2fd259652a21`, `items_md5` = `847f33c34875e21e4b8e41b2e8839264`, `excluded_md5` = `9b5309eb401e895b097cd9b983e6ffff`, `real_calculations` = 28 (số này tăng khi kế toán lưu bản tính mới, md5 thì không được đổi). `contracts_md5` đổi từ `9267f905…` (mốc 07/12) chỉ vì kế toán nhập hợp đồng Thacons thật vào `thacons-01` ngày 16/12 (đã so từng dòng với backup, Việt Panel không đổi). Trước đó đổi từ `937f2839…` (mốc 06/10) chỉ vì `updated_at` của Việt Panel: 02/12 15:25 có người bấm Lưu hợp đồng (không đổi trường nào) rồi lưu bảng giá 16 dòng; giá không đổi (`billing-verify-recalc` khớp). Trước/sau mỗi migration phải ra đúng mốc này (trừ khi chủ dự án chủ động sửa hợp đồng thật). Riêng hàng Việt Panel vẫn có md5 = `0390eeadc39371b91175ee1d91438e5a` (mốc cũ 03/10, khi chỉ có 1 hợp đồng).
  - Lý do đổi mốc: `thacons-01` (kho `THACONS-01`, Số HĐ `TEST-HD-1`, khách `TEST KH`) từng là **hợp đồng test E2E ngày 06/10/2026**. App không xóa được (bản tính đã hủy/đã xác nhận không xóa được, FK `on delete restrict`) nên giữ lại theo thiết kế audit. Không xóa bằng SQL.
  - **Từ 14/12/2026 `thacons-01` là hợp đồng Thacons THẬT** (anh duyệt): `THACONS-01` chính là kho thật của Thacons trên MISA, và mỗi kho chỉ gắn được 1 hợp đồng (`unique (misa_kho, is_demo)`). Kế toán sửa trên web (số HĐ 2708/2026/HĐKT/TP-THACONS, Bên A, giá, Tính ngày giao = Không, tháng làm tay cuối 11/2026). 4 bản tính tháng 09 đã hủy của lần test cũ giữ nguyên. Sau khi sửa: chạy `check-real-contracts.sql` lấy mốc mới (`contracts_md5` đổi có chủ ý) + `billing-verify-recalc`. **Không dùng hợp đồng này để test nữa**: test E2E làm trên DB dev (E0, `docs/moi-truong-dev.md`), không tạo hợp đồng test trên production.
  - Log test ngày 06/10/2026, không phải dữ liệu nghiệp vụ: 4 lượt tải HSTT (`billing_hstt_exports`; 3 của `thacons-01`, 1 của bản tính `5a722ab7` Việt Panel T09), các bản tính đã hủy `5a722ab7` (Việt Panel T09) và `55daf7ca`, `6473dd1a`, `b6d5c8f6`, `7e11e675` (`thacons-01`), mẫu HSTT "Test mẫu" (đã ngừng dùng), lần nhập giá `6570f17c`. Việt Panel T09 dùng bản nháp `9169e371` (656.478.611đ).

### Đợt 1 tháng 12/2026: bản 1 (B1, E0, A7 + A2, A3, A4) đã lên production 07/12/2026 (PR #14)

Kế hoạch `docs/ke-hoach-feedback-tp-2026-12.md`, checklist `docs/checklist-dot1-2026-12.md`.
- **A7 + A2 (code xong):** tính theo **ngày chứng từ** + **sửa tay ngày phiếu**. Migration **0048** (đã duyệt và apply production 07/12/2026): `billing_rent_calculations.date_basis` (`posting` = mọi bản trước 0048) + `voucher_overrides`, bảng `billing_voucher_overrides` (trigger khóa kỳ đã xác nhận), 2 cột A3 `count_delivery_day` / `count_return_day` trên hợp đồng và bản tính. Code: `lib/billing/ledger-dates.ts` (`computeRentWithDates`), `voucher-overrides.ts`, `pickMonthFilesWithLag` (lấy thêm file tháng sau kỳ). Parser có thêm `docDate` (sửa lõi đã duyệt). Bản tính cũ tính lại vẫn theo ngày hạch toán.
- **A3:** 2 ô "Tính ngày giao" / "Tính ngày trả" trên hợp đồng, mặc định = cách tính cũ. `lib/billing/day-rules.ts`, áp dụng trong `ledger-dates.ts` (thứ tự: ngày chứng từ → cách tính ngày → sửa tay thắng). Không cần migration mới. Giới hạn: 0048 có check `new_date <> original_date`, nên với hợp đồng đã dời ngày phiếu thì chưa sửa tay được về đúng ngày trên phiếu (`errVoucherDateOnVoucher`).
- **A4:** bản tính theo khoảng ngày tải được HSTT (ĐNTT + Giá trị + Khối lượng, không biên bản công nợ, không vào chuỗi công nợ, ghi "Bản theo khoảng ngày, không thay cho HSTT kỳ"). Migration **0049** (`0049_billing_hstt_range_exports.sql`, đã duyệt và apply production 07/12/2026): `billing_hstt_exports.kind` (`period`/`range`) + `period_from`/`period_to`, tháng/nợ cuối kỳ để trống chỉ với `range`. Lượt tải theo kỳ không đụng cột mới nên chạy được trước 0049; tải bản theo khoảng ngày cần 0049.

### Đợt 1 bản 2: B2 (danh mục đối tác) code xong ở nhánh `feature/partners`

**Trạng thái 15/12/2026: đã lên production.** Bản 2 (B2–B4, C1), bản 3 (C2 + C3, C4 + C6, F1), A5, A6 P1 + P2 và nhập hợp đồng bằng Excel (PR #28) đã merge `dev` → `main` (commit `fbe51d4`). Migration 0050–0054 + **0058** đã apply production 15/12/2026 theo `docs/trien-khai-dot1-ban2-3.md` (anh chạy `db push`; backup `~/tp-backups/*-20261215-1601-truoc0050.json` / `*-sau0054.json`). Kiểm tra sau: mốc `check-real-contracts` không đổi, `check-partners-migration` sạch (Bên A in y như trước; Bên A test "quyền" của `thacons-01` thành đối tác giữ chỗ `BENA-D140B3E3`), `check-document-folders` sạch, `billing-verify-recalc` 6 bản khớp + 7 bản nháp cũ báo "Thiếu file của bản tính" (2 file MISA cũ bị xóa trên web ngày 03/12/2026, có từ trước, không phải lỗi tính). 0055–0056 còn trống. **0057** (A6 P3/P4, `billing_contract_quantities` + `billing_hand_periods` + `contract_rent_days`) đã duyệt 16/12/2026, **apply production 22/12/2026** (anh chạy `db push --remote --include-all` vì 0058 đã apply trước nó). Nếu sau này dùng số 0055 / 0056 thì cũng cần cờ này. Quy tắc ngày phiếu A7/A2/A3/A4: `docs/billing-rules.md` mục 7a, 7b.

**Trạng thái 22/12/2026: `dev` → `main` lần 2 (PR #39, commit `250ac79`) đã lên production**: PR #30–#38 (bảng theo lô A6 P3/P4, mẫu HSTT Thacons, ảnh trang share, Tài liệu gọn hơn, cập nhật package) + migration 0057. Trước/sau 0057: `check-real-contracts` giống hệt, `billing-verify-recalc` 6 bản khớp + 7 bản nháp cũ thiếu file (như 15/12). Backup `~/tp-backups/*-20261222-2150-truoc0057.json`. Mẫu Thacons v2 mới có trên dev, chưa tải lên production.

Thiết kế `docs/thiet-ke-b2-b4-doi-tac.md`. Migration **0050** (`0050_partners.sql`, đã duyệt 08/12/2026, **chưa apply**; deploy code này chỉ sau khi apply): `clients` thành danh mục đối tác, Bên A chuyển sang `billing_contract_hstt.client_id`, `billing_customers` khóa ghi. Backup thêm `supabase/revert/backup-partners.sql`; kiểm tra `check-partners-migration.sql` (`bena_field_diffs` phải rỗng: HSTT in Bên A không đổi). Code: `lib/partners/` (`partner-fields.ts`, `partner-import.ts`, `partner-match.ts`, `partner-export.ts`, `partners-server.ts`), `app/actions/partners.ts`, trang `/partners`, route `/api/partners/{template,export}`. `/admin/clients*`, `/billing/customers*` chỉ còn chuyển hướng. B3 (sheet NHA_CUNG_CAP, lọc theo quan hệ) code xong ở nhánh `feature/partners-b3`, không cần migration mới. Thanh bên Tài liệu chỉ liệt kê đối tác `is_customer` (cộng đối tác đã có tài liệu) cho tới C2. B4 (công trình ↔ hợp đồng) code xong ở nhánh `feature/partners-b4`, không cần migration mới: sheet CONG_TRINH (`site-import.ts`, `site-match.ts`; công trình ghi bằng 1 lệnh upsert, hợp đồng chỉ gắn khi chưa có công trình, cột hợp đồng chỉ đối chiếu), bảng công trình trên `/partners/[id]` (`partner-sites.tsx`, action `savePartnerSite`), ô Công trình ở form hợp đồng (`billing_contracts.project_id`). Gắn hợp đồng thật làm đổi `updated_at` nên đổi `contracts_md5` của `check-real-contracts.sql`.

C1 (nhiều loại file) code xong ở nhánh `feature/c1-file-types`, thiết kế `docs/thiet-ke-c1-loai-file.md`. Migration **0051** (`0051_document_file_types.sql`, đã duyệt 09/12/2026, **chưa apply**; deploy code chỉ sau khi apply): `documents.mime_type` nhận 11 loại, bucket `documents` giới hạn 50 MB + cùng danh sách MIME, `company_profile` thêm `email`/`website`/`zalo`. Loại file ở `lib/documents/file-types.ts` (đuôi quyết định loại, phần đầu file phải khớp). Tải lên **thẳng từ trình duyệt lên Storage** (`prepareDocumentUpload` → `uploadToSignedUrl` → `finishDocumentUpload`), vì Vercel chặn body trên 4,5 MB; route xem/tải stream qua `lib/documents/serve.ts` (`nosniff`, chỉ PDF + ảnh trình duyệt mở inline). File mồ côi: `supabase/revert/list-orphan-documents.sql`. Upload PDF của Academy vẫn qua server action (vướng 4,5 MB trên Vercel, chưa sửa).

C2 + C3 (ba khu tài liệu + folder lồng nhau) code xong ở nhánh `feature/document-folders`, thiết kế `docs/thiet-ke-c2-c3-khu-folder.md`. Migration **0052** (`0052_document_folders.sql`, đã duyệt 09/12/2026, **chưa apply**; đã chạy thử trên Postgres cục bộ: RLS theo vai trò, revert, chạy lại): bảng `document_folders`, `document_admin_uploaders`, `documents.folder_id`, RPC `document_folder_stats` / `document_counts_by_partner_zone`. Code cũ (trước C2) vẫn tải lên được sau khi apply (trigger lấy folder gốc của dự án). Kiểm tra sau khi apply: `supabase/revert/check-document-folders.sql` (chỉ đọc). Không đụng bảng billing.

C4 + C6 (link share ngắn mang nhận diện TP + chia sẻ nhiều file) code xong ở nhánh `feature/share-branding`, thiết kế `docs/thiet-ke-c4-c6-share.md`. Migration **0053** (`0053_share_short_links_bundles.sql`, đã duyệt 09/12/2026, **chưa apply**; deploy code chỉ sau khi apply, code đọc cột `short_code`): `short_code` 12 ký tự trên `share_links` / `folder_share_links`, bảng `share_bundles` + `share_bundle_items` (chỉ tạo qua RPC `share_bundle_create`, sau đó chỉ thu hồi được), `public_company_contact()` (6 ô liên hệ cho trang công khai). Một trang `/s/[code]` (+ `opengraph-image`, file qua `/api/s/[code]?doc=`) mở cả 3 kiểu link; `/share/...` cũ dùng chung `components/share/`. Tra link: `lib/documents/share-resolve.ts` (service role, chỉ sau khi mã còn hạn). Bot lấy ảnh xem trước không ghi log (`share-bots.ts`). Chọn nhiều file: `app/(app)/documents/share-selection.tsx` (cột `shareScope` của `DocumentTable`). Admin: `/admin/shares`. Font ảnh xem trước `assets/fonts/` (OFL), ảnh dải đầu trang `public/share-hero/hero-1..4.jpg` (ảnh công trình thật; số ảnh = `HERO_COUNT` trong `lib/documents/share-code.ts`).

F1 (hòm thư góp ý / báo lỗi) code xong ở nhánh `feature/feedback-tickets`, thiết kế `docs/thiet-ke-f1-gop-y.md`. Migration **0054** (`0054_feedback_tickets.sql`, đã duyệt 10/12/2026, **chưa apply**; deploy code chỉ sau khi apply): `feedback_tickets` (số `#N`, loại, module, trang đang mở, trạng thái, người xử lý, `last_activity_at` / `creator_seen_at` cho chấm "Có cập nhật"), `feedback_comments` (bình luận + sự kiện đổi trạng thái / giao người do trigger ghi), `feedback_attachments` (ảnh PNG/JPEG/WebP ≤ 5 MB), bucket private `feedback`. Quyền ở DB: xem = người gửi, người xử lý, admin; trigger `feedback_tickets_guard` quyết định ai sửa cột nào (người xử lý đổi trạng thái, admin giao người / sửa / xóa). Code: `lib/feedback/` (`feedback.ts` thuần + test, `feedback-server.ts`), actions `app/actions/feedback.ts` (ảnh tải thẳng lên Storage qua `prepareFeedbackUploads` → `finishFeedbackUploads`), route ảnh `/api/feedback/attachments/[id]`, nút + hộp gửi `components/feedback/` (trong `TopNav`), trang `/feedback`, `/feedback/[id]`, `/admin/feedback` (chỉ admin, số ticket "Mới" trong menu Admin). Namespace `Feedback` nằm trong SHELL (`client-namespaces.ts`).

### Trạng thái: GĐ1 (nền dữ liệu) đã xong

Migration 0033–0037 đã apply trên production (0037 = cutover, bảng giá cũ khóa ghi). Kế hoạch: `docs/ke-hoach-feedback-tp-2026-10.md`; triển khai/quay lại: `docs/billing-gd1-trien-khai.md`. Code GĐ1 nằm ở nhánh `feature/billing-gd1` (merge vào `main` để deploy).

- **Vai trò:** `billing_viewer` ("Chỉ xem"). `canViewBilling` / `canEditBilling` (`lib/auth/roles.ts`); `requireBillingViewer` (trang, route tải) / `requireBillingUser` (mọi action ghi) (`lib/auth/dal.ts`); RLS `private.is_billing_viewer()` / `is_billing_user()`; `lib/auth/billing-guards.test.ts`.
- **File nguồn theo tháng:**
  - Bảng `billing_misa_month_files` (tháng, phiên bản, 1 bản `active`/tháng, `catalog` MISA), RPC `billing_add_month_file`.
  - `lib/billing/month-files.ts` (`checkMonthFile`, `pickMonthFiles`, `planMonthUpload`, `uploadsForPicker`), `month-files-server.ts`, `misa-catalog.ts`, `misa-title.ts`.
  - Actions `app/actions/billing-files.ts`; trang `/billing/uploads`; route tải `/api/billing/uploads/[id]`.
- **Bảng giá phẳng:**
  - Bảng `billing_price_lines` (1 dòng = kho + mã VT; `ten_vt`/`dvt` theo MISA, `print_name`/`print_dvt` ghi đè khi in HSTT, giá 0 = không tính tiền) và `billing_price_imports` (nhật ký). RPC `billing_save_price_lines`, `billing_import_price_lines`.
  - Gộp thành `ContractConfig`: `lib/billing/price-lines.ts` (`toContractConfigFromLines`, `groupPriceLines`), dùng trong `loadContract` (`lib/billing/server.ts`).
  - Nhập/xuất Excel: `price-import.ts` (cột vắng = giữ, ô trống = xóa), `price-export.ts`, `price-sheet.ts` (bố cục cột), `price-template.ts` + `scripts/make-price-template.mts` (sinh `docs/mau-nhap-don-gia.xlsx`), `price-table.ts`.
  - Actions `app/actions/billing-prices.ts`; trang `/billing/prices`, `/billing/prices/import`; editor `billing/contracts/price-lines-editor.tsx`.
- **Ô chọn có tìm kiếm:** `components/ui/combobox.tsx` + `lib/search.ts`.
- **Kiểm tra/quay lại:** `scripts/billing-verify-recalc.mts`; `supabase/revert/check-price-lines-migration.sql`, `check-month-files.sql`, `list-month-files.sql`, các file `003x_*.revert.sql`.
- **GĐ2 (nhánh `feature/billing-gd2`):** Phần A xong ở code: màn tính tiền tự lấy file tháng (`computeRent` → `loadActiveMonthUploads` + `pickMonthFiles`), mẫu kỳ (`lib/billing/period-presets.ts`, migration 0040 `billing_period_presets` + `billing_contract_period_presets`, trang `/billing/periods`, actions `app/actions/billing-periods.ts`). Chỉ xác nhận được khi khoảng ngày trùng đúng kỳ hợp đồng. Phần B xong ở code: báo cáo tiền thuê nhiều dự án `/billing/reports` (chỉ đọc; `lib/billing/rent-report*.ts`, action `billing-reports.ts`, route `/api/billing/reports/xlsx`, `components/ui/multi-select.tsx`). Phần C xong ở code: trung tâm cảnh báo `/billing/alerts` (chỉ đọc; `lib/billing/alerts.ts`, `alert-list.ts`, `alerts-server.ts`, `alerts-export.ts`; kho công ty chỉ theo danh sách `lib/billing/company-warehouses.ts`). Việc còn nợ GĐ2: nhóm dự án đã lưu (cần bảng DB).

### Trạng thái: GĐ4 (mẫu HSTT riêng cho khách) – code xong ở nhánh `feature/billing-gd4`

Migration 0041 (chỉ thêm) đã apply. Hướng dẫn kế toán: `docs/hstt/cach-tu-lam-mau.md`; tổng quan: `docs/billing-module.md` mục "Mẫu HSTT riêng cho khách".

- **Quy ước:** ô Z1 = vai trò sheet (`sheet:dntt|dccn|xncn|gia-tri|khoi-luong`, `sheet:huong-dan` bỏ khi xuất); engine tìm biểu theo Z1.
- **Biên bản công nợ:** mặc định mọi HSTT dùng Biên bản xác nhận công nợ (`xncn`); luồng cũ đối chiếu công nợ (`dccn`) chọn ở dropdown header trang bản tính (`?bien_ban=dccn`, không lưu). Mỗi luồng có form Dữ liệu kỳ riêng (`xncn-period-form.tsx` / `period-inputs-form.tsx`), sheet còn lại bị bỏ khi tải (`buildHstt(..., { debtForm })`). XNCN: `lib/billing/hstt-ledger.ts`, còn lại = nợ cuối kỳ ĐCCN. Hóa đơn + từng lần thanh toán: migration **0046** (`billing_period_payments`, `invoice_no`/`invoice_date`, đã apply production 02/12/2026, backup + check trước/sau ở `~/tp-backups/*-truoc0046|sau0046.json`); `paid_in_period` = tổng các lần thanh toán. Sheet của biên bản xác nhận tên **DCCN** (như file làm tay; khác sheet ĐCCN), Z1 vẫn `sheet:xncn`. Lịch sử công nợ trước khi dùng web: migration **0047** (`billing_debt_history`, đã duyệt 02/12/2026, chủ dự án tự apply; deploy code này chỉ sau khi apply), nhập ở tab HSTT hợp đồng, chỉ lưu khi Σ hóa đơn − Σ thanh toán = `opening_debt`. Giới hạn đã chốt: cột dữ liệu bảng thiết bị cố định A–K, mục II Vận chuyển bắt buộc; biểu đồ / hình vẽ / ảnh trong Header/Footer là **lỗi**.
- **Code:** `lib/billing/hstt-placeholders.ts`, `hstt-template.ts` (`validateTemplate`, `buildEditableTemplate`), `hstt-template-issues.ts`, `hstt-templates-server.ts`; actions `app/actions/billing-hstt-templates.ts`; trang `/billing/templates`; route `/api/billing/hstt-templates/{standard,preview,versions/[id]}`; ô chọn mẫu ở tab HSTT hợp đồng; route Tải HSTT dùng mẫu đã gán và ghi `billing_hstt_exports`.
- **Kiểm tra:** `hstt-template.test.ts` (mẫu chuẩn + mẫu TEST, T09 = 800.796.900 từ `__fixtures__/hstt-t09-2026-vietpanel.json`), `scripts/hstt-check-template.mts`, `scripts/hstt-snapshot.mts` (chỉ đọc).

### Trạng thái: GĐ3 (HSTT 4 biểu) đã xong

Migration 0038 (bảng HSTT, chỉ thêm) + 0039 (seed TP + Việt Panel) đã apply. Code ở nhánh `feature/billing-hstt` (merge vào `main` để deploy). Kế hoạch, khảo sát, "Đã biết", "Việc còn nợ": `docs/hstt/hstt-export-plan.md`; tổng quan: `docs/billing-module.md` phần HSTT.

- **Luồng:** tính (kỳ 26→25) → **Dữ liệu kỳ** trên trang bản tính (vận chuyển G/F/tính ngay–cuối kỳ, giảm trừ sau thuế, đã thanh toán, nợ đầu kỳ tự tính hoặc ghi đè) → xác nhận → **Tải HSTT** (`/api/billing/calculations/[id]/hstt`; Chỉ xem tải được).
- **Khóa:** kỳ đã có bản tính xác nhận thì `savePeriodInputs` từ chối (`periodEditBlock`, `lib/billing/hstt-lock.test.ts`); muốn sửa phải hủy xác nhận (admin).
- **Nợ đầu kỳ:** tháng ≤ `opening_debt_month` = tháng làm tay: bỏ qua bản tính của chúng, không tải HSTT. Kỳ đầu sau đó lấy `opening_debt`, các kỳ sau lấy nợ cuối kỳ trước đã xác nhận (`openingDebtFor` trong `hstt-totals.ts`, `openingDebtInfo` trong `hstt-data.ts`).
- **Code:** `lib/billing/number-to-words.ts`, `hstt-totals.ts`, `hstt-data.ts`, `hstt-server.ts`, `hstt-export.ts` (điền `docs/hstt/hstt-template.xlsx`, file mẫu vào bundle qua `outputFileTracingIncludes` trong `next.config.ts`), `hstt-text.ts`; actions `app/actions/billing-hstt.ts`; trang `/admin/company`, `/billing/customers`, tab HSTT ở `/billing/contracts/[id]?tab=hstt`, khối dữ liệu kỳ `billing/calculations/[id]/period-inputs-form.tsx`.
- **Golden:** `hstt-export.test.ts` so từng ô với khối T08 của `docs/hstt/hstt-t08-2026-vietpanel.xlsx`. Sửa file mẫu thì chạy lại test này.
- **Việc còn nợ:** migration số trống tiếp theo (0040 đã dùng cho mẫu kỳ GĐ2) – lưu dữ liệu kỳ trong 1 transaction (RPC) + trigger khóa kỳ đã xác nhận ở DB (hiện chỉ khóa ở server action, các lệnh ghi chạy nối tiếp). Gửi SQL duyệt trước. Xuất file cộng dồn nhiều tháng: để sau.
