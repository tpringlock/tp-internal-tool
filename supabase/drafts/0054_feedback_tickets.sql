-- 0054: F1 feedback / bug report tickets.
-- DRAFT, waiting for review. Only adds; nothing existing is changed.
--
-- feedback_tickets      one ticket: kind, title, description, module, the
--                       page it was sent from, status, handler.
-- feedback_comments     the ticket's thread: people's comments plus events
--                       written by a trigger (status changed, handler set).
-- feedback_attachments  screenshots (png / jpeg / webp, 5 MiB) in the private
--                       bucket `feedback`. No storage policies: like the
--                       documents bucket, server code checks access through
--                       these tables, then uses the service role.
--
-- Who sees a ticket: its creator, its handler and admins. Admins set the
-- handler and every field; the handler changes the status; the creator only
-- marks the thread as read. Nobody edits a ticket's text after sending: more
-- information goes into a comment. Only admins delete (spam, duplicates).

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.feedback_tickets (
  id              uuid primary key default gen_random_uuid(),
  -- Short number shown as #12.
  number          bigint generated always as identity unique,
  kind            text not null check (kind in ('bug', 'idea', 'feature')),
  title           text not null check (length(btrim(title)) between 1 and 200),
  description     text not null default '' check (length(description) <= 5000),
  module          text not null default 'other'
                  check (module in ('documents', 'academy', 'billing', 'partners', 'admin', 'other')),
  -- Page the ticket was sent from (path + query) and browser details.
  page_url        text check (length(page_url) <= 1000),
  context         jsonb not null default '{}'::jsonb,
  status          text not null default 'new' check (status in ('new', 'in_progress', 'done', 'wont_do')),
  assignee_id     uuid references public.profiles (id) on delete set null,
  created_by      uuid not null default auth.uid() references public.profiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  closed_at       timestamptz,
  -- Last comment or event, and when the creator last opened the thread:
  -- a ticket with activity after creator_seen_at shows "có cập nhật".
  last_activity_at timestamptz not null default now(),
  creator_seen_at  timestamptz not null default now()
);
create index if not exists feedback_tickets_created_by_idx on public.feedback_tickets (created_by, last_activity_at desc);
create index if not exists feedback_tickets_assignee_idx on public.feedback_tickets (assignee_id) where assignee_id is not null;
create index if not exists feedback_tickets_status_idx on public.feedback_tickets (status, last_activity_at desc);

create table if not exists public.feedback_comments (
  id          uuid primary key default gen_random_uuid(),
  ticket_id   uuid not null references public.feedback_tickets (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete set null,
  -- comment: written by a person; status / assign: written by the trigger.
  kind        text not null default 'comment' check (kind in ('comment', 'status', 'assign')),
  body        text not null default '' check (length(body) <= 5000),
  meta        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  constraint feedback_comments_body check (kind <> 'comment' or length(btrim(body)) > 0)
);
create index if not exists feedback_comments_ticket_idx on public.feedback_comments (ticket_id, created_at);

create table if not exists public.feedback_attachments (
  id            uuid primary key default gen_random_uuid(),
  ticket_id     uuid not null references public.feedback_tickets (id) on delete cascade,
  -- Null: attached to the ticket itself; else to one comment.
  comment_id    uuid references public.feedback_comments (id) on delete cascade,
  storage_path  text not null unique,
  file_name     text not null check (length(file_name) between 1 and 255),
  mime_type     text not null check (mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  file_size     int not null check (file_size between 1 and 5242880),
  uploaded_by   uuid not null default auth.uid() references public.profiles (id),
  created_at    timestamptz not null default now()
);
create index if not exists feedback_attachments_ticket_idx on public.feedback_attachments (ticket_id);

-- ---------------------------------------------------------------------------
-- 2. Access helper
-- ---------------------------------------------------------------------------
create or replace function private.can_view_ticket(t uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user() and exists (
    select 1 from public.feedback_tickets x
    where x.id = t
      and (private.is_admin() or x.created_by = auth.uid() or x.assignee_id = auth.uid())
  );
$$;
revoke all on function private.can_view_ticket(uuid) from public;
grant execute on function private.can_view_ticket(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. RLS
-- ---------------------------------------------------------------------------
alter table public.feedback_tickets enable row level security;
alter table public.feedback_comments enable row level security;
alter table public.feedback_attachments enable row level security;

create policy feedback_tickets_select on public.feedback_tickets
  for select to authenticated
  using (
    (select private.is_active_user())
    and ((select private.is_admin()) or created_by = (select auth.uid()) or assignee_id = (select auth.uid()))
  );

-- Anyone active sends a ticket, as themselves, new and without handler.
create policy feedback_tickets_insert on public.feedback_tickets
  for insert to authenticated
  with check (
    (select private.is_active_user())
    and created_by = (select auth.uid())
    and status = 'new'
    and assignee_id is null
  );

-- Admin: anything. Handler: status (trigger). Creator: creator_seen_at (trigger).
create policy feedback_tickets_update on public.feedback_tickets
  for update to authenticated
  using (
    (select private.is_active_user())
    and ((select private.is_admin()) or created_by = (select auth.uid()) or assignee_id = (select auth.uid()))
  )
  with check (
    (select private.is_active_user())
    and ((select private.is_admin()) or created_by = (select auth.uid()) or assignee_id = (select auth.uid()))
  );

create policy feedback_tickets_delete on public.feedback_tickets
  for delete to authenticated
  using ((select private.is_admin()));

create policy feedback_comments_select on public.feedback_comments
  for select to authenticated
  using ((select private.can_view_ticket(ticket_id)));

-- People write comments only; events come from the trigger (security definer).
create policy feedback_comments_insert on public.feedback_comments
  for insert to authenticated
  with check (
    kind = 'comment'
    and author_id = (select auth.uid())
    and (select private.can_view_ticket(ticket_id))
  );

create policy feedback_attachments_select on public.feedback_attachments
  for select to authenticated
  using ((select private.can_view_ticket(ticket_id)));

create policy feedback_attachments_insert on public.feedback_attachments
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (select private.can_view_ticket(ticket_id))
    and (
      comment_id is null
      or exists (
        select 1 from public.feedback_comments c
        where c.id = comment_id and c.ticket_id = feedback_attachments.ticket_id and c.author_id = (select auth.uid())
      )
    )
  );

-- No update / delete on comments and attachments (the thread is a record);
-- deleting the ticket (admin) removes them.

-- ---------------------------------------------------------------------------
-- 4. Triggers
-- ---------------------------------------------------------------------------
-- Ticket updates: who may change what, timestamps, and status / handler
-- events in the thread.
create or replace function private.feedback_tickets_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  admin boolean := private.is_admin();
begin
  -- Activity bump from feedback_comments_touch: an update fired inside
  -- another trigger (users' own updates run at depth 1), which only sets the
  -- two timestamps.
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  -- Fixed for everyone.
  if new.id is distinct from old.id or new.number is distinct from old.number
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'feedback ticket: fixed field' using errcode = '42501';
  end if;

  if not admin then
    -- Text, module, page and handler: admins only.
    if new.kind is distinct from old.kind or new.title is distinct from old.title
       or new.description is distinct from old.description or new.module is distinct from old.module
       or new.page_url is distinct from old.page_url or new.context is distinct from old.context
       or new.assignee_id is distinct from old.assignee_id then
      raise exception 'feedback ticket: admins only' using errcode = '42501';
    end if;
    -- Status: the handler.
    if new.status is distinct from old.status and old.assignee_id is distinct from uid then
      raise exception 'feedback ticket: status by handler or admin' using errcode = '42501';
    end if;
    -- Read marker: the creator, and only forward to now.
    if new.creator_seen_at is distinct from old.creator_seen_at and old.created_by is distinct from uid then
      raise exception 'feedback ticket: read marker by creator' using errcode = '42501';
    end if;
  end if;

  if new.creator_seen_at is distinct from old.creator_seen_at then
    new.creator_seen_at := now();
  end if;
  -- Server-managed.
  new.last_activity_at := old.last_activity_at;
  new.closed_at := old.closed_at;

  if new.status is distinct from old.status then
    new.closed_at := case when new.status in ('done', 'wont_do') then now() else null end;
    new.last_activity_at := now();
    insert into public.feedback_comments (ticket_id, author_id, kind, meta)
    values (new.id, uid, 'status', jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    new.last_activity_at := now();
    insert into public.feedback_comments (ticket_id, author_id, kind, meta)
    values (new.id, uid, 'assign', jsonb_build_object('from', old.assignee_id, 'to', new.assignee_id));
  end if;

  -- A read marker alone is not an edit.
  if (new.status, new.assignee_id, new.kind, new.title, new.description, new.module)
     is distinct from (old.status, old.assignee_id, old.kind, old.title, old.description, old.module) then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;
drop trigger if exists feedback_tickets_guard on public.feedback_tickets;
create trigger feedback_tickets_guard
  before update on public.feedback_tickets
  for each row execute function private.feedback_tickets_guard();

-- New ticket: server-managed fields start fresh.
create or replace function private.feedback_tickets_new()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := now();
  new.updated_at := now();
  new.last_activity_at := now();
  new.creator_seen_at := now();
  new.closed_at := null;
  return new;
end;
$$;
drop trigger if exists feedback_tickets_new on public.feedback_tickets;
create trigger feedback_tickets_new
  before insert on public.feedback_tickets
  for each row execute function private.feedback_tickets_new();

-- A comment moves the ticket's activity time; the creator's own comment
-- also counts as read.
create or replace function private.feedback_comments_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  if new.kind = 'comment' then
    update public.feedback_tickets t
       set last_activity_at = now(),
           creator_seen_at = case when t.created_by = new.author_id then now() else t.creator_seen_at end
     where t.id = new.ticket_id;
  end if;
  return new;
end;
$$;
drop trigger if exists feedback_comments_touch on public.feedback_comments;
create trigger feedback_comments_touch
  before insert on public.feedback_comments
  for each row execute function private.feedback_comments_touch();

-- ---------------------------------------------------------------------------
-- 5. Storage: private bucket for screenshots.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback', 'feedback', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
