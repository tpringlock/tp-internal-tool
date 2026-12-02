-- READ-ONLY backup of the debt history kept by hand before the app (0047), as
-- one JSON row. Only valid once 0047 is applied (before that there is nothing
-- to back up). Holds real invoices and payments: keep the output OUTSIDE the repo:
--   npx supabase db query --remote --read-only --output-format json -f supabase/revert/backup-billing-debt-history.sql > ~/tp-backups/billing-debt-history-<YYYYMMDD-HHMM>.json
select jsonb_build_object(
  'taken_at', now(),
  'billing_debt_history', (select jsonb_agg(to_jsonb(t) order by t.contract_id, t.kind, t.sort_order) from public.billing_debt_history t)
) as backup;
