-- Revert 0057 (hand-written; not a migration). Deletes every contract
-- quantity row and every hand-made period adjustment; the HSTT columns that
-- use them (A6 sheet:theo-lo, {{hd.*}}) then print blanks / are refused.
drop table if exists public.billing_hand_periods;
drop table if exists public.billing_contract_quantities;
alter table public.billing_contract_hstt drop column if exists contract_rent_days;
delete from supabase_migrations.schema_migrations where version = '0057';
