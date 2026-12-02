-- DRAFT – not in supabase/migrations/ until the project owner approves it.
--
-- Biên bản xác nhận công nợ (sheet DCCN) prints the whole debt of the contract
-- line by line, from the first invoice: every VAT invoice (date, number,
-- amount) and every payment of Bên A (date, text, amount). The app only knows
-- the periods it calculated (0046: invoice + payments per period); the months
-- kept by hand before that are one total, billing_contract_hstt.opening_debt
-- at opening_debt_month ("Công nợ đến hết tháng 08/2026").
--
-- billing_debt_history holds those hand-kept lines, per contract:
--   kind = 'invoice'  -> "Giá trị cho thuê theo hóa đơn số {doc_no}"  (phát sinh tăng)
--   kind = 'payment'  -> "{description}"                              (phát sinh giảm)
-- The app accepts the lines only when Σ invoice - Σ payment = opening_debt, so
-- the debt chain (and every confirmed period) keeps exactly the same numbers;
-- the export then prints the lines instead of the one total. A contract with no
-- lines prints the total as today.
--
-- Only additions: one new table. No existing row is changed.
-- RLS as the other HSTT tables (0038): read billing viewer, write billing user.
-- Rollback: supabase/revert/0047_billing_debt_history.revert.sql

create table if not exists public.billing_debt_history (
  id           uuid primary key default gen_random_uuid(),
  contract_id  uuid not null references public.billing_contracts (id) on delete restrict,
  kind         text not null check (kind in ('invoice', 'payment')),
  happened_on  date,
  doc_no       text not null default '' check (char_length(doc_no) <= 50),
  description  text not null default '' check (char_length(description) <= 300),
  amount       bigint not null check (amount <> 0),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists billing_debt_history_contract_idx
  on public.billing_debt_history (contract_id, kind, sort_order);

drop trigger if exists billing_debt_history_set_updated_at on public.billing_debt_history;
create trigger billing_debt_history_set_updated_at
  before update on public.billing_debt_history
  for each row execute function public.set_updated_at();

alter table public.billing_debt_history enable row level security;

drop policy if exists billing_debt_history_select on public.billing_debt_history;
create policy billing_debt_history_select on public.billing_debt_history
  for select to authenticated using ((select private.is_billing_viewer()));

drop policy if exists billing_debt_history_insert on public.billing_debt_history;
create policy billing_debt_history_insert on public.billing_debt_history
  for insert to authenticated with check ((select private.is_billing_user()));

drop policy if exists billing_debt_history_update on public.billing_debt_history;
create policy billing_debt_history_update on public.billing_debt_history
  for update to authenticated
  using ((select private.is_billing_user())) with check ((select private.is_billing_user()));

drop policy if exists billing_debt_history_delete on public.billing_debt_history;
create policy billing_debt_history_delete on public.billing_debt_history
  for delete to authenticated using ((select private.is_billing_user()));
