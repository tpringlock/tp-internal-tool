-- 0049: log HSTT downloads of a calculation over a custom date range (A4).
--
-- A4 lets a calculation over any date range (not a billing month) download an
-- HSTT: ĐNTT + Giá trị + Khối lượng, without the debt statement, marked
-- "Bản theo khoảng ngày, không thay cho HSTT kỳ". Such a file has no billing
-- month and no closing debt (it is outside the debt chain), which 0041 made
-- mandatory in billing_hstt_exports.
--
-- Only adds / relaxes, no data change:
--   * kind: 'period' (every existing row, the default) or 'range';
--   * period_from / period_to: the range of a 'range' row (null for 'period');
--   * period_month and closing_debt may be null, but only on 'range' rows: a
--     'period' row still needs both, exactly as before.
--
-- RLS unchanged (0041): billing viewers read; they insert their own rows.
-- Rollback: supabase/revert/0049_billing_hstt_range_exports.revert.sql.

alter table public.billing_hstt_exports
  add column kind text not null default 'period' check (kind in ('period', 'range')),
  add column period_from date,
  add column period_to date;

alter table public.billing_hstt_exports
  alter column period_month drop not null,
  alter column closing_debt drop not null;

-- period: month + closing debt, no range (as in 0041).
-- range:  from <= to, no month, no closing debt.
alter table public.billing_hstt_exports
  add constraint billing_hstt_exports_kind_fields_check check (
    (kind = 'period'
      and period_month is not null
      and closing_debt is not null
      and period_from is null
      and period_to is null)
    or
    (kind = 'range'
      and period_month is null
      and closing_debt is null
      and period_from is not null
      and period_to is not null
      and period_from <= period_to)
  );
