-- A7 + A2 (+ the A3 columns, so batch 1 needs one billing migration):
-- docs/ke-hoach-feedback-tp-2026-12.md.
--
--   A7  Bill by "Ngày chứng từ" instead of "Ngày hạch toán". The date itself
--       is read from the MISA file by the app; the database only records, per
--       calculation, which date it was computed with (`date_basis`), so
--       calculations made before this change are still recomputed the old way
--       (scripts/billing-verify-recalc.mts).
--   A2  Manual date of one voucher (Sửa ngày): table billing_voucher_overrides,
--       one row per (contract, voucher number, voucher date). Each calculation
--       keeps a copy of the overrides it used (`voucher_overrides`).
--   A3  Per-contract day rule ("Tính ngày giao" / "Tính ngày trả"), on the
--       contract and copied onto each calculation. The defaults are today's
--       rule (delivery day billed, return day not), so nothing changes until
--       someone ticks the boxes. The app code for A3 comes after A7/A2.
--
-- Only additions:
--   - billing_rent_calculations: 4 columns with defaults that describe how every
--     existing row was computed (posting date, no override, today's rule);
--   - billing_contracts: 2 columns with today's rule as default. The
--     check-real-contracts.sql fingerprint hashes named columns only and
--     updated_at is untouched, so its md5 stays the same;
--   - new table billing_voucher_overrides with the billing RLS of 0038 (read:
--     billing viewer, write: billing user) and a lock: no override may be
--     added, changed or removed on a date inside a CONFIRMED period of the
--     contract (same rule as the period inputs, now also enforced here);
--   - billing_calc_guard (0045) replaced with the same body plus the 4 new
--     columns in its "content never changes" lists.
-- No existing row is changed. Rollback:
-- supabase/revert/0048_billing_voucher_dates.revert.sql

-- ───────────── Calculations: how each one was computed ─────────────

alter table public.billing_rent_calculations
  add column if not exists date_basis text not null default 'posting'
    check (date_basis in ('posting', 'document')),
  add column if not exists voucher_overrides jsonb not null default '[]'::jsonb
    check (jsonb_typeof(voucher_overrides) = 'array'),
  add column if not exists count_delivery_day boolean not null default true,
  add column if not exists count_return_day boolean not null default false;

comment on column public.billing_rent_calculations.date_basis is
  'posting = Ngày hạch toán (every calculation before 0048); document = Ngày chứng từ (A7).';
comment on column public.billing_rent_calculations.voucher_overrides is
  'Copy of the billing_voucher_overrides rows used: [{so_ct, original_date, new_date, direction, note}].';

-- ───────────── Contracts: day rule (A3) ─────────────

alter table public.billing_contracts
  add column if not exists count_delivery_day boolean not null default true,
  add column if not exists count_return_day boolean not null default false;

-- ───────────── Manual voucher dates (A2) ─────────────

create table if not exists public.billing_voucher_overrides (
  id            uuid primary key default gen_random_uuid(),
  contract_id   uuid not null references public.billing_contracts (id) on delete restrict,
  -- Số chứng từ + its date before the override (Ngày chứng từ).
  so_ct         text not null check (char_length(btrim(so_ct)) between 1 and 100),
  original_date date not null,
  -- Date the voucher takes effect in the calculation, in the engine's sense:
  -- delivery ('giao') = first billed day; return ('tra') = first day NOT billed
  -- ("tính đến hết 22/11" is stored as 23/11).
  new_date      date not null check (new_date <> original_date),
  direction     text not null check (direction in ('giao', 'tra')),
  note          text not null check (char_length(btrim(note)) between 1 and 500),
  created_by    uuid references public.profiles (id) default auth.uid(),
  updated_by    uuid references public.profiles (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (contract_id, so_ct, original_date)
);

drop trigger if exists billing_voucher_overrides_set_updated_at on public.billing_voucher_overrides;
create trigger billing_voucher_overrides_set_updated_at
  before update on public.billing_voucher_overrides
  for each row execute function public.set_updated_at();

alter table public.billing_voucher_overrides enable row level security;

drop policy if exists billing_voucher_overrides_select on public.billing_voucher_overrides;
create policy billing_voucher_overrides_select on public.billing_voucher_overrides
  for select to authenticated using ((select private.is_billing_viewer()));

drop policy if exists billing_voucher_overrides_insert on public.billing_voucher_overrides;
create policy billing_voucher_overrides_insert on public.billing_voucher_overrides
  for insert to authenticated with check ((select private.is_billing_user()));

drop policy if exists billing_voucher_overrides_update on public.billing_voucher_overrides;
create policy billing_voucher_overrides_update on public.billing_voucher_overrides
  for update to authenticated
  using ((select private.is_billing_user())) with check ((select private.is_billing_user()));

drop policy if exists billing_voucher_overrides_delete on public.billing_voucher_overrides;
create policy billing_voucher_overrides_delete on public.billing_voucher_overrides
  for delete to authenticated using ((select private.is_billing_user()));

-- Lock: a date that falls inside a confirmed period of the contract cannot be
-- the old or the new date of an override being added, changed or removed.
-- (A return billed "through the last day" has new_date = next period's first
-- day, so a confirmed next period locks it too.)
create or replace function public.billing_voucher_override_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  dates date[] := '{}';
  c uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    dates := dates || array[old.original_date, old.new_date];
    c := old.contract_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    if tg_op = 'UPDATE' and new.contract_id is distinct from old.contract_id then
      raise exception 'Không được chuyển phiếu sửa ngày sang hợp đồng khác.';
    end if;
    dates := dates || array[new.original_date, new.new_date];
    c := new.contract_id;
  end if;
  if exists (
    select 1
    from public.billing_rent_calculations r
    where r.contract_id = c
      and r.status = 'confirmed'
      and r.period_month is not null
      and exists (select 1 from unnest(dates) d where d between r.period_from and r.period_to)
  ) then
    raise exception 'Kỳ này đã có bản tính được xác nhận, không sửa ngày phiếu được. Muốn sửa, hãy hủy xác nhận trước.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke execute on function public.billing_voucher_override_guard() from public, anon, authenticated;

drop trigger if exists billing_voucher_overrides_guard on public.billing_voucher_overrides;
create trigger billing_voucher_overrides_guard
  before insert or update or delete on public.billing_voucher_overrides
  for each row execute function public.billing_voucher_override_guard();

-- ───────────── billing_calc_guard: 0045 body + the 4 new columns ─────────────

create or replace function public.billing_calc_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'voided' then
    raise exception 'Bản tính đã hủy, không thể sửa.';
  end if;

  if old.status = 'confirmed' then
    if new.status <> 'voided'
       or new.contract_id        is distinct from old.contract_id
       or new.period_month       is distinct from old.period_month
       or new.period_from        is distinct from old.period_from
       or new.period_to          is distinct from old.period_to
       or new.upload_ids         is distinct from old.upload_ids
       or new.contract_snapshot  is distinct from old.contract_snapshot
       or new.excluded_ranges    is distinct from old.excluded_ranges
       or new.total_amount       is distinct from old.total_amount
       or new.result             is distinct from old.result
       or new.date_basis         is distinct from old.date_basis
       or new.voucher_overrides  is distinct from old.voucher_overrides
       or new.count_delivery_day is distinct from old.count_delivery_day
       or new.count_return_day   is distinct from old.count_return_day
       or new.created_by         is distinct from old.created_by
       or new.confirmed_by       is distinct from old.confirmed_by
       or new.confirmed_at       is distinct from old.confirmed_at then
      raise exception 'Bản tính đã xác nhận, không thể sửa. Hãy tạo bản tính mới.';
    end if;
    new.voided_by := auth.uid();
    new.voided_at := now();
    return new;
  end if;

  -- old.status = 'draft'
  if new.status = 'voided' then
    raise exception 'Chỉ bản tính đã xác nhận mới có thể hủy.';
  end if;

  -- The content of a draft never changes (0045; 0048 adds the new columns).
  if new.contract_id        is distinct from old.contract_id
     or new.period_month       is distinct from old.period_month
     or new.period_from        is distinct from old.period_from
     or new.period_to          is distinct from old.period_to
     or new.upload_ids         is distinct from old.upload_ids
     or new.contract_snapshot  is distinct from old.contract_snapshot
     or new.excluded_ranges    is distinct from old.excluded_ranges
     or new.total_amount       is distinct from old.total_amount
     or new.result             is distinct from old.result
     or new.date_basis         is distinct from old.date_basis
     or new.voucher_overrides  is distinct from old.voucher_overrides
     or new.count_delivery_day is distinct from old.count_delivery_day
     or new.count_return_day   is distinct from old.count_return_day
     or new.created_by         is distinct from old.created_by
     or new.created_at         is distinct from old.created_at then
    raise exception 'Bản nháp không được sửa nội dung. Hãy tính lại để tạo bản nháp mới.';
  end if;

  if new.status = 'confirmed' then
    -- The amount being confirmed must be the one in the result (0045).
    if new.result -> 'totalAmount' is null
       or jsonb_typeof(new.result -> 'totalAmount') <> 'number'
       or abs(new.total_amount - (new.result ->> 'totalAmount')::numeric) >= 0.5 then
      raise exception 'Tổng tiền không khớp với kết quả tính, không thể xác nhận. Hãy tính lại.';
    end if;
    new.confirmed_by := auth.uid();
    new.confirmed_at := now();
  else
    new.confirmed_by := null;
    new.confirmed_at := null;
  end if;
  new.voided_by := null;
  new.voided_at := null;
  return new;
end;
$$;
