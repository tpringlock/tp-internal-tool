-- Hand-written revert of 0052 (C2 + C3). Not a migration.
-- Only works while every document still sits in a project (project_id not
-- null): documents filed in the Hành chính zone or in a partner-level folder
-- must be moved or deleted first. Enum values added to doc_type cannot be
-- dropped; they stay unused.

drop policy if exists share_links_select on public.share_links;
create policy share_links_select on public.share_links
  for select to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.documents d
      where d.id = share_links.document_id
        and private.is_project_member(d.project_id)
    )
  );

drop policy if exists share_links_insert on public.share_links;
create policy share_links_insert on public.share_links
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      (select private.is_admin())
      or exists (
        select 1 from public.documents d
        where d.id = share_links.document_id
          and private.is_project_member(d.project_id)
      )
    )
  );

drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated
  using (
    (select private.is_content_manager())
    or private.is_project_member(project_id)
  );

drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    (select private.is_content_manager())
    or (
      (select private.is_active_user())
      and uploaded_by = (select auth.uid())
      and private.is_project_member(project_id)
    )
  );

create or replace function public.document_counts_by_client()
returns table (client_id uuid, client_name text, doc_count bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select p.client_id, c.name as client_name, count(*)::bigint as doc_count
  from public.documents d
  join public.projects p on p.id = d.project_id
  join public.clients  c on c.id = p.client_id
  group by p.client_id, c.name;
$$;

drop function if exists public.document_counts_by_partner_zone();
drop function if exists public.document_folder_stats();

drop trigger if exists documents_fill_project on public.documents;
drop function if exists private.documents_fill_project();
alter table public.documents alter column project_id set not null;
drop index if exists public.documents_folder_id_idx;
alter table public.documents drop column if exists folder_id;

drop trigger if exists projects_root_folder on public.projects;
drop function if exists private.project_root_folder();

drop table if exists public.document_folders;
drop function if exists private.document_folders_fill();
drop function if exists private.can_upload_folder(uuid, uuid);
drop function if exists private.can_view_folder(uuid, uuid);
drop function if exists private.can_upload_admin_zone(uuid);
drop table if exists public.document_admin_uploaders;
