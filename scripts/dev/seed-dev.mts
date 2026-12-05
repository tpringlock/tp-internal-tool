/**
 * Fill the DEV database with made-up "TEST" data, so every screen can be
 * tried (including writes) on dev-internal.ringlocktp.vn. Nothing here comes
 * from production: names, codes, quantities and prices are invented.
 *
 *   npx tsx scripts/dev/seed-dev.mts [--thang=2026-11]
 *
 * --thang: the billing month to prepare (default: last calendar month). The
 * script uploads made-up MISA files for that month and the one before, so the
 * period 26/<month-1> -> 25/<month> can be calculated right away.
 *
 * Needs, in the environment or .env.dev (docs/moi-truong-dev.md):
 *   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY  (dev project)
 *   DEV_TEST_PASSWORD  password given to every TEST account (at least 12 characters)
 *
 * Refuses to run against production or an unknown project (lib/dev/target.ts).
 * Idempotent: rows are looked up by code / email first and only created when
 * missing; TEST accounts get their password and role reset on every run.
 *
 * Writes go through a signed-in TEST admin (same RPCs and RLS as the app);
 * the service role is only used for Auth accounts and Storage uploads, as in
 * the app itself.
 */
import { createHash, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DEV_PRICES, DEV_WAREHOUSES, buildFakeMisaMonth, devMisaSeries, fakeMisaBuffer } from "../../lib/billing/fake-misa";
import { buildMisaCatalog } from "../../lib/billing/misa-catalog";
import { countVouchers } from "../../lib/billing/month-files";
import { parseMisaLedger } from "../../lib/billing/misa-parser";
import { checkDevTarget, refFromSupabaseUrl } from "../../lib/dev/target";
import { buildCanonicalName, buildStoragePath } from "../../lib/documents/naming";
import { loadEnvFiles, requireEnv } from "./load-env";

loadEnvFiles();
const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
const password = requireEnv("DEV_TEST_PASSWORD");
if (password.length < 12) {
  console.error("DEV_TEST_PASSWORD phải dài ít nhất 12 ký tự.");
  process.exit(1);
}
const target = checkDevTarget(refFromSupabaseUrl(url));
if (!target.ok) {
  console.error(target.error);
  process.exit(1);
}

const monthArg = process.argv.find((a) => a.startsWith("--thang="))?.slice("--thang=".length);
const month = monthArg ?? lastMonth();
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
  console.error(`--thang không hợp lệ: ${month} (ví dụ --thang=2026-11).`);
  process.exit(1);
}

function lastMonth(): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

type Role = "admin" | "manager" | "employee" | "accountant" | "billing_viewer";
const ACCOUNTS: { role: Role; email: string; name: string }[] = [
  { role: "admin", email: "test.admin@dev-internal.ringlocktp.vn", name: "TEST Quản trị" },
  { role: "manager", email: "test.manager@dev-internal.ringlocktp.vn", name: "TEST Quản lý" },
  { role: "employee", email: "test.nhanvien@dev-internal.ringlocktp.vn", name: "TEST Nhân viên" },
  { role: "accountant", email: "test.ketoan@dev-internal.ringlocktp.vn", name: "TEST Kế toán" },
  { role: "billing_viewer", email: "test.chixem@dev-internal.ringlocktp.vn", name: "TEST Chỉ xem" },
];

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p;
  if (error) {
    const hint = /permission denied for (table|view|sequence)/.test(error.message)
      ? "\nDB dev chưa cấp quyền bảng cho API: chạy lại `npm run dev-db:migrate` (bước cấp quyền supabase/dev/grant-api-access.sql) rồi seed lại."
      : "";
    throw new Error(`${what}: ${error.message}${hint}`);
  }
  return data;
}

// --- 1. Accounts -------------------------------------------------------------
async function ensureAccounts(): Promise<Record<Role, string>> {
  const existing = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Đọc danh sách tài khoản: ${error.message}`);
    for (const u of data.users) if (u.email) existing.set(u.email.toLowerCase(), u.id);
    if (data.users.length < 200) break;
  }
  const ids = {} as Record<Role, string>;
  for (const a of ACCOUNTS) {
    let id = existing.get(a.email);
    if (!id) {
      const { data, error } = await service.auth.admin.createUser({
        email: a.email,
        password,
        email_confirm: true,
        app_metadata: { role: a.role },
        user_metadata: { full_name: a.name },
      });
      if (error || !data.user) throw new Error(`Tạo tài khoản ${a.email}: ${error?.message}`);
      id = data.user.id;
      console.log(`  + tài khoản ${a.email} (${a.role})`);
    } else {
      const { error } = await service.auth.admin.updateUserById(id, { password, app_metadata: { role: a.role } });
      if (error) throw new Error(`Cập nhật tài khoản ${a.email}: ${error.message}`);
    }
    // The profile row is created by the auth trigger (0023); keep role/name/active in step.
    await must(
      service.from("profiles").update({ role: a.role, full_name: a.name, is_active: true }).eq("id", id),
      `Cập nhật hồ sơ ${a.email}`,
    );
    ids[a.role] = id;
  }
  return ids;
}

async function signIn(email: string): Promise<SupabaseClient> {
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Đăng nhập ${email}: ${error.message}`);
  return client;
}

// --- 2. Documents: clients, projects, members, one PDF each ------------------
const CLIENTS = [
  {
    code: "TEST-ALPHA",
    name: "TEST Công ty Alpha",
    address: "Số 1 Đường Thử Nghiệm, Hà Nội",
    tax_code: "0000000001",
    phone: "0240000001",
    project: { code: "TEST-ALPHA-CT1", name: "TEST Công trình Alpha" },
  },
  {
    code: "TEST-BETA",
    name: "TEST Công ty Beta",
    address: "Số 2 Đường Thử Nghiệm, Hải Phòng",
    tax_code: "0000000002",
    phone: "0225000002",
    project: { code: "TEST-BETA-CT1", name: "TEST Công trình Beta" },
  },
] as const;

/** A one-page PDF with a line of text, small enough to keep in code. */
function tinyPdf(text: string): Buffer {
  const content = `BT /F1 18 Tf 72 720 Td (${text.replace(/[()\\]/g, "")}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

async function ensureDocuments(db: SupabaseClient, ids: Record<Role, string>): Promise<void> {
  for (const c of CLIENTS) {
    let client = await must(db.from("clients").select("id").eq("code", c.code).maybeSingle(), `Đọc ${c.code}`);
    if (!client) {
      client = await must(
        db
          .from("clients")
          .insert({ code: c.code, name: c.name, address: c.address, tax_code: c.tax_code, phone: c.phone, created_by: ids.admin })
          .select("id")
          .single(),
        `Tạo ${c.code}`,
      );
      console.log(`  + công ty ${c.name}`);
    }
    let project = await must(db.from("projects").select("id").eq("code", c.project.code).maybeSingle(), `Đọc ${c.project.code}`);
    if (!project) {
      project = await must(
        db
          .from("projects")
          .insert({ code: c.project.code, name: c.project.name, client_id: client!.id, status: "active", created_by: ids.admin })
          .select("id")
          .single(),
        `Tạo ${c.project.code}`,
      );
      console.log(`  + dự án ${c.project.name}`);
    }
    const projectId = project!.id as string;

    // The TEST employee sees Alpha only, to try the member-only rule.
    if (c.code === "TEST-ALPHA") {
      await must(
        db
          .from("project_members")
          .upsert({ project_id: projectId, user_id: ids.employee, assigned_by: ids.admin }, { onConflict: "project_id,user_id", ignoreDuplicates: true }),
        "Thêm thành viên dự án",
      );
    }

    const docs = await must(db.from("documents").select("id").eq("project_id", projectId).limit(1), "Đọc tài liệu");
    if ((docs ?? []).length === 0) {
      const fileId = randomUUID();
      const storagePath = buildStoragePath(projectId, fileId);
      const pdf = tinyPdf(`TEST - ${c.project.name} - hop dong thu nghiem`);
      const { error: upErr } = await service.storage.from("documents").upload(storagePath, pdf, { contentType: "application/pdf" });
      if (upErr) throw new Error(`Tải PDF lên: ${upErr.message}`);
      await must(
        db.from("documents").insert({
          project_id: projectId,
          doc_type: "contract",
          canonical_name: buildCanonicalName({
            clientName: c.name,
            projectName: c.project.name,
            docType: "contract",
            date: new Date(),
            disambiguator: fileId.slice(0, 4),
          }),
          storage_path: storagePath,
          file_size: pdf.length,
          signed_attested: true,
          uploaded_by: ids.admin,
        }),
        "Tạo tài liệu",
      );
      console.log(`  + tài liệu mẫu cho ${c.project.name}`);
    }
  }
}

// --- 3. Billing: customers, contracts, prices, HSTT info ---------------------
const CONTRACTS = [
  { code: "test-alpha", kho: DEV_WAREHOUSES.alpha, client: CLIENTS[0], contractNo: "TEST-HD-ALPHA" },
  { code: "test-beta", kho: DEV_WAREHOUSES.beta, client: CLIENTS[1], contractNo: "TEST-HD-BETA" },
] as const;

const ITEM_INFO: Record<string, { ten: string; dvt: string }> = {
  "TVT-001": { ten: "Giáo ringlock 2.5m (TEST)", dvt: "cây" },
  "TVT-002": { ten: "Giáo ringlock 2.0m (TEST)", dvt: "cây" },
  "TVT-003": { ten: "Giằng ngang 1.5m (TEST)", dvt: "cây" },
  "TVT-004": { ten: "Kích chân U (TEST)", dvt: "cái" },
  "TVT-PALLET": { ten: "Pallet sắt (TEST)", dvt: "cái" },
};

async function ensureBilling(db: SupabaseClient, ids: Record<Role, string>): Promise<void> {
  for (const k of CONTRACTS) {
    const upper = k.client.name.toLocaleUpperCase("vi");
    let customer = await must(
      db.from("billing_customers").select("id").eq("mst", k.client.tax_code).maybeSingle(),
      `Đọc khách ${k.client.code}`,
    );
    if (!customer) {
      customer = await must(
        db
          .from("billing_customers")
          .insert({
            ten_in_hoa: upper,
            ten_thuong: k.client.name,
            ten_rut_gon: k.client.code,
            dia_chi: k.client.address,
            dien_thoai: k.client.phone,
            so_tk: "0000000000000",
            ngan_hang: "Ngân hàng Thử nghiệm - CN Hà Nội",
            mst: k.client.tax_code,
            dai_dien: "Ông TEST Đại Diện",
            chuc_vu: "Giám đốc",
            note: "Dữ liệu thử nghiệm",
            created_by: ids.accountant,
            updated_by: ids.accountant,
          })
          .select("id")
          .single(),
        `Tạo khách ${k.client.code}`,
      );
      console.log(`  + Bên A ${upper}`);
    }

    let contract = await must(db.from("billing_contracts").select("id").eq("code", k.code).maybeSingle(), `Đọc hợp đồng ${k.code}`);
    if (!contract) {
      contract = await must(
        db
          .from("billing_contracts")
          .insert({
            code: k.code,
            customer_name: upper,
            project_name: k.client.project.name,
            contract_no: k.contractNo,
            misa_kho: k.kho,
            misa_kho_name: `${k.kho} / ${k.client.project.name}`,
            period_start_day: 26,
            created_by: ids.accountant,
          })
          .select("id")
          .single(),
        `Tạo hợp đồng ${k.code}`,
      );
      console.log(`  + hợp đồng ${k.code} (kho ${k.kho})`);

      const lines = Object.entries(DEV_PRICES).map(([ma, price]) => ({
        ma_vt: ma,
        ten_vt: ITEM_INFO[ma].ten,
        dvt: ITEM_INFO[ma].dvt,
        unit_price: price,
        print_name: null,
        print_dvt: null,
        note: price === 0 ? "Không tính tiền" : "",
      }));
      await must(db.rpc("billing_save_price_lines", { p_contract_id: contract!.id, p_lines: lines }), `Lưu đơn giá ${k.code}`);
      console.log(`  + ${lines.length} dòng đơn giá cho ${k.code}`);
    }

    await must(
      db.from("billing_contract_hstt").upsert(
        {
          contract_id: contract!.id,
          customer_id: customer!.id,
          contract_type: "Hợp đồng kinh tế",
          contract_date: "2026-01-05",
          du_an_ten: k.client.project.name,
          du_an_dia_chi: k.client.address,
          vat_percent: 8,
          updated_by: ids.accountant,
        },
        { onConflict: "contract_id", ignoreDuplicates: true },
      ),
      `Thông tin HSTT ${k.code}`,
    );
  }
}

// --- 4. Made-up MISA month files ---------------------------------------------
async function ensureMonthFiles(db: SupabaseClient): Promise<void> {
  const series = devMisaSeries(month);
  const active = await must(
    db.from("billing_misa_month_files").select("month").in("month", series.months).eq("status", "active"),
    "Đọc file tháng",
  );
  const have = new Set((active ?? []).map((r) => r.month as string));
  for (const m of series.months) {
    if (have.has(m)) continue;
    const file = buildFakeMisaMonth(m, series.warehouses);
    const buffer = await fakeMisaBuffer(file);
    const ledger = await parseMisaLedger(buffer);
    const id = randomUUID();
    const storagePath = `misa/${m}/${id}.xlsx`;
    const { error: upErr } = await service.storage.from("billing").upload(storagePath, buffer, {
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    if (upErr) throw new Error(`Tải file MISA ${m}: ${upErr.message}`);
    const { error } = await db.rpc("billing_add_month_file", {
      p_upload: {
        id,
        storage_path: storagePath,
        file_name: file.fileName,
        size_bytes: buffer.length,
        sha256: createHash("sha256").update(buffer).digest("hex"),
        file_from: ledger.from,
        file_to: ledger.to,
        layout: ledger.layout,
        warehouse_count: Object.keys(ledger.warehouses).length,
        warnings: ledger.warnings,
      },
      p_voucher_count: countVouchers(ledger),
      p_catalog: buildMisaCatalog(ledger),
    });
    if (error) {
      await service.storage.from("billing").remove([storagePath]);
      throw new Error(`Lưu file tháng ${m}: ${error.message}`);
    }
    console.log(`  + file MISA giả tháng ${m}`);
  }
}

// -----------------------------------------------------------------------------
console.log(`Database dev: ${target.ref} — tháng tính tiền chuẩn bị sẵn: ${month}`);
const ids = await ensureAccounts();
const admin = await signIn(ACCOUNTS[0].email);
await ensureDocuments(admin, ids);
const accountant = await signIn(ACCOUNTS[3].email);
await ensureBilling(accountant, ids);
await ensureMonthFiles(accountant);
console.log("\nXong. Tài khoản TEST (mật khẩu = DEV_TEST_PASSWORD):");
for (const a of ACCOUNTS) console.log(`  ${a.role.padEnd(15)} ${a.email}`);
