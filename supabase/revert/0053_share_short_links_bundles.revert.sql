-- Revert 0053 (hand-written; not a migration). Bundles and their items are
-- deleted; short codes are dropped (long /share/<token> links keep working).
drop function if exists public.public_company_contact();
drop function if exists public.share_bundle_create(text, timestamptz, uuid[]);
drop table if exists public.share_bundle_items;
drop table if exists public.share_bundles;
drop function if exists private.share_bundles_freeze();
drop function if exists private.can_share_document(uuid);
drop index if exists public.folder_share_links_short_code;
alter table public.folder_share_links drop column if exists short_code;
drop index if exists public.share_links_short_code;
alter table public.share_links drop column if exists short_code;
drop function if exists private.short_code(int);
delete from supabase_migrations.schema_migrations where version = '0053';
