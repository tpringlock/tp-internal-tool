-- 0053: C4 short share links + C6 bundles (several files, one link).
-- DRAFT, waiting for review. Only adds; nothing is dropped or rewritten.
--
-- C4: every public link gets a 12-character short code (base62, ~71 bits),
--     served at /s/<code>. The long /share/<token> and /share/folder/<token>
--     URLs keep working (token columns untouched).
-- C6: share_bundles (name, scope = one zone + one partner, expiry, revoke) and
--     share_bundle_items. A deleted document leaves its bundles by cascade.
--     Bundles are created through share_bundle_create() so the bundle and its
--     items land in one transaction and every file is checked.
-- Public footer: public_company_contact() returns only the contact fields of
--     company_profile, so the anonymous share page does not need the service
--     role to read them.

-- ---------------------------------------------------------------------------
-- 1. Short code generator
-- ---------------------------------------------------------------------------
create or replace function private.short_code(len int default 12)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  out text := '';
  b int;
begin
  while length(out) < len loop
    -- Rejection sampling keeps the 62 symbols uniform (248 = 4 * 62).
    b := get_byte(extensions.gen_random_bytes(1), 0);
    if b < 248 then
      out := out || substr(alphabet, (b % 62) + 1, 1);
    end if;
  end loop;
  return out;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. C4: short codes on the existing link tables
-- ---------------------------------------------------------------------------
alter table public.share_links
  add column if not exists short_code text;
update public.share_links set short_code = private.short_code() where short_code is null;
alter table public.share_links
  alter column short_code set default private.short_code(),
  alter column short_code set not null;
create unique index if not exists share_links_short_code on public.share_links (short_code);

alter table public.folder_share_links
  add column if not exists short_code text;
update public.folder_share_links set short_code = private.short_code() where short_code is null;
alter table public.folder_share_links
  alter column short_code set default private.short_code(),
  alter column short_code set not null;
create unique index if not exists folder_share_links_short_code on public.folder_share_links (short_code);

-- ---------------------------------------------------------------------------
-- 3. Who may share one document publicly (same rule as share_links_insert
--    in 0052, as a function so bundles use it too).
-- ---------------------------------------------------------------------------
create or replace function private.can_share_document(doc uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.documents d
    join public.document_folders f on f.id = d.folder_id
    where d.id = doc
      and private.is_active_user()
      and (
        (f.zone = 'admin' and private.can_upload_admin_zone())
        or (
          f.zone <> 'admin'
          and (
            private.is_admin()
            or (f.project_id is not null and private.is_project_member(f.project_id))
          )
        )
      )
  );
$$;
revoke all on function private.can_share_document(uuid) from public;
grant execute on function private.can_share_document(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. C6: bundles
-- ---------------------------------------------------------------------------
create table if not exists public.share_bundles (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) between 1 and 160),
  -- Scope: every file is in this zone and belongs to this partner
  -- (client_id is null only for the Hành chính zone).
  zone        text not null check (zone in ('admin', 'customer', 'supplier')),
  client_id   uuid references public.clients (id) on delete cascade,
  short_code  text not null unique default private.short_code(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  created_by  uuid not null references public.profiles (id),
  created_at  timestamptz not null default now(),
  constraint share_bundles_scope check ((zone = 'admin') = (client_id is null))
);
create index if not exists share_bundles_client_idx on public.share_bundles (client_id);
create index if not exists share_bundles_created_by_idx on public.share_bundles (created_by);

create table if not exists public.share_bundle_items (
  bundle_id   uuid not null references public.share_bundles (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  position    int not null default 0,
  primary key (bundle_id, document_id)
);
create index if not exists share_bundle_items_document_idx on public.share_bundle_items (document_id);

alter table public.share_bundles enable row level security;
alter table public.share_bundle_items enable row level security;

-- Read: admins see every bundle (admin list), others their own.
create policy share_bundles_select on public.share_bundles
  for select to authenticated
  using ((select private.is_admin()) or created_by = (select auth.uid()));

-- Revoke (update): admins or the creator. Only revoked_at is meant to change;
-- the trigger below keeps the rest fixed.
create policy share_bundles_update on public.share_bundles
  for update to authenticated
  using ((select private.is_admin()) or created_by = (select auth.uid()))
  with check ((select private.is_admin()) or created_by = (select auth.uid()));

create policy share_bundle_items_select on public.share_bundle_items
  for select to authenticated
  using (exists (
    select 1 from public.share_bundles b
    where b.id = share_bundle_items.bundle_id
      and ((select private.is_admin()) or b.created_by = (select auth.uid()))
  ));

-- No insert / delete policies: bundles are created only by share_bundle_create()
-- (security definer, checks below) and never edited afterwards.

create or replace function private.share_bundles_freeze()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.name is distinct from old.name
     or new.zone is distinct from old.zone
     or new.client_id is distinct from old.client_id
     or new.short_code is distinct from old.short_code
     or new.expires_at is distinct from old.expires_at
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or (old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at) then
    raise exception 'share bundle: only revoking is allowed' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists share_bundles_freeze on public.share_bundles;
create trigger share_bundles_freeze
  before update on public.share_bundles
  for each row execute function private.share_bundles_freeze();

-- Create a bundle. Every document must exist, be shareable by the caller
-- (private.can_share_document) and sit in the same zone and partner.
-- Errors (SQLSTATE): 22023 bad input, 42501 not allowed, P0001 mixed partners.
create or replace function public.share_bundle_create(
  p_name text,
  p_expires_at timestamptz,
  p_document_ids uuid[]
)
returns table (id uuid, short_code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  n int;
  scopes int;
  v_zone text;
  v_client uuid;
  v_id uuid;
  v_code text;
begin
  if uid is null or not private.is_active_user() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 or length(btrim(p_name)) > 160 then
    raise exception 'bundle name' using errcode = '22023';
  end if;
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '31 days' then
    raise exception 'bundle expiry' using errcode = '22023';
  end if;
  n := coalesce(array_length(p_document_ids, 1), 0);
  if n < 1 or n > 100 then
    raise exception 'bundle size' using errcode = '22023';
  end if;

  -- All ids must be distinct documents the caller may share.
  if (select count(distinct x) from unnest(p_document_ids) x) <> n
     or (select count(*) from public.documents d where d.id = any (p_document_ids)) <> n
     or exists (select 1 from unnest(p_document_ids) x where not private.can_share_document(x)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select count(distinct (f.zone, f.client_id)), min(f.zone),
         (array_agg(f.client_id))[1]
    into scopes, v_zone, v_client
  from public.documents d
  join public.document_folders f on f.id = d.folder_id
  where d.id = any (p_document_ids);
  if scopes <> 1 then
    raise exception 'one partner per bundle' using errcode = 'P0001';
  end if;

  insert into public.share_bundles (name, zone, client_id, expires_at, created_by)
  values (btrim(p_name), v_zone, v_client, p_expires_at, uid)
  returning share_bundles.id, share_bundles.short_code into v_id, v_code;

  insert into public.share_bundle_items (bundle_id, document_id, position)
  select v_id, x, o::int
  from unnest(p_document_ids) with ordinality as t(x, o);

  return query select v_id, v_code;
end;
$$;
revoke all on function public.share_bundle_create(text, timestamptz, uuid[]) from public, anon;
grant execute on function public.share_bundle_create(text, timestamptz, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Public contact block for the share pages (anonymous visitors).
-- ---------------------------------------------------------------------------
create or replace function public.public_company_contact()
returns table (
  ten_thuong text, dia_chi text, dien_thoai text, email text, website text, zalo text
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.ten_thuong, c.dia_chi, c.dien_thoai, c.email, c.website, c.zalo
  from public.company_profile c
  where c.id = 1;
$$;
revoke all on function public.public_company_contact() from public;
grant execute on function public.public_company_contact() to anon, authenticated;
