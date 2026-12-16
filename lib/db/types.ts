/**
 * Hand-written database types mirroring supabase/migrations.
 * Keep in sync with the SQL, or regenerate with the Supabase CLI
 * (`supabase gen types typescript`) once the project is linked.
 */

import type { ContractConfig, DateRange, RentResult } from "@/lib/billing/types";
import type { DateBasis, VoucherOverride } from "@/lib/billing/ledger-dates";
import type { MisaCatalog } from "@/lib/billing/misa-catalog";
import type {
  PriceImportChange,
  PriceImportCounts,
  PriceImportPayload,
  PriceLinePayload,
} from "@/lib/billing/price-import";
import type { TemplateReport } from "@/lib/billing/hstt-template";
import type { ContractImportCounts, PayloadContract } from "@/lib/billing/contract-import";

/**
 * billing_viewer ("Chỉ xem", 0033): read-only access to /billing; elsewhere
 * the same as an employee.
 */
export type UserRole = "admin" | "employee" | "manager" | "accountant" | "billing_viewer";

export type DocType =
  | "contract"
  | "addendum"
  | "payment_record"
  | "invoice"
  | "debt_reconciliation"
  | "handover_minutes"
  | "correspondence"
  | "meeting_minutes"
  // 0052 (C2): usable in every zone.
  | "decision"
  | "license"
  | "other";

/** Document zone (0052): Hành chính / Khách hàng / Nhà cung cấp. */
export type DocumentZone = "admin" | "customer" | "supplier";

export type CourseStatus = "draft" | "published";

export type VideoProvider = "youtube" | "vimeo" | "self_hosted";

// NOTE: these are `type` aliases (not interfaces) on purpose. supabase-js's
// GenericTable constrains Row/Insert/Update to Record<string, unknown>, which
// interfaces do not satisfy (no implicit index signature) but type aliases do.
export type Profile = {
  id: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

/**
 * A partner (0050): customer and/or supplier. Shared by Documents (the
 * "công ty" above projects) and Billing (Bên A of the HSTT). Text fields are
 * null when empty.
 */
export type Client = {
  id: string;
  /** "Tên công ty (in hoa)", printed as Bên A. */
  name: string;
  code: string;
  address: string | null;
  tax_code: string | null;
  phone: string | null;
  /** "Tên công ty (chữ thường)": the HSTT "Căn cứ" sentence; falls back to name. */
  name_normal: string | null;
  /** HSTT file name "HSTT T08.2026 - {short_name} - TP.xlsx". */
  short_name: string | null;
  email: string | null;
  bank_account: string | null;
  bank_name: string | null;
  representative: string | null;
  representative_title: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  misa_code: string | null;
  note: string | null;
  is_customer: boolean;
  is_supplier: boolean;
  /** B3 relations with TP (suppliers only). */
  rents_to_tp: boolean;
  rents_from_tp: boolean;
  trades_with_tp: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * One row of partners_import (0050): id null = insert; otherwise an update
 * where an absent key keeps the current value and null clears it.
 */
export type PartnerImportPayload = { id: string | null } & Partial<
  Pick<
    Client,
    | "code"
    | "name"
    | ClientTextField
    | "is_customer"
    | "is_supplier"
    | "rents_to_tp"
    | "rents_from_tp"
    | "trades_with_tp"
  >
>;

/** Columns of Client that hold optional text (null = empty). */
export type ClientTextField =
  | "address"
  | "tax_code"
  | "phone"
  | "name_normal"
  | "short_name"
  | "email"
  | "bank_account"
  | "bank_name"
  | "representative"
  | "representative_title"
  | "contact_name"
  | "contact_phone"
  | "misa_code"
  | "note";

export type Project = {
  id: string;
  name: string;
  code: string;
  client_id: string;
  status: "active" | "archived";
  /** Construction site address (0050). */
  address: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ProjectMember = {
  project_id: string;
  user_id: string;
  assigned_by: string | null;
  assigned_at: string;
};

export type DocumentRow = {
  id: string;
  /** Folder the document is filed in (0052). */
  folder_id: string;
  /** Mirror of the folder's project, filled by a trigger; null outside projects (0052). */
  project_id: string | null;
  doc_type: DocType;
  canonical_name: string;
  storage_path: string;
  /** One of DOCUMENT_MIME_TYPES (lib/documents/file-types.ts; 0051). */
  mime_type: string;
  file_size: number;
  signed_attested: boolean;
  uploaded_by: string;
  created_at: string;
};

/**
 * Folder tree (0052). A child inherits zone / client / project from its
 * parent (trigger). A project's root folder has project_id set, no parent and
 * no name (the UI shows the project's name).
 */
export type DocumentFolder = {
  id: string;
  zone: DocumentZone;
  client_id: string | null;
  project_id: string | null;
  parent_id: string | null;
  name: string | null;
  depth: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Users allowed to upload / create folders in the Hành chính zone (0052). */
export type DocumentAdminUploader = {
  user_id: string;
  granted_by: string | null;
  granted_at: string;
};

export type ShareLink = {
  id: string;
  document_id: string;
  token: string;
  /** 12-character base62 code for /s/<code> (0053). */
  short_code: string;
  expires_at: string;
  revoked_at: string | null;
  created_by: string;
  created_at: string;
};

export type FolderShareLink = {
  id: string;
  client_id: string;
  token: string;
  /** 12-character base62 code for /s/<code> (0053). */
  short_code: string;
  expires_at: string;
  revoked_at: string | null;
  created_by: string;
  created_at: string;
};

/** Several files of one zone + partner behind one short link (C6, 0053). */
export type ShareBundle = {
  id: string;
  name: string;
  zone: DocumentZone;
  /** Null only for the Hành chính zone. */
  client_id: string | null;
  short_code: string;
  expires_at: string;
  revoked_at: string | null;
  created_by: string;
  created_at: string;
};

export type ShareBundleItem = {
  bundle_id: string;
  document_id: string;
  position: number;
};

export type FeedbackKind = "bug" | "idea" | "feature";
export type FeedbackStatus = "new" | "in_progress" | "done" | "wont_do";
export type FeedbackModule = "documents" | "academy" | "billing" | "partners" | "admin" | "other";

/** F1 feedback / bug report ticket (0054). */
export type FeedbackTicket = {
  id: string;
  /** Short number shown as #12. */
  number: number;
  kind: FeedbackKind;
  title: string;
  description: string;
  module: FeedbackModule;
  /** Path + query of the page it was sent from. */
  page_url: string | null;
  /** Browser details: user agent, viewport, app version. */
  context: Record<string, unknown>;
  status: FeedbackStatus;
  assignee_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  /** Last comment or event (server-managed). */
  last_activity_at: string;
  /** When the creator last opened the thread (trigger sets it to now()). */
  creator_seen_at: string;
};

/** comment: written by a person; status / assign: written by the trigger. */
export type FeedbackCommentKind = "comment" | "status" | "assign";

export type FeedbackComment = {
  id: string;
  ticket_id: string;
  author_id: string | null;
  kind: FeedbackCommentKind;
  body: string;
  /** status: { from, to } statuses; assign: { from, to } user ids. */
  meta: Record<string, unknown>;
  created_at: string;
};

export type FeedbackAttachment = {
  id: string;
  ticket_id: string;
  /** Null: attached to the ticket itself. */
  comment_id: string | null;
  storage_path: string;
  file_name: string;
  mime_type: "image/png" | "image/jpeg" | "image/webp";
  file_size: number;
  uploaded_by: string;
  created_at: string;
};

export type Course = {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  instructor: string | null;
  thumbnail_path: string | null;
  status: CourseStatus;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Chapter = {
  id: string;
  course_id: string;
  title: string;
  position: number;
  created_at: string;
  updated_at: string;
};

export type Lesson = {
  id: string;
  course_id: string;
  chapter_id: string;
  title: string;
  description: string | null;
  video_url: string | null;
  video_provider: VideoProvider | null;
  video_storage_path: string | null;
  video_file_name: string | null;
  video_file_size: number | null;
  position: number;
  created_at: string;
  updated_at: string;
};

export type LessonFile = {
  id: string;
  lesson_id: string;
  storage_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  created_by: string | null;
  created_at: string;
};

export type CourseEnrollment = {
  user_id: string;
  course_id: string;
  enrolled_at: string;
  completed_at: string | null;
};

export type LessonProgress = {
  user_id: string;
  lesson_id: string;
  course_id: string;
  completed_at: string;
};

export type QuizQuestion = {
  id: string;
  chapter_id: string;
  prompt: string;
  position: number;
  created_at: string;
  updated_at: string;
};

export type QuizOption = {
  id: string;
  question_id: string;
  label: string;
  is_correct: boolean;
  position: number;
  created_at: string;
};

export type ChapterQuizPass = {
  user_id: string;
  chapter_id: string;
  course_id: string;
  passed_at: string;
};

export type LessonNote = {
  user_id: string;
  lesson_id: string;
  course_id: string;
  content: string;
  updated_at: string;
};

export type CourseFile = {
  id: string;
  course_id: string;
  storage_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  created_by: string | null;
  created_at: string;
};

export type ActivityLog = {
  id: number;
  actor_user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  created_at: string;
};

// ---------------------------------------------------------------------------
// MISA AMIS Kế toán (ACT Open API) — read-only master data cache.
// Money/quantity columns are `numeric` in Postgres; supabase-js returns them as
// strings, so they are typed as `string | null` to avoid float precision loss.
// ---------------------------------------------------------------------------
export type MisaSyncStatus = "running" | "success" | "error";
export type MisaSyncTrigger = "manual" | "cron";

export type MisaToken = {
  id: string;
  org_company_code: string;
  access_token: string;
  tenant_code: string | null;
  app_name: string | null;
  expired_at: string;
  created_at: string;
  updated_at: string;
};

export type MisaCustomer = {
  id: string;
  misa_id: string;
  code: string | null;
  name: string;
  tax_code: string | null;
  phone: string | null;
  address: string | null;
  object_type: string | null;
  is_deleted: boolean;
  raw: Record<string, unknown>;
  misa_modified_at: string | null;
  synced_at: string;
  created_at: string;
  updated_at: string;
};

export type MisaProduct = {
  id: string;
  misa_id: string;
  code: string | null;
  name: string;
  unit: string | null;
  category: string | null;
  is_deleted: boolean;
  raw: Record<string, unknown>;
  misa_modified_at: string | null;
  synced_at: string;
  created_at: string;
  updated_at: string;
};

export type MisaStock = {
  id: string;
  misa_id: string;
  code: string | null;
  name: string;
  is_deleted: boolean;
  raw: Record<string, unknown>;
  misa_modified_at: string | null;
  synced_at: string;
  created_at: string;
  updated_at: string;
};

export type MisaInventoryBalance = {
  id: string;
  stock_misa_id: string | null;
  product_misa_id: string | null;
  product_code: string | null;
  product_name: string | null;
  stock_code: string | null;
  stock_name: string | null;
  quantity: string | null;
  value: string | null;
  as_of: string | null;
  raw: Record<string, unknown>;
  synced_at: string;
  created_at: string;
  updated_at: string;
};

export type MisaSyncState = {
  data_type: string;
  last_sync_time: string | null;
  last_deleted_sync_time: string | null;
  updated_at: string;
};

export type MisaSyncLog = {
  id: number;
  data_type: string;
  status: MisaSyncStatus;
  started_at: string;
  finished_at: string | null;
  records_upserted: number;
  records_deleted: number;
  error: string | null;
  triggered_by: MisaSyncTrigger;
  actor_user_id: string | null;
};

export type BillingCalcStatus = "draft" | "confirmed" | "voided";

export type BillingContract = {
  id: string;
  code: string;
  customer_name: string;
  project_name: string;
  contract_no: string;
  misa_kho: string;
  period_start_day: number;
  contract_start: string | null;
  active: boolean;
  /** Seeded "giả định" contract (Excel tool prices), for comparison only. */
  is_demo: boolean;
  /** Warehouse name as on MISA (0036); '' until known. */
  misa_kho_name: string;
  /** A3 day rule (0048): delivery day billed (default), return day billed (default not). */
  count_delivery_day: boolean;
  count_return_day: boolean;
  /** B4 (0050): construction site this contract belongs to. */
  project_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type BillingContractItem = {
  id: string;
  contract_id: string;
  name: string;
  unit: string;
  unit_price: number;
  ma_hang: string[];
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type BillingExcludedCode = {
  contract_id: string;
  ma_hang: string;
  created_at: string;
};

export type BillingExcludedRange = {
  id: string;
  /** null = applies to every contract. */
  contract_id: string | null;
  date_from: string;
  date_to: string;
  reason: string;
  created_by: string | null;
  created_at: string;
};

export type BillingMisaUpload = {
  id: string;
  storage_path: string;
  file_name: string;
  size_bytes: number;
  sha256: string;
  file_from: string;
  file_to: string;
  layout: string;
  warehouse_count: number;
  warnings: string[];
  uploaded_by: string;
  created_at: string;
};

export type BillingRentCalculation = {
  id: string;
  contract_id: string;
  /** "YYYY-MM" for a billing-month (HSTT) calculation; null for a custom date range. */
  period_month: string | null;
  period_from: string;
  period_to: string;
  upload_ids: string[];
  /** The contract config the engine ran with (prices may change later). */
  contract_snapshot: ContractConfig;
  excluded_ranges: DateRange[];
  /** numeric(20,4): may arrive as a string; normalise with toAmount(). */
  total_amount: number | string;
  result: RentResult;
  /** 0048: which voucher date it was computed with ('posting' for every row before A7). */
  date_basis: DateBasis;
  /** 0048: copy of the manual voucher dates (A2) it used. */
  voucher_overrides: VoucherOverride[];
  /** 0048: A3 day rule it used. */
  count_delivery_day: boolean;
  count_return_day: boolean;
  /** Copied from the contract by a trigger (0032); demo calculations can't be confirmed. */
  is_demo: boolean;
  status: BillingCalcStatus;
  created_by: string;
  created_at: string;
  confirmed_by: string | null;
  confirmed_at: string | null;
  voided_by: string | null;
  voided_at: string | null;
};

/** Manual date of one voucher of a contract (A2, 0048). */
export type BillingVoucherOverride = {
  id: string;
  contract_id: string;
  so_ct: string;
  /** Voucher date before the override (Ngày chứng từ). */
  original_date: string;
  /** Engine date: delivery = first billed day; return = first day NOT billed. */
  new_date: string;
  direction: VoucherOverride["direction"];
  note: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** One price row per (warehouse contract, MISA code) (0036). */
export type BillingPriceLine = {
  id: string;
  contract_id: string;
  ma_vt: string;
  /** MISA name / unit ('' = not known yet). */
  ten_vt: string;
  dvt: string;
  /** Integer VND per day; 0 = not billed. */
  unit_price: number;
  /** HSTT overrides; null = use the MISA value. */
  print_name: string | null;
  print_dvt: string | null;
  note: string;
  sort_order: number;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Audit row of a confirmed Excel import (0036). */
export type BillingPriceImport = {
  id: string;
  mode: "upsert" | "replace";
  file_name: string;
  size_bytes: number;
  sha256: string;
  storage_path: string;
  row_count: number;
  columns: string[];
  contracts_created: number;
  contracts_updated: number;
  lines_inserted: number;
  lines_updated: number;
  lines_deleted: number;
  lines_unchanged: number;
  warnings: string[];
  changes: PriceImportChange[];
  created_by: string;
  created_at: string;
};

export type BillingMonthFileStatus = "active" | "superseded";

/** A MISA upload registered as one version of a data month (0035). */
export type BillingMisaMonthFile = {
  id: string;
  upload_id: string;
  /** "YYYY-MM". */
  month: string;
  version: number;
  status: BillingMonthFileStatus;
  /** null for rows backfilled by 0037 until the file is read again. */
  voucher_count: number | null;
  catalog: MisaCatalog | null;
  created_by: string;
  created_at: string;
  superseded_by: string | null;
  superseded_at: string | null;
};

// ───────────── HSTT export (0038) ─────────────
// Money columns are bigint (integer VND); supabase-js returns them as numbers.

/** Bên B (TP): the single row id = 1. Only admins update it. */
export type CompanyProfile = {
  id: 1;
  ten_in_hoa: string;
  /** ĐNTT header, contains a line break. */
  ten_2_dong: string;
  ten_thuong: string;
  ten_thu_huong: string;
  dia_chi: string;
  dia_chi_ngan: string;
  dien_thoai: string;
  so_tk: string;
  /** Bank + branch, printed after "Tại ". */
  ngan_hang: string;
  mst: string;
  dai_dien: string;
  chuc_vu: string;
  noi_lap: string;
  /** Contact details for the share pages' footer (0051); not printed on the HSTT. */
  email: string;
  website: string;
  zalo: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * Bên A before 0050. Frozen (read-only) since 0050: Bên A now lives in
 * clients; client_id records where each row went.
 */
export type BillingCustomer = {
  id: string;
  ten_in_hoa: string;
  ten_thuong: string;
  /** Used in the file name "HSTT T08.2026 - {ten_rut_gon} - TP.xlsx". */
  ten_rut_gon: string;
  dia_chi: string;
  dien_thoai: string;
  so_tk: string;
  ngan_hang: string;
  mst: string;
  dai_dien: string;
  chuc_vu: string;
  note: string;
  client_id: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** HSTT fields of a contract (1:1 with billing_contracts, optional). */
export type BillingContractHstt = {
  contract_id: string;
  /** Bên A before 0050 (billing_customers); no longer written. */
  customer_id: string | null;
  /** Bên A (clients) since 0050. */
  client_id: string | null;
  contract_type: string;
  contract_date: string | null;
  du_an_ten: string;
  du_an_dia_chi: string;
  /** null = the "Căn cứ" sentence is generated. */
  can_cu_override: string | null;
  vat_percent: number;
  /** One note for the whole ĐCCN "Đã tạm ứng" line. */
  advances_note: string;
  /** Debt at the END of opening_debt_month ("YYYY-MM"); both null or both set. */
  opening_debt: number | null;
  opening_debt_month: string | null;
  /** Rent days of the contract value {{hd.gia_tri}} (0057, Thacons: 30); null = not printed. */
  contract_rent_days: number | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Quantity of a MISA code in the contract or one appendix (0057, A6 P4). */
export type BillingContractQuantitySource = "contract" | "appendix";
export type BillingContractQuantity = {
  id: string;
  contract_id: string;
  ma_vt: string;
  source: BillingContractQuantitySource;
  doc_no: string;
  doc_date: string | null;
  qty: number;
  note: string;
  sort_order: number;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Trips of one vehicle in a period billed by hand (billing_hand_periods.transport). */
export type HandPeriodTransport = { name: string; trips: number; unit_price: number };

/**
 * What a period billed by hand before the web (month <= opening_debt_month)
 * did differently from the formula (0057, docs/billing-rules.md 7c). No row =
 * the formula, no trip.
 */
export type BillingHandPeriod = {
  id: string;
  contract_id: string;
  period_month: string;
  excluded_ranges: { from: string; to: string; reason: string }[];
  transport: HandPeriodTransport[];
  note: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type BillingTransportPrice = {
  id: string;
  contract_id: string;
  name: string;
  unit: string;
  unit_price: number;
  sort_order: number;
  active: boolean;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** One advance paid by Bên A; the HSTT writes their sum as =a+b+... */
export type BillingContractAdvance = {
  id: string;
  contract_id: string;
  amount: number;
  paid_on: string | null;
  sort_order: number;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Typed per period, keyed like the confirmed calculation (contract, period_from). */
export type BillingPeriodInput = {
  id: string;
  contract_id: string;
  period_from: string;
  period_to: string;
  paid_in_period: number;
  /** null = computed from the chain of confirmed periods. */
  opening_debt_override: number | null;
  note: string;
  /** VAT invoice of the period, printed on the XNCN (0046). "" = not issued yet. */
  invoice_no: string;
  invoice_date: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * One payment of Bên A in a period (0046, XNCN section 3). When a period has
 * rows, paid_in_period is their sum (written by savePeriodInputs).
 */
export type BillingPeriodPayment = {
  id: string;
  period_input_id: string;
  paid_on: string | null;
  description: string;
  amount: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type BillingDebtHistoryKind = "invoice" | "payment";

/**
 * One line of the debt kept by hand before the app (0047): a VAT invoice
 * (phát sinh tăng) or a payment of Bên A (phát sinh giảm). Accepted only when
 * Σ invoice - Σ payment = billing_contract_hstt.opening_debt; the XNCN then
 * prints these lines instead of "Công nợ đến hết tháng …".
 */
export type BillingDebtHistory = {
  id: string;
  contract_id: string;
  kind: BillingDebtHistoryKind;
  happened_on: string | null;
  doc_no: string;
  description: string;
  amount: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type BillingTransportChargeMode = "now" | "end_of_term";

export type BillingPeriodTransport = {
  id: string;
  period_input_id: string;
  transport_price_id: string;
  /** Column G; null = blank cell. */
  trips: number | null;
  /** Column F ("lũy kế"). */
  cumulative_trips: number | null;
  /** Copied from billing_transport_prices when entered. */
  unit_price: number;
  charge_mode: BillingTransportChargeMode;
  note: string;
  created_at: string;
  updated_at: string;
};

export type BillingPeriodDeduction = {
  id: string;
  period_input_id: string;
  label: string;
  amount: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

// --- Period presets (0040) ---------------------------------------------------

/** "Mẫu kỳ": start day (1-28) + length in months (lib/billing/period-presets.ts). */
export type BillingPeriodPreset = {
  id: string;
  name: string;
  start_day: number;
  months: 1 | 3 | 6 | 12;
  sort_order: number;
  active: boolean;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Default preset of a contract (1:1, optional; side table so billing_contracts is untouched). */
export type BillingContractPeriodPreset = {
  contract_id: string;
  preset_id: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

// --- Customer HSTT templates (0041) -------------------------------------------

export type HsttTemplateStatus = "active" | "retired";

/** A customer HSTT template; its current file is the highest version. */
export type BillingHsttTemplate = {
  id: string;
  name: string;
  description: string;
  status: HsttTemplateStatus;
  created_by: string;
  created_at: string;
  retired_by: string | null;
  retired_at: string | null;
  updated_at: string;
};

/** One uploaded template file (immutable). Bucket `billing-templates`. */
export type BillingHsttTemplateVersion = {
  id: string;
  template_id: string;
  version: number;
  storage_path: string;
  file_name: string;
  size_bytes: number;
  sha256: string;
  /** validateTemplate report; only reports without errors are stored. */
  report: TemplateReport;
  note: string;
  /** "Dùng lại phiên bản này": the version whose file this one re-publishes. */
  reused_from: string | null;
  created_by: string;
  created_at: string;
};

/** Contract -> template (no row = standard TP template). */
export type BillingContractHsttTemplate = {
  contract_id: string;
  template_id: string;
  assigned_by: string;
  assigned_at: string;
};

/** One HSTT download; outlives the contract (code + customer snapshot). */
export type BillingHsttExport = {
  id: string;
  contract_id: string | null;
  calculation_id: string | null;
  contract_code: string;
  customer_name: string;
  /** 'range' (0049): a calculation over a custom date range (A4). */
  kind: "period" | "range";
  /** Null on 'range' rows (0049). */
  period_month: string | null;
  /** The range of a 'range' row (0049); null on 'period' rows. */
  period_from: string | null;
  period_to: string | null;
  /** null = standard template. */
  template_version_id: string | null;
  template_sha256: string;
  file_name: string;
  after_tax: number;
  /** Null on 'range' rows (0049). */
  closing_debt: number | null;
  exported_by: string;
  exported_at: string;
};

type Insert<T, Optional extends keyof T> = Omit<T, Optional> &
  Partial<Pick<T, Optional>>;

interface Table<Row, Ins, Upd> {
  Row: Row;
  Insert: Ins;
  Update: Upd;
  // Required by supabase-js's schema constraint; we don't type FK joins here.
  Relationships: [];
}

export interface Database {
  public: {
    Tables: {
      profiles: Table<
        Profile,
        Insert<Profile, "created_at" | "updated_at" | "full_name" | "role" | "is_active">,
        Partial<Profile>
      >;
      clients: Table<
        Client,
        Insert<
          Client,
          | "id"
          | "created_at"
          | "updated_at"
          | "created_by"
          | "updated_by"
          | ClientTextField
          | "is_customer"
          | "is_supplier"
          | "rents_to_tp"
          | "rents_from_tp"
          | "trades_with_tp"
        >,
        Partial<Client>
      >;
      projects: Table<
        Project,
        Insert<Project, "id" | "created_at" | "updated_at" | "created_by" | "status" | "address">,
        Partial<Project>
      >;
      project_members: Table<
        ProjectMember,
        Insert<ProjectMember, "assigned_at" | "assigned_by">,
        Partial<ProjectMember>
      >;
      documents: Table<
        DocumentRow,
        // project_id is filled from the folder by a trigger (0052).
        Insert<DocumentRow, "id" | "created_at" | "mime_type" | "project_id">,
        Partial<DocumentRow>
      >;
      document_folders: Table<
        DocumentFolder,
        // zone / client / project / depth are inherited from the parent (trigger).
        Insert<
          DocumentFolder,
          "id" | "created_at" | "updated_at" | "depth" | "client_id" | "project_id" | "parent_id" | "name" | "created_by"
        >,
        Partial<Pick<DocumentFolder, "name">>
      >;
      document_admin_uploaders: Table<
        DocumentAdminUploader,
        Insert<DocumentAdminUploader, "granted_at">,
        Partial<DocumentAdminUploader>
      >;
      share_links: Table<
        ShareLink,
        Insert<ShareLink, "id" | "created_at" | "token" | "short_code" | "revoked_at">,
        Partial<ShareLink>
      >;
      folder_share_links: Table<
        FolderShareLink,
        Insert<FolderShareLink, "id" | "created_at" | "token" | "short_code" | "revoked_at">,
        Partial<FolderShareLink>
      >;
      share_bundles: Table<
        ShareBundle,
        // No insert policy: bundles are created by share_bundle_create().
        Record<string, never>,
        // Only revoked_at may change (trigger share_bundles_freeze).
        Partial<Pick<ShareBundle, "revoked_at">>
      >;
      share_bundle_items: Table<ShareBundleItem, Record<string, never>, Record<string, never>>;
      feedback_tickets: Table<
        FeedbackTicket,
        Pick<FeedbackTicket, "kind" | "title" | "created_by"> &
          Partial<Pick<FeedbackTicket, "description" | "module" | "page_url" | "context">>,
        // Trigger feedback_tickets_guard decides who may change which field.
        Partial<
          Pick<
            FeedbackTicket,
            "kind" | "title" | "description" | "module" | "status" | "assignee_id" | "creator_seen_at"
          >
        >
      >;
      feedback_comments: Table<
        FeedbackComment,
        // People only write comments; status / assign rows come from the trigger.
        Pick<FeedbackComment, "ticket_id" | "author_id" | "body">,
        Record<string, never>
      >;
      feedback_attachments: Table<
        FeedbackAttachment,
        Insert<FeedbackAttachment, "id" | "created_at" | "comment_id">,
        Record<string, never>
      >;
      activity_log: Table<
        ActivityLog,
        Insert<ActivityLog, "id" | "created_at" | "metadata" | "entity_type" | "entity_id" | "ip" | "actor_user_id">,
        Partial<ActivityLog>
      >;
      courses: Table<
        Course,
        Insert<Course, "id" | "created_at" | "updated_at" | "created_by" | "description" | "category" | "instructor" | "thumbnail_path" | "status" | "published_at">,
        Partial<Course>
      >;
      chapters: Table<
        Chapter,
        Insert<Chapter, "id" | "created_at" | "updated_at" | "position">,
        Partial<Chapter>
      >;
      lessons: Table<
        Lesson,
        Insert<Lesson, "id" | "created_at" | "updated_at" | "description" | "video_url" | "video_provider" | "video_storage_path" | "video_file_name" | "video_file_size" | "position">,
        Partial<Lesson>
      >;
      lesson_files: Table<
        LessonFile,
        Insert<LessonFile, "id" | "created_at" | "created_by" | "mime_type">,
        Partial<LessonFile>
      >;
      course_enrollments: Table<
        CourseEnrollment,
        Insert<CourseEnrollment, "enrolled_at" | "completed_at">,
        Partial<CourseEnrollment>
      >;
      lesson_progress: Table<
        LessonProgress,
        Insert<LessonProgress, "completed_at">,
        Partial<LessonProgress>
      >;
      quiz_questions: Table<
        QuizQuestion,
        Insert<QuizQuestion, "id" | "created_at" | "updated_at" | "position">,
        Partial<QuizQuestion>
      >;
      quiz_options: Table<
        QuizOption,
        Insert<QuizOption, "id" | "created_at" | "position" | "is_correct">,
        Partial<QuizOption>
      >;
      chapter_quiz_passes: Table<
        ChapterQuizPass,
        Insert<ChapterQuizPass, "passed_at">,
        Partial<ChapterQuizPass>
      >;
      lesson_notes: Table<
        LessonNote,
        Insert<LessonNote, "content" | "updated_at">,
        Partial<LessonNote>
      >;
      course_files: Table<
        CourseFile,
        Insert<CourseFile, "id" | "created_at" | "created_by" | "mime_type">,
        Partial<CourseFile>
      >;
      misa_token: Table<
        MisaToken,
        Insert<MisaToken, "id" | "created_at" | "updated_at" | "tenant_code" | "app_name">,
        Partial<MisaToken>
      >;
      misa_customers: Table<
        MisaCustomer,
        Insert<
          MisaCustomer,
          | "id"
          | "created_at"
          | "updated_at"
          | "synced_at"
          | "is_deleted"
          | "raw"
          | "name"
          | "code"
          | "tax_code"
          | "phone"
          | "address"
          | "object_type"
          | "misa_modified_at"
        >,
        Partial<MisaCustomer>
      >;
      misa_products: Table<
        MisaProduct,
        Insert<
          MisaProduct,
          | "id"
          | "created_at"
          | "updated_at"
          | "synced_at"
          | "is_deleted"
          | "raw"
          | "name"
          | "code"
          | "unit"
          | "category"
          | "misa_modified_at"
        >,
        Partial<MisaProduct>
      >;
      misa_stocks: Table<
        MisaStock,
        Insert<
          MisaStock,
          | "id"
          | "created_at"
          | "updated_at"
          | "synced_at"
          | "is_deleted"
          | "raw"
          | "name"
          | "code"
          | "misa_modified_at"
        >,
        Partial<MisaStock>
      >;
      misa_inventory_balances: Table<
        MisaInventoryBalance,
        Insert<
          MisaInventoryBalance,
          | "id"
          | "created_at"
          | "updated_at"
          | "synced_at"
          | "raw"
          | "stock_misa_id"
          | "product_misa_id"
          | "product_code"
          | "product_name"
          | "stock_code"
          | "stock_name"
          | "quantity"
          | "value"
          | "as_of"
        >,
        Partial<MisaInventoryBalance>
      >;
      misa_sync_state: Table<
        MisaSyncState,
        Insert<MisaSyncState, "updated_at" | "last_sync_time" | "last_deleted_sync_time">,
        Partial<MisaSyncState>
      >;
      misa_sync_log: Table<
        MisaSyncLog,
        Insert<
          MisaSyncLog,
          | "id"
          | "status"
          | "started_at"
          | "finished_at"
          | "records_upserted"
          | "records_deleted"
          | "error"
          | "triggered_by"
          | "actor_user_id"
        >,
        Partial<MisaSyncLog>
      >;
      billing_contracts: Table<
        BillingContract,
        Insert<
          BillingContract,
          | "id"
          | "contract_no"
          | "period_start_day"
          | "contract_start"
          | "active"
          | "is_demo"
          | "misa_kho_name"
          | "count_delivery_day"
          | "count_return_day"
          | "project_id"
          | "created_by"
          | "created_at"
          | "updated_at"
        >,
        Partial<BillingContract>
      >;
      billing_contract_items: Table<
        BillingContractItem,
        Insert<BillingContractItem, "id" | "sort_order" | "created_at" | "updated_at">,
        Partial<BillingContractItem>
      >;
      billing_excluded_codes: Table<
        BillingExcludedCode,
        Insert<BillingExcludedCode, "created_at">,
        Partial<BillingExcludedCode>
      >;
      billing_excluded_ranges: Table<
        BillingExcludedRange,
        Insert<BillingExcludedRange, "id" | "contract_id" | "created_by" | "created_at">,
        Partial<BillingExcludedRange>
      >;
      billing_misa_uploads: Table<
        BillingMisaUpload,
        Insert<BillingMisaUpload, "id" | "warehouse_count" | "warnings" | "created_at">,
        Partial<BillingMisaUpload>
      >;
      billing_rent_calculations: Table<
        BillingRentCalculation,
        Insert<
          BillingRentCalculation,
          | "id"
          | "period_month"
          | "is_demo"
          | "excluded_ranges"
          | "status"
          | "created_at"
          | "confirmed_by"
          | "confirmed_at"
          | "voided_by"
          | "voided_at"
          | "date_basis"
          | "voucher_overrides"
          | "count_delivery_day"
          | "count_return_day"
        >,
        Partial<BillingRentCalculation>
      >;
      billing_voucher_overrides: Table<
        BillingVoucherOverride,
        Insert<BillingVoucherOverride, "id" | "created_by" | "updated_by" | "created_at" | "updated_at">,
        Partial<BillingVoucherOverride>
      >;
      billing_price_lines: Table<
        BillingPriceLine,
        Insert<
          BillingPriceLine,
          | "id"
          | "ten_vt"
          | "dvt"
          | "print_name"
          | "print_dvt"
          | "note"
          | "sort_order"
          | "updated_by"
          | "created_at"
          | "updated_at"
        >,
        Partial<BillingPriceLine>
      >;
      billing_price_imports: Table<
        BillingPriceImport,
        Insert<
          BillingPriceImport,
          | "id"
          | "columns"
          | "contracts_created"
          | "contracts_updated"
          | "lines_inserted"
          | "lines_updated"
          | "lines_deleted"
          | "lines_unchanged"
          | "warnings"
          | "changes"
          | "created_at"
        >,
        Record<string, never>
      >;
      billing_misa_month_files: Table<
        BillingMisaMonthFile,
        Insert<
          BillingMisaMonthFile,
          "id" | "status" | "voucher_count" | "catalog" | "created_at" | "superseded_by" | "superseded_at"
        >,
        Partial<Pick<BillingMisaMonthFile, "status" | "voucher_count" | "catalog">>
      >;
      company_profile: Table<
        CompanyProfile,
        // No insert policy: the row is created by 0039.
        Record<string, never>,
        Partial<Omit<CompanyProfile, "id" | "created_at" | "updated_at">>
      >;
      billing_customers: Table<
        BillingCustomer,
        Insert<
          BillingCustomer,
          | "id"
          | "ten_thuong"
          | "ten_rut_gon"
          | "dia_chi"
          | "dien_thoai"
          | "so_tk"
          | "ngan_hang"
          | "mst"
          | "dai_dien"
          | "chuc_vu"
          | "note"
          | "client_id"
          | "created_by"
          | "updated_by"
          | "created_at"
          | "updated_at"
        >,
        Partial<BillingCustomer>
      >;
      billing_contract_hstt: Table<
        BillingContractHstt,
        Insert<
          BillingContractHstt,
          | "customer_id"
          | "client_id"
          | "contract_type"
          | "contract_date"
          | "du_an_ten"
          | "du_an_dia_chi"
          | "can_cu_override"
          | "vat_percent"
          | "advances_note"
          | "opening_debt"
          | "opening_debt_month"
          | "contract_rent_days"
          | "updated_by"
          | "created_at"
          | "updated_at"
        >,
        Partial<BillingContractHstt>
      >;
      billing_contract_quantities: Table<
        BillingContractQuantity,
        Insert<
          BillingContractQuantity,
          "id" | "source" | "doc_no" | "doc_date" | "note" | "sort_order" | "updated_by" | "created_at" | "updated_at"
        >,
        Partial<BillingContractQuantity>
      >;
      billing_hand_periods: Table<
        BillingHandPeriod,
        Insert<BillingHandPeriod, "id" | "excluded_ranges" | "transport" | "note" | "updated_by" | "created_at" | "updated_at">,
        Partial<BillingHandPeriod>
      >;
      billing_transport_prices: Table<
        BillingTransportPrice,
        Insert<
          BillingTransportPrice,
          "id" | "unit" | "sort_order" | "active" | "updated_by" | "created_at" | "updated_at"
        >,
        Partial<BillingTransportPrice>
      >;
      billing_contract_advances: Table<
        BillingContractAdvance,
        Insert<BillingContractAdvance, "id" | "paid_on" | "sort_order" | "updated_by" | "created_at" | "updated_at">,
        Partial<BillingContractAdvance>
      >;
      billing_period_inputs: Table<
        BillingPeriodInput,
        Insert<
          BillingPeriodInput,
          | "id"
          | "paid_in_period"
          | "opening_debt_override"
          | "note"
          | "invoice_no"
          | "invoice_date"
          | "updated_by"
          | "created_at"
          | "updated_at"
        >,
        Partial<BillingPeriodInput>
      >;
      billing_period_transport: Table<
        BillingPeriodTransport,
        Insert<
          BillingPeriodTransport,
          "id" | "trips" | "cumulative_trips" | "charge_mode" | "note" | "created_at" | "updated_at"
        >,
        Partial<BillingPeriodTransport>
      >;
      billing_period_deductions: Table<
        BillingPeriodDeduction,
        Insert<BillingPeriodDeduction, "id" | "sort_order" | "created_at" | "updated_at">,
        Partial<BillingPeriodDeduction>
      >;
      billing_period_payments: Table<
        BillingPeriodPayment,
        Insert<BillingPeriodPayment, "id" | "paid_on" | "description" | "sort_order" | "created_at" | "updated_at">,
        Partial<BillingPeriodPayment>
      >;
      billing_debt_history: Table<
        BillingDebtHistory,
        Insert<BillingDebtHistory, "id" | "happened_on" | "doc_no" | "description" | "sort_order" | "created_at" | "updated_at">,
        Partial<BillingDebtHistory>
      >;
      billing_period_presets: Table<
        BillingPeriodPreset,
        Insert<BillingPeriodPreset, "id" | "sort_order" | "active" | "updated_by" | "created_at" | "updated_at">,
        Partial<BillingPeriodPreset>
      >;
      billing_contract_period_presets: Table<
        BillingContractPeriodPreset,
        Insert<BillingContractPeriodPreset, "updated_by" | "created_at" | "updated_at">,
        Partial<BillingContractPeriodPreset>
      >;
      billing_hstt_templates: Table<
        BillingHsttTemplate,
        Insert<
          BillingHsttTemplate,
          "id" | "description" | "status" | "created_at" | "retired_by" | "retired_at" | "updated_at"
        >,
        Partial<Pick<BillingHsttTemplate, "name" | "description" | "status">>
      >;
      /** Insert through billing_add_hstt_template_version; no update policy (immutable). */
      billing_hstt_template_versions: Table<
        BillingHsttTemplateVersion,
        Insert<BillingHsttTemplateVersion, "id" | "note" | "reused_from" | "created_at">,
        Partial<BillingHsttTemplateVersion>
      >;
      /** assigned_by / assigned_at are set by the guard trigger. */
      billing_contract_hstt_templates: Table<
        BillingContractHsttTemplate,
        Insert<BillingContractHsttTemplate, "assigned_at">,
        Partial<Pick<BillingContractHsttTemplate, "template_id" | "assigned_by">>
      >;
      billing_hstt_exports: Table<
        BillingHsttExport,
        Insert<
          BillingHsttExport,
          "id" | "calculation_id" | "template_version_id" | "exported_at" | "kind" | "period_from" | "period_to"
        >,
        Partial<BillingHsttExport>
      >;
    };
    Views: {
      // Service-role only (see 0020_user_emails_view.sql).
      user_emails: {
        Row: { id: string; email: string | null };
        Relationships: [];
      };
    };
    Functions: {
      share_bundle_create: {
        Args: { p_name: string; p_expires_at: string; p_document_ids: string[] };
        Returns: { id: string; short_code: string }[];
      };
      public_company_contact: {
        Args: Record<string, never>;
        Returns: Pick<CompanyProfile, "ten_thuong" | "dia_chi" | "dien_thoai" | "email" | "website" | "zalo">[];
      };
      document_counts_by_client: {
        Args: Record<string, never>;
        Returns: { client_id: string; client_name: string; doc_count: number }[];
      };
      document_folder_stats: {
        Args: Record<string, never>;
        Returns: { folder_id: string; doc_count: number; byte_sum: number }[];
      };
      document_counts_by_partner_zone: {
        Args: Record<string, never>;
        Returns: { zone: DocumentZone; client_id: string; client_name: string; doc_count: number }[];
      };
      document_stats_by_project: {
        Args: { p_client_id: string };
        Returns: { project_id: string; doc_count: number; byte_sum: number }[];
      };
      billing_save_price_lines: {
        Args: { p_contract_id: string; p_lines: PriceLinePayload[] };
        Returns: undefined;
      };
      partners_import: {
        Args: { p_rows: PartnerImportPayload[] };
        Returns: { inserted: number; updated: number };
      };
      billing_import_price_lines: {
        Args: { p_import: PriceImportPayload };
        Returns: PriceImportCounts & { import_id: string };
      };
      /** 0058 (draft): whole contracts from the Excel import, in one transaction. */
      billing_import_contracts: {
        Args: { p_import: { contracts: PayloadContract[]; prices: PriceImportPayload | null } };
        Returns: Omit<ContractImportCounts, "contracts_updated"> & {
          contracts_updated: number;
          vehicles_deactivated: number;
          prices: (PriceImportCounts & { import_id: string }) | null;
        };
      };
      billing_add_month_file: {
        Args: {
          p_upload: {
            id: string;
            storage_path: string;
            file_name: string;
            size_bytes: number;
            sha256: string;
            file_from: string;
            file_to: string;
            layout: string;
            warehouse_count: number;
            warnings: string[];
          };
          p_voucher_count: number;
          p_catalog: MisaCatalog;
        };
        Returns: { month: string; version: number; replaced_upload_id: string | null };
      };
      billing_add_hstt_template_version: {
        Args: {
          /** null = new template named p_name. */
          p_template_id: string | null;
          p_name: string | null;
          p_file: {
            storage_path: string;
            file_name: string;
            size_bytes: number;
            sha256: string;
            note?: string;
            reused_from?: string | null;
          };
          p_report: TemplateReport;
        };
        Returns: { template_id: string; version_id: string; version: number };
      };
      /** Revoked from the app by 0037 (old price tables frozen); kept for the revert path. */
      billing_save_contract_config: {
        Args: {
          p_contract_id: string;
          p_items: { name: string; unit: string; unit_price: number; ma_hang: string[] }[];
          p_excluded: string[];
        };
        Returns: undefined;
      };
    };
    Enums: {
      user_role: UserRole;
      doc_type: DocType;
      course_status: CourseStatus;
      billing_calc_status: BillingCalcStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}
