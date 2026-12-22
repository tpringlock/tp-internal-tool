-- READ-ONLY backup of the contract quantities and the adjustments of hand-made
-- periods (0057), as one JSON row. Only valid once 0057 is applied. Holds real
-- contract data: keep the output OUTSIDE the repo:
--   npx supabase db query --linked --read-only -f supabase/revert/backup-billing-quantities.sql > ~/tp-backups/billing-quantities-<YYYYMMDD-HHMM>.json
-- (billing_contract_hstt.contract_rent_days is in backup-billing-hstt.sql.)
select jsonb_build_object(
  'taken_at', now(),
  'billing_contract_quantities', (select jsonb_agg(to_jsonb(t) order by t.contract_id, t.ma_vt, t.sort_order) from public.billing_contract_quantities t),
  'billing_hand_periods', (select jsonb_agg(to_jsonb(t) order by t.contract_id, t.period_month) from public.billing_hand_periods t)
) as backup;
