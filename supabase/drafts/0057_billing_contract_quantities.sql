-- DRAFT – not in supabase/migrations/ until the project owner approves it.
-- Design: docs/thiet-ke-a6-mau-khach.md section 8.
--
-- A6: HSTT in a customer's own template (Thacons). Two additions:
--
-- 1. billing_contract_quantities: the quantity of each MISA code written in
--    the contract and each appendix (one row per document line), e.g.
--    "Cây chống 2,5m: 1.530 cây theo HĐ, +500 theo PL01". Used by:
--    - the "Theo hợp đồng / PLHĐ" columns of the Thacons sheets
--      ({{hd.so_luong}}, {{hd.gia_tri}});
--    - the A5 check "vượt số lượng hợp đồng, cần phụ lục" (closing balance of
--      a code > Σ qty of its rows).
--    Kept apart from billing_price_lines on purpose: the price RPCs
--    (billing_save_price_lines / billing_import_price_lines, 0036), the price
--    Excel import and billing-verify-recalc stay untouched, and saving
--    quantities never changes billing_contracts.updated_at (contracts_md5).
--
-- 2. billing_contract_hstt.contract_rent_days: rent days the contract value is
--    based on (Thacons: 30), for {{hd.gia_tri}} = Σ qty × days × unit price.
--    null = the template does not print a contract value.
--
-- 3. billing_hand_periods: periods billed by hand before the web (month <=
--    billing_contract_hstt.opening_debt_month). The lot tables (A6 P3) rebuild
--    them from the MISA month files by the formula; a row here holds what the
--    hand-made invoice did differently, so "lũy kế đến hết kỳ trước" per lot
--    adds up to the invoices (docs/billing-rules.md section 7c), e.g. Thacons
--    invoice 329: opening stock billed 29 days, i.e. 26/09/2026 not billed:
--      - excluded_ranges: days not billed, same shape as
--        billing_rent_calculations.excluded_ranges ([{from, to, reason}]);
--      - transport: trips of the period ([{name, trips, unit_price}]), for the
--        "số chuyến kỳ trước" columns (hand-made periods have no period input).
--    No row = the formula, no trip.
--
-- Only additions: two new tables, one nullable column. No existing row changes.
-- RLS as the other HSTT tables (0038, 0047): read billing viewer, write billing user.
-- Rollback (to become supabase/revert/0057_billing_contract_quantities.revert.sql):
--   drop table if exists public.billing_hand_periods;
--   drop table if exists public.billing_contract_quantities;
--   alter table public.billing_contract_hstt drop column if exists contract_rent_days;

create table if not exists public.billing_contract_quantities (
  id           uuid primary key default gen_random_uuid(),
  contract_id  uuid not null references public.billing_contracts (id) on delete restrict,
  ma_vt        text not null check (char_length(btrim(ma_vt)) between 1 and 50),
  -- 'contract' = hợp đồng, 'appendix' = phụ lục
  source       text not null default 'contract' check (source in ('contract', 'appendix')),
  doc_no       text not null default '' check (char_length(doc_no) <= 50),
  doc_date     date,
  qty          numeric(20,4) not null check (qty <> 0),
  note         text not null default '' check (char_length(note) <= 300),
  sort_order   integer not null default 0,
  updated_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists billing_contract_quantities_contract_idx
  on public.billing_contract_quantities (contract_id, ma_vt, sort_order);

drop trigger if exists billing_contract_quantities_set_updated_at on public.billing_contract_quantities;
create trigger billing_contract_quantities_set_updated_at
  before update on public.billing_contract_quantities
  for each row execute function public.set_updated_at();

alter table public.billing_contract_quantities enable row level security;

drop policy if exists billing_contract_quantities_select on public.billing_contract_quantities;
create policy billing_contract_quantities_select on public.billing_contract_quantities
  for select to authenticated using ((select private.is_billing_viewer()));

drop policy if exists billing_contract_quantities_insert on public.billing_contract_quantities;
create policy billing_contract_quantities_insert on public.billing_contract_quantities
  for insert to authenticated with check ((select private.is_billing_user()));

drop policy if exists billing_contract_quantities_update on public.billing_contract_quantities;
create policy billing_contract_quantities_update on public.billing_contract_quantities
  for update to authenticated
  using ((select private.is_billing_user())) with check ((select private.is_billing_user()));

drop policy if exists billing_contract_quantities_delete on public.billing_contract_quantities;
create policy billing_contract_quantities_delete on public.billing_contract_quantities
  for delete to authenticated using ((select private.is_billing_user()));

alter table public.billing_contract_hstt
  add column if not exists contract_rent_days integer
    check (contract_rent_days is null or contract_rent_days between 1 and 3650);

create table if not exists public.billing_hand_periods (
  id              uuid primary key default gen_random_uuid(),
  contract_id     uuid not null references public.billing_contracts (id) on delete restrict,
  period_month    text not null check (period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  excluded_ranges jsonb not null default '[]'::jsonb check (jsonb_typeof(excluded_ranges) = 'array'),
  transport       jsonb not null default '[]'::jsonb check (jsonb_typeof(transport) = 'array'),
  note            text not null default '' check (char_length(note) <= 500),
  updated_by      uuid references public.profiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (contract_id, period_month)
);

drop trigger if exists billing_hand_periods_set_updated_at on public.billing_hand_periods;
create trigger billing_hand_periods_set_updated_at
  before update on public.billing_hand_periods
  for each row execute function public.set_updated_at();

alter table public.billing_hand_periods enable row level security;

drop policy if exists billing_hand_periods_select on public.billing_hand_periods;
create policy billing_hand_periods_select on public.billing_hand_periods
  for select to authenticated using ((select private.is_billing_viewer()));

drop policy if exists billing_hand_periods_insert on public.billing_hand_periods;
create policy billing_hand_periods_insert on public.billing_hand_periods
  for insert to authenticated with check ((select private.is_billing_user()));

drop policy if exists billing_hand_periods_update on public.billing_hand_periods;
create policy billing_hand_periods_update on public.billing_hand_periods
  for update to authenticated
  using ((select private.is_billing_user())) with check ((select private.is_billing_user()));

drop policy if exists billing_hand_periods_delete on public.billing_hand_periods;
create policy billing_hand_periods_delete on public.billing_hand_periods
  for delete to authenticated using ((select private.is_billing_user()));
