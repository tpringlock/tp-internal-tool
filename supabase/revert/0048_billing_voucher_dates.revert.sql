-- Hand-written revert for 0048 (NOT a migration; do not place in migrations/).
--
-- ⚠ Revert only together with the app code of A7/A2 (deploy the previous code
-- first). Calculations saved by the new code have date_basis = 'document' and
-- may carry voucher_overrides; once these columns are dropped, such a
-- calculation can no longer be recomputed by scripts/billing-verify-recalc.mts
-- (it would be recomputed by posting date without the manual dates). Back up
-- billing first (supabase/revert/backup-billing*.sql) and list the affected
-- rows before running:
--   select id, status, period_month, date_basis, jsonb_array_length(voucher_overrides)
--   from public.billing_rent_calculations
--   where date_basis <> 'posting' or voucher_overrides <> '[]'::jsonb
--      or not count_delivery_day or count_return_day;
--
-- Restores billing_calc_guard exactly as 0045 defined it.

drop trigger if exists billing_voucher_overrides_guard on public.billing_voucher_overrides;
drop function if exists public.billing_voucher_override_guard();
drop table if exists public.billing_voucher_overrides;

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
       or new.contract_id       is distinct from old.contract_id
       or new.period_month      is distinct from old.period_month
       or new.period_from       is distinct from old.period_from
       or new.period_to         is distinct from old.period_to
       or new.upload_ids        is distinct from old.upload_ids
       or new.contract_snapshot is distinct from old.contract_snapshot
       or new.excluded_ranges   is distinct from old.excluded_ranges
       or new.total_amount      is distinct from old.total_amount
       or new.result            is distinct from old.result
       or new.created_by        is distinct from old.created_by
       or new.confirmed_by      is distinct from old.confirmed_by
       or new.confirmed_at      is distinct from old.confirmed_at then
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

  -- NEW (0045): the content of a draft never changes.
  if new.contract_id       is distinct from old.contract_id
     or new.period_month      is distinct from old.period_month
     or new.period_from       is distinct from old.period_from
     or new.period_to         is distinct from old.period_to
     or new.upload_ids        is distinct from old.upload_ids
     or new.contract_snapshot is distinct from old.contract_snapshot
     or new.excluded_ranges   is distinct from old.excluded_ranges
     or new.total_amount      is distinct from old.total_amount
     or new.result            is distinct from old.result
     or new.created_by        is distinct from old.created_by
     or new.created_at        is distinct from old.created_at then
    raise exception 'Bản nháp không được sửa nội dung. Hãy tính lại để tạo bản nháp mới.';
  end if;

  if new.status = 'confirmed' then
    -- NEW (0045): the amount being confirmed must be the one in the result.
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

alter table public.billing_rent_calculations
  drop column if exists date_basis,
  drop column if exists voucher_overrides,
  drop column if exists count_delivery_day,
  drop column if exists count_return_day;

alter table public.billing_contracts
  drop column if exists count_delivery_day,
  drop column if exists count_return_day;
