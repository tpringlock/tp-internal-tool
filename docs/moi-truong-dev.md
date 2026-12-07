# Môi trường thử nghiệm (dev) – E0

Mục tiêu: có một bản web riêng ở **https://dev-internal.ringlocktp.vn**, dùng **database dev riêng**,
để thử mọi tính năng mới (kể cả bấm lưu, xóa, xác nhận) mà không chạm dữ liệu thật.

|                | Thật (production)             | Thử nghiệm (dev)                         |
| -------------- | ----------------------------- | ---------------------------------------- |
| Tên miền       | internal.ringlocktp.vn        | dev-internal.ringlocktp.vn               |
| Nhánh git      | `main`                        | `dev`                                    |
| Supabase       | `surnokungqebqzzlyrsz`        | project dev mới (ref khác)               |
| Dữ liệu        | thật                          | tài khoản và dữ liệu "TEST", MISA giả    |
| MISA AMIS      | có khóa                       | **không** có khóa (không gọi MISA thật)  |
| Nhận biết      | –                             | dải băng vàng trên mọi trang, tab "[THỬ NGHIỆM]" |

Dải băng vàng tự bật khi web không nối vào project thật (`isTestEnvironment` trong
`lib/dev/target.ts`), nên không cần đặt thêm biến nào và không thể quên.

## Quy trình làm việc

```
nhánh tính năng ──PR──▶ dev ──(thử trên dev-internal)──▶ PR dev → main ──▶ internal.ringlocktp.vn
```

1. Mỗi việc làm ở nhánh riêng (`feature/...`), mở PR vào `dev`.
2. Migration mới: chạy trên DB dev trước (`npm run dev-db:migrate`), thử trên dev-internal.
3. Ổn thì mở PR `dev` → `main`. Migration lên DB thật vẫn theo quy tắc cũ: gửi SQL duyệt,
   backup + kiểm tra trước/sau, chủ dự án tự chạy `npx supabase db push --remote`.

## Việc anh làm (một lần)

### 1. Tạo project Supabase dev

1. supabase.com → **New project**, tên ví dụ `tp-internal-dev`, region **Singapore** (giống project thật).
   Gói Free là đủ.
2. **Authentication → URL Configuration**:
   - Site URL: `https://dev-internal.ringlocktp.vn`
   - Redirect URLs: `https://dev-internal.ringlocktp.vn/**` và `http://localhost:3000/**`
3. **Authentication → Sign In / Providers → Email**: tắt "Allow new users to sign up"
   (giống project thật, tài khoản do admin tạo).
4. Ghi lại 4 giá trị (đừng gửi qua chat, chỉ dán vào file/Vercel):
   - Project URL (`https://<ref-dev>.supabase.co`), `anon` key, `service_role` key (Project Settings → API);
   - Connection string (Project Settings → Database → Connection string, chế độ **Session pooler**, port 5432).

### 2. File `.env.dev` trên máy (không commit, `.gitignore` đã chặn `.env*`)

Copy `.env.example` thành `.env.dev`, điền giá trị **của project dev**:

```
NEXT_PUBLIC_SUPABASE_URL=https://<ref-dev>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
NEXT_PUBLIC_SITE_URL=https://dev-internal.ringlocktp.vn
DEV_DATABASE_URL=postgresql://postgres.<ref-dev>:<mật khẩu>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
DEV_TEST_PASSWORD=<mật khẩu chung cho các tài khoản TEST, từ 12 ký tự>
```

Bỏ trống/xóa các dòng MISA và `CRON_SECRET`. `.env.local` giữ nguyên (vẫn trỏ DB thật).
Chỉ 2 lệnh `dev-db:*` đọc `.env.dev`; cả hai **từ chối chạy** nếu cấu hình trỏ vào project thật
hoặc không xác định được project.

### 3. Dựng database dev và nạp dữ liệu TEST

```bash
npm run dev-db:migrate -- --dry-run
```

```bash
npm run dev-db:migrate
```

```bash
npm run dev-db:seed
```

- `dev-db:migrate` chạy toàn bộ `supabase/migrations/` lên DB dev (`supabase db push --db-url ... --include-all`).
  Lần đầu sẽ liệt kê đủ 0001 → migration mới nhất. Xong nó chạy tiếp `supabase/dev/grant-api-access.sql`
  (hỏi xác nhận lần nữa, chọn Yes): project Supabase tạo từ 2026 **không tự cấp quyền bảng** cho API như
  project thật, thiếu bước này thì mọi trang và cả seed báo "permission denied for table ...". File này
  chỉ cấp đúng những quyền DB thật đang có (đã đối chiếu 05/12/2026). Chạy lại bao nhiêu lần cũng được.
- `dev-db:seed` tạo tài khoản và dữ liệu TEST (chạy lại bao nhiêu lần cũng được, chỉ thêm cái còn thiếu).
  Tùy chọn `-- --thang=2026-11` để chọn tháng có file MISA giả (mặc định tháng trước).

Lưu ý: migration 0029 và 0039 có sẵn dữ liệu mẫu (hợp đồng Việt Panel, thông tin Bên B của TP),
nên DB dev cũng có các dòng này. Đó là dữ liệu đã nằm trong code, không phải bản sao DB thật.
Không bao giờ copy dữ liệu từ DB thật sang dev.

### 4. Vercel

1. Tạo nhánh `dev` trên GitHub (em làm sau khi PR E0 được merge: `git push origin main:dev`).
2. **Settings → Environment Variables**, môi trường **Preview** (mọi nhánh không phải `main`):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` = giá trị **dev**;
   - `NEXT_PUBLIC_SITE_URL` = `https://dev-internal.ringlocktp.vn`;
   - **không** đặt `MISA_*`, `CRON_SECRET`.
   - ⚠ Kiểm tra môi trường Preview hiện **không còn** khóa của DB thật. Nếu đang dùng chung
     (biến tick cả Production và Preview), tách ra: Production giữ khóa thật, Preview đổi sang khóa dev.
3. **Settings → Domains → Add** `dev-internal.ringlocktp.vn`, chọn **Git Branch = `dev`**.
   Vercel hiện bản ghi DNS cần thêm.
4. Ở nơi quản lý DNS của ringlocktp.vn: thêm bản ghi **CNAME** `dev-internal` → giá trị Vercel đưa
   (thường là `cname.vercel-dns.com`).
5. **Settings → Deployment Protection**: mặc định Vercel bắt đăng nhập Vercel để xem bản Preview
   (kể cả qua tên miền riêng). Nếu muốn kế toán/nhân viên thử được trên dev-internal thì tắt
   "Vercel Authentication" cho Preview, hoặc giữ nguyên nếu chỉ anh thử.

## Tài khoản TEST (mật khẩu = `DEV_TEST_PASSWORD`)

| Vai trò          | Email                                    | Thấy gì                                      |
| ---------------- | ---------------------------------------- | -------------------------------------------- |
| `admin`          | test.admin@dev-internal.ringlocktp.vn    | toàn bộ                                      |
| `manager`        | test.manager@dev-internal.ringlocktp.vn  | tài liệu, academy, Admin Panel (trừ users)   |
| `employee`       | test.nhanvien@dev-internal.ringlocktp.vn | chỉ dự án TEST Alpha (là thành viên)         |
| `accountant`     | test.ketoan@dev-internal.ringlocktp.vn   | thêm /billing (sửa được)                     |
| `billing_viewer` | test.chixem@dev-internal.ringlocktp.vn   | /billing chỉ xem                             |

Các địa chỉ này không nhận được email (tên miền con không có hộp thư); đăng nhập bằng mật khẩu.

## Dữ liệu TEST có sẵn

- **Tài liệu:** công ty `TEST-ALPHA`, `TEST-BETA`, mỗi công ty 1 dự án và 1 file PDF hợp đồng mẫu.
- **Tính tiền:** Bên A "TEST CÔNG TY ALPHA/BETA"; hợp đồng `test-alpha` (kho `TEST-KHO-01`) và
  `test-beta` (kho `TEST-KHO-02`), đơn giá 5 mã `TVT-001..004` + `TVT-PALLET` (giá 0 = không tính);
  thông tin HSTT; file MISA giả của 2 tháng (tạo bằng `lib/billing/fake-misa.ts`).
- **Số đối chiếu** kỳ 26/10 → 25/11/2026 (khi seed với `--thang=2026-11`): Alpha **6.509.300đ**,
  Beta **13.018.600đ** (đã kiểm bằng `lib/billing/fake-misa.test.ts`). Seed tháng khác thì số khác
  (độ dài tháng khác), nên muốn so số thì dùng `--thang=2026-11`.

## Các lớp bảo vệ

- `lib/dev/target.ts`: đọc project ref từ URL/connection string.
  - Script chỉ dành cho dev (`scripts/dev/*`) từ chối project thật và project không xác định.
  - Script ghi có thể chạy trên DB thật (`seed:gia-dinh`, `scripts/import-clients.mjs`) giờ phải
    thêm cờ `--production` mới ghi được lên project thật.
- Script dev đọc `.env.dev`, không đọc `.env.local` (khóa thật), nên không trộn URL dev với khóa thật.
- `dev-db:migrate` còn so project của `DEV_DATABASE_URL` với `NEXT_PUBLIC_SUPABASE_URL`, lệch là dừng.
- Dải băng vàng + tiền tố "[THỬ NGHIỆM]" ở tab trình duyệt trên mọi trang không phải bản thật.

## Làm mới dữ liệu dev

- Chạy lại `npm run dev-db:seed`: thêm lại những gì đã bị xóa, đặt lại mật khẩu/vai trò tài khoản TEST.
- Muốn sạch hoàn toàn: xóa project dev trên Supabase, tạo lại, làm lại bước 1–3 (Vercel chỉ cần đổi 3 khóa).
