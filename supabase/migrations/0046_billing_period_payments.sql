-- Biên bản xác nhận công nợ (XNCN) as the default HSTT flow: the per-period
-- data it prints that the app did not keep yet.
--
--   1. billing_period_inputs.invoice_no / invoice_date: the VAT invoice of the
--      period ("Giá trị cho thuê theo hóa đơn số 00000346", dated 30/11/2026).
--   2. billing_period_payments: each payment of Bên A in the period (date,
--      text, amount) instead of one total. paid_in_period stays the source of
--      the debt chain: the app writes it as the SUM of these rows whenever the
--      rows are saved (savePeriodInputs). A period without rows keeps its
--      single paid_in_period (periods saved before this migration).
--
-- Only additions: one new table, two nullable/defaulted columns. No existing
-- row is changed; confirmed periods print exactly as before. The new table is
-- locked with the period like transport / deductions (0044 guard), and has the
-- billing RLS of 0038 (read: billing viewer, write: billing user).
-- Rollback: supabase/revert/0046_billing_period_payments.revert.sql

alter table public.billing_period_inputs
  add column if not exists invoice_no   text not null default '' check (char_length(invoice_no) <= 50),
  add column if not exists invoice_date date;

create table if not exists public.billing_period_payments (
  id              uuid primary key default gen_random_uuid(),
  period_input_id uuid not null references public.billing_period_inputs (id) on delete cascade,
  paid_on         date,
  description     text not null default '' check (char_length(description) <= 300),
  amount          bigint not null check (amount <> 0),
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists billing_period_payments_input_idx
  on public.billing_period_payments (period_input_id, sort_order);

drop trigger if exists billing_period_payments_set_updated_at on public.billing_period_payments;
create trigger billing_period_payments_set_updated_at
  before update on public.billing_period_payments
  for each row execute function public.set_updated_at();

-- RLS: same as the other per-period tables (0038).
alter table public.billing_period_payments enable row level security;

drop policy if exists billing_period_payments_select on public.billing_period_payments;
create policy billing_period_payments_select on public.billing_period_payments
  for select to authenticated using ((select private.is_billing_viewer()));

drop policy if exists billing_period_payments_insert on public.billing_period_payments;
create policy billing_period_payments_insert on public.billing_period_payments
  for insert to authenticated with check ((select private.is_billing_user()));

drop policy if exists billing_period_payments_update on public.billing_period_payments;
create policy billing_period_payments_update on public.billing_period_payments
  for update to authenticated
  using ((select private.is_billing_user())) with check ((select private.is_billing_user()));

drop policy if exists billing_period_payments_delete on public.billing_period_payments;
create policy billing_period_payments_delete on public.billing_period_payments
  for delete to authenticated using ((select private.is_billing_user()));

-- Locked once the period has a confirmed calculation (guard of 0044).
drop trigger if exists billing_period_payments_lock_guard on public.billing_period_payments;
create trigger billing_period_payments_lock_guard
  before insert or update or delete on public.billing_period_payments
  for each row execute function public.billing_period_child_lock_guard();
