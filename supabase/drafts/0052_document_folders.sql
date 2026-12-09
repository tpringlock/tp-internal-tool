-- DRAFT for review (C2 + C3, docs/thiet-ke-c2-c3-khu-folder.md). Not in
-- supabase/migrations/ until approved.
--
-- 0052: three document zones (Hành chính / Khách hàng / Nhà cung cấp) and
-- nested folders.
--
-- 1. doc_type: decision, license, other (usable in every zone).
-- 2. document_folders: one tree per zone (and per partner in the partner
--    zones). A child inherits zone / client / project from its parent, so a
--    permission check reads one row. Only the name may change (no moves in
--    this release, hence no cycles). Every project has exactly one root
--    folder (name null: the UI shows the project's name).
-- 3. document_admin_uploaders: who may upload / create folders in the
--    Hành chính zone besides admins.
-- 4. projects trigger: root folder on insert; folders follow a client change.
-- 5. documents.folder_id (backfilled with the project's root folder, then
--    not null); project_id becomes nullable and is filled from the folder.
-- 6. RLS through private.can_view_folder / private.can_upload_folder.
-- 7. Count RPCs.
-- Additive only: no column or table is dropped. Billing tables untouched
-- (check-real-contracts.sql is unaffected).

-- ---------------------------------------------------------------------------
-- 1. Document types. New enum values are not used in this transaction.
-- ---------------------------------------------------------------------------
alter type public.doc_type add value if not exists 'decision';
alter type public.doc_type add value if not exists 'license';
alter type public.doc_type add value if not exists 'other';

-- ---------------------------------------------------------------------------
-- 2. Folders
-- ---------------------------------------------------------------------------
create table if not exists public.document_folders (
  id         uuid primary key default gen_random_uuid(),
  zone       text not null check (zone in ('admin', 'customer', 'supplier')),
  client_id  uuid references public.clients (id) on delete restrict,
  -- Deleting a project (admin, only without documents) removes its folders.
  project_id uuid references public.projects (id) on delete cascade,
  -- No action (checked at the end of the statement) so a project cascade can
  -- remove a whole subtree.
  parent_id  uuid references public.document_folders (id),
  name       text,
  depth      smallint not null default 1 check (depth between 1 and 6),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_folders_zone_client check ((zone = 'admin') = (client_id is null)),
  constraint document_folders_project_zone check (project_id is null or zone = 'customer'),
  constraint document_folders_name check (
    case
      when project_id is not null and parent_id is null then name is null
      else name is not null and length(btrim(name)) between 1 and 120
    end
  )
);

create unique index if not exists document_folders_project_root
  on public.document_folders (project_id)
  where parent_id is null and project_id is not null;

create unique index if not exists document_folders_sibling_name
  on public.document_folders (parent_id, lower(btrim(name)))
  where parent_id is not null;

create unique index if not exists document_folders_top_name
  on public.document_folders (
    zone,
    coalesce(client_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(btrim(name))
  )
  where parent_id is null and project_id is null;

create index if not exists document_folders_parent_idx on public.document_folders (parent_id);
create index if not exists document_folders_client_idx on public.document_folders (client_id);
create index if not exists document_folders_project_idx on public.document_folders (project_id);

-- Children inherit zone / client / project and get their depth from the
-- parent; a project root takes its client from the project. On update only
-- the name may change, except that a project's folders follow the project's
-- current client (step 4).
create or replace function private.document_folders_fill()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parent public.document_folders;
  project_client uuid;
begin
  if tg_op = 'UPDATE' then
    if new.parent_id is distinct from old.parent_id
       or new.zone is distinct from old.zone
       or new.project_id is distinct from old.project_id
       or new.depth is distinct from old.depth then
      raise exception 'Only the name of a document folder can change'
        using errcode = '22023';
    end if;
    if new.client_id is distinct from old.client_id then
      select p.client_id into project_client from public.projects p where p.id = new.project_id;
      if new.project_id is null or new.client_id is distinct from project_client then
        raise exception 'Only the name of a document folder can change'
          using errcode = '22023';
      end if;
    end if;
    new.updated_at := now();
    return new;
  end if;

  if new.parent_id is not null then
    select * into parent from public.document_folders f where f.id = new.parent_id;
    if not found then
      raise exception 'Parent folder not found' using errcode = '23503';
    end if;
    new.zone := parent.zone;
    new.client_id := parent.client_id;
    new.project_id := parent.project_id;
    new.depth := parent.depth + 1;
  else
    new.depth := 1;
    if new.project_id is not null then
      select p.client_id into new.client_id from public.projects p where p.id = new.project_id;
      new.zone := 'customer';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists document_folders_fill on public.document_folders;
create trigger document_folders_fill
  before insert or update on public.document_folders
  for each row execute function private.document_folders_fill();

-- ---------------------------------------------------------------------------
-- 3. Hành chính uploaders
-- ---------------------------------------------------------------------------
create table if not exists public.document_admin_uploaders (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  granted_by uuid references public.profiles (id),
  granted_at timestamptz not null default now()
);

alter table public.document_admin_uploaders enable row level security;

drop policy if exists document_admin_uploaders_select on public.document_admin_uploaders;
create policy document_admin_uploaders_select on public.document_admin_uploaders
  for select to authenticated
  using ((select private.is_admin()) or user_id = (select auth.uid()));

drop policy if exists document_admin_uploaders_insert on public.document_admin_uploaders;
create policy document_admin_uploaders_insert on public.document_admin_uploaders
  for insert to authenticated
  with check ((select private.is_admin()) and granted_by = (select auth.uid()));

drop policy if exists document_admin_uploaders_delete on public.document_admin_uploaders;
create policy document_admin_uploaders_delete on public.document_admin_uploaders
  for delete to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 6a. Permission helpers (security definer: they read folders / grants
--     regardless of the caller's RLS; callers only learn true / false).
-- ---------------------------------------------------------------------------
create or replace function private.can_upload_admin_zone(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select private.is_admin(uid)
    or exists (
      select 1
      from public.document_admin_uploaders u
      join public.profiles p on p.id = u.user_id
      where u.user_id = uid and p.is_active
    );
$$;

create or replace function private.can_view_folder(fid uuid, uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.document_folders f
    where f.id = fid
      and (
        private.is_content_manager(uid)
        or (f.zone = 'admin' and private.is_active_user(uid))
        or (f.project_id is not null and private.is_project_member(f.project_id, uid))
      )
  );
$$;

create or replace function private.can_upload_folder(fid uuid, uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.document_folders f
    where f.id = fid
      and (
        (f.zone = 'admin' and private.can_upload_admin_zone(uid))
        or (
          f.zone <> 'admin'
          and (
            private.is_content_manager(uid)
            or (f.project_id is not null and private.is_project_member(f.project_id, uid))
          )
        )
      )
  );
$$;

revoke execute on function private.can_upload_admin_zone(uuid) from public;
revoke execute on function private.can_view_folder(uuid, uuid) from public;
revoke execute on function private.can_upload_folder(uuid, uuid) from public;
grant  execute on function private.can_upload_admin_zone(uuid) to authenticated;
grant  execute on function private.can_view_folder(uuid, uuid) to authenticated;
grant  execute on function private.can_upload_folder(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2b. Folder RLS
-- ---------------------------------------------------------------------------
alter table public.document_folders enable row level security;

drop policy if exists document_folders_select on public.document_folders;
create policy document_folders_select on public.document_folders
  for select to authenticated
  using ((select private.is_content_manager()) or private.can_view_folder(id));

-- Users create subfolders where they may upload, and top-level folders in the
-- Hành chính zone (granted uploaders) or under a partner (content managers).
-- Project roots come only from the projects trigger. BEFORE triggers run
-- first, so zone / client / project are already inherited here.
drop policy if exists document_folders_insert on public.document_folders;
create policy document_folders_insert on public.document_folders
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (select private.is_active_user())
    and (
      (parent_id is not null and private.can_upload_folder(parent_id))
      or (
        parent_id is null
        and project_id is null
        and (
          (zone = 'admin' and (select private.can_upload_admin_zone()))
          or (zone <> 'admin' and (select private.is_content_manager()))
        )
      )
    )
  );

-- Rename (the trigger refuses any other change).
drop policy if exists document_folders_update on public.document_folders;
create policy document_folders_update on public.document_folders
  for update to authenticated
  using (private.can_upload_folder(id))
  with check (private.can_upload_folder(id));

drop policy if exists document_folders_delete on public.document_folders;
create policy document_folders_delete on public.document_folders
  for delete to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 4 + 5. Project roots, documents.folder_id, data move
-- ---------------------------------------------------------------------------
insert into public.document_folders (zone, client_id, project_id, created_by, created_at)
select 'customer', p.client_id, p.id, p.created_by, p.created_at
from public.projects p
where not exists (
  select 1 from public.document_folders f
  where f.project_id = p.id and f.parent_id is null
);

create or replace function private.project_root_folder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.document_folders (zone, client_id, project_id, created_by)
    values ('customer', new.client_id, new.id, new.created_by);
  elsif new.client_id is distinct from old.client_id then
    update public.document_folders set client_id = new.client_id where project_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists projects_root_folder on public.projects;
create trigger projects_root_folder
  after insert or update of client_id on public.projects
  for each row execute function private.project_root_folder();

alter table public.documents
  add column if not exists folder_id uuid references public.document_folders (id) on delete restrict;

create index if not exists documents_folder_id_idx on public.documents (folder_id);

update public.documents d
set folder_id = f.id
from public.document_folders f
where d.folder_id is null
  and f.project_id = d.project_id
  and f.parent_id is null;

alter table public.documents alter column folder_id set not null;
alter table public.documents alter column project_id drop not null;

-- project_id always mirrors the folder's project. Code deployed before C2
-- sends project_id without folder_id: the project's root folder is used, so
-- uploads keep working between applying 0052 and deploying the C2 code.
create or replace function private.documents_fill_project()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.folder_id is null and new.project_id is not null then
    select f.id into new.folder_id
    from public.document_folders f
    where f.project_id = new.project_id and f.parent_id is null;
  end if;
  select f.project_id into new.project_id
  from public.document_folders f
  where f.id = new.folder_id;
  return new;
end;
$$;

drop trigger if exists documents_fill_project on public.documents;
create trigger documents_fill_project
  before insert or update of folder_id, project_id on public.documents
  for each row execute function private.documents_fill_project();

-- ---------------------------------------------------------------------------
-- 6b. documents / share_links RLS through folders
-- ---------------------------------------------------------------------------
drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated
  using ((select private.is_content_manager()) or private.can_view_folder(folder_id));

drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    (select private.is_active_user())
    and uploaded_by = (select auth.uid())
    and private.can_upload_folder(folder_id)
  );

-- One-file public links: in the Hành chính zone (readable by everyone) only
-- admins and granted uploaders; elsewhere unchanged (admin or project member).
drop policy if exists share_links_insert on public.share_links;
create policy share_links_insert on public.share_links
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1
      from public.documents d
      join public.document_folders f on f.id = d.folder_id
      where d.id = share_links.document_id
        and (
          (f.zone = 'admin' and (select private.can_upload_admin_zone()))
          or (
            f.zone <> 'admin'
            and (
              (select private.is_admin())
              or (f.project_id is not null and private.is_project_member(f.project_id))
            )
          )
        )
    )
  );

-- The creator always sees their own link (a granted uploader sharing a
-- Hành chính file is not a project member); the rest is as in 0002.
drop policy if exists share_links_select on public.share_links;
create policy share_links_select on public.share_links
  for select to authenticated
  using (
    (select private.is_admin())
    or created_by = (select auth.uid())
    or exists (
      select 1 from public.documents d
      where d.id = share_links.document_id
        and d.project_id is not null
        and private.is_project_member(d.project_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Counts (security invoker: documents RLS applies, so counts match what
--    the caller can open; aggregated in the database, no 1000-row limit).
-- ---------------------------------------------------------------------------
create or replace function public.document_folder_stats()
returns table (folder_id uuid, doc_count bigint, byte_sum bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select d.folder_id, count(*)::bigint, coalesce(sum(d.file_size), 0)::bigint
  from public.documents d
  group by d.folder_id;
$$;

create or replace function public.document_counts_by_partner_zone()
returns table (zone text, client_id uuid, client_name text, doc_count bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select f.zone, f.client_id, c.name, count(*)::bigint
  from public.documents d
  join public.document_folders f on f.id = d.folder_id
  join public.clients c on c.id = f.client_id
  group by f.zone, f.client_id, c.name;
$$;

-- Same signature as 0025; now goes through folders so documents outside a
-- project still count for their partner.
create or replace function public.document_counts_by_client()
returns table (client_id uuid, client_name text, doc_count bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select f.client_id, c.name as client_name, count(*)::bigint as doc_count
  from public.documents d
  join public.document_folders f on f.id = d.folder_id
  join public.clients c on c.id = f.client_id
  group by f.client_id, c.name;
$$;

revoke execute on function public.document_folder_stats() from public, anon;
revoke execute on function public.document_counts_by_partner_zone() from public, anon;
grant  execute on function public.document_folder_stats() to authenticated;
grant  execute on function public.document_counts_by_partner_zone() to authenticated;
