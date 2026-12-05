-- DEV DATABASE ONLY. Never run on production (it doesn't need it).
-- Run by `npm run dev-db:migrate` after the migrations (scripts/dev/setup-db.mts).
--
-- Supabase projects created from 2026 no longer give the API roles (anon,
-- authenticated, service_role) access to tables in `public` by default. The
-- production project predates that change, so none of supabase/migrations/
-- grants table access: everything relies on those defaults, with RLS doing
-- the filtering. Without this file every query on the dev project fails with
-- "permission denied for table ...", the service role included.
--
-- This mirrors what production has (checked read-only on 05/12/2026):
--   - default privileges of role postgres in public: tables arwdDxtm,
--     sequences rwU, functions X, for anon / authenticated / service_role;
--     so tables created by later migrations get the same grants as on
--     production, and any revoke in those migrations then applies as written;
--   - every existing table/view: select, insert, update, delete, ...;
--   - every existing function in public: execute for service_role (anon and
--     authenticated keep the explicit grants/revokes of the migrations);
--   - the one table-level revoke in the migrations (0020: user_emails is
--     service-role only) applied again after the blanket grant.
-- Idempotent. One DO block = one statement (`supabase db query` runs a
-- single statement).

do $$
begin
  alter default privileges for role postgres in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on sequences to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on functions to anon, authenticated, service_role;

  grant all on all tables in schema public to anon, authenticated, service_role;
  grant all on all sequences in schema public to anon, authenticated, service_role;
  grant execute on all functions in schema public to service_role;

  -- 0020_user_emails_view.sql
  revoke all on public.user_emails from anon, authenticated;
end
$$;
