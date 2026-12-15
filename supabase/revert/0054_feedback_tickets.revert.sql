-- Revert 0054 (hand-written; not a migration). Deletes every ticket, comment
-- and attachment row. Screenshot files in the `feedback` bucket must be
-- removed first (Storage API / dashboard): the bucket row is only dropped
-- when it is empty.
drop table if exists public.feedback_attachments;
drop table if exists public.feedback_comments;
drop table if exists public.feedback_tickets;
drop function if exists private.feedback_comments_touch();
drop function if exists private.feedback_tickets_new();
drop function if exists private.feedback_tickets_guard();
drop function if exists private.can_view_ticket(uuid);
delete from storage.buckets where id = 'feedback' and not exists (select 1 from storage.objects where bucket_id = 'feedback');
delete from supabase_migrations.schema_migrations where version = '0054';
