-- Revert 0049 (HSTT downloads over a custom date range, A4).
-- Hand-written, NOT a migration: run by hand only, never via `db push`.
--
-- ⚠ Range downloads ('range' rows) have no month / closing debt and cannot
-- fit the 0041 table: this DELETES them from the log. List them first:
--
--   select id, contract_code, period_from, period_to, file_name, exported_at
--   from public.billing_hstt_exports where kind = 'range' order by exported_at;
--
-- Deploy the code from before A4 first (it writes kind / period_from / period_to).

begin;

delete from public.billing_hstt_exports where kind = 'range';

alter table public.billing_hstt_exports drop constraint billing_hstt_exports_kind_fields_check;

alter table public.billing_hstt_exports
  alter column period_month set not null,
  alter column closing_debt set not null;

alter table public.billing_hstt_exports
  drop column period_to,
  drop column period_from,
  drop column kind;

commit;
