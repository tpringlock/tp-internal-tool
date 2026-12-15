-- READ-ONLY backup of the partner catalogue (0050): clients, projects,
-- billing_customers and the Bên A link of every contract, as one JSON row.
-- Valid before and after 0050 (to_jsonb picks up whatever columns exist).
-- Holds real data (tax codes, bank accounts): keep the output OUTSIDE the repo:
--   npx supabase db query --linked --read-only -f supabase/revert/backup-partners.sql > ~/tp-backups/partners-<YYYYMMDD-HHMM>.json
select jsonb_build_object(
  'taken_at', now(),
  'clients', (select jsonb_agg(to_jsonb(t) order by t.code) from public.clients t),
  'projects', (select jsonb_agg(to_jsonb(t) order by t.code) from public.projects t),
  'billing_customers', (select jsonb_agg(to_jsonb(t)) from public.billing_customers t),
  'billing_contract_hstt', (select jsonb_agg(to_jsonb(t)) from public.billing_contract_hstt t),
  'billing_contracts', (select jsonb_agg(to_jsonb(t) order by t.code) from public.billing_contracts t)
) as backup;
