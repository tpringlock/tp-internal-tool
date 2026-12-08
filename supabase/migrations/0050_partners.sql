-- 0050_partners.sql (approved 08/12/2026)
--
-- B2 / B3 / B4: one partner catalogue shared by Documents and Billing.
-- Design: docs/thiet-ke-b2-b4-doi-tac.md
--
-- `clients` becomes the catalogue. It already is the "công ty" list of the
-- Documents module (163 rows on 08/12/2026, unique code, 145 with a tax code,
-- no duplicate tax codes). This migration:
--   1. adds the Bên A fields (from billing_customers), the supplier role and
--      the relation flags (B3) to clients;
--   2. moves every billing_customers row onto a client (matched by tax code,
--      otherwise a new client) and records the link in billing_customers.client_id;
--   3. adds billing_contract_hstt.client_id (filled from step 2); the app
--      reads Bên A from clients from now on;
--   4. freezes billing_customers (read-only), like 0037 froze the old price tables;
--   5. lets accountants maintain the catalogue (clients, projects) and lets
--      billing viewers read project names;
--   6. B4: projects.address, billing_contracts.project_id;
--   7. RPC partners_import(jsonb): one transaction for an Excel import.
--
-- Only adds columns / rows / policies. Nothing is deleted. Revert:
-- supabase/revert/0050_partners.revert.sql.
-- billing_contracts gets a new column only: updated_at does not change, so
-- check-real-contracts.sql keeps its md5 baseline.

-- ---------------------------------------------------------------------------
-- 1. Catalogue columns on clients
-- ---------------------------------------------------------------------------
-- Existing: name (= "Tên công ty (in hoa)"), code, address, tax_code, phone.
-- New text columns are nullable like the 0021 ones (null = empty).
alter table public.clients
  add column if not exists name_normal          text,  -- "Tên công ty (chữ thường)", HSTT "Căn cứ" sentence
  add column if not exists short_name           text,  -- "Tên rút gọn", HSTT file name
  add column if not exists email                text,
  add column if not exists bank_account         text,
  add column if not exists bank_name            text,  -- printed after "Tại "
  add column if not exists representative       text,
  add column if not exists representative_title text,
  add column if not exists contact_name         text,
  add column if not exists contact_phone        text,
  add column if not exists misa_code            text,  -- customer / vendor code in MISA AMIS
  add column if not exists note                 text,
  add column if not exists is_customer          boolean not null default true,
  add column if not exists is_supplier          boolean not null default false,
  -- B3 relation with TP (suppliers only, several allowed)
  add column if not exists rents_to_tp          boolean not null default false,  -- "Cho TP thuê"
  add column if not exists rents_from_tp        boolean not null default false,  -- "Thuê của TP"
  add column if not exists trades_with_tp       boolean not null default false,  -- "Mua bán"
  add column if not exists updated_by           uuid references public.profiles (id);

alter table public.clients
  add constraint clients_role_check check (is_customer or is_supplier),
  add constraint clients_relation_check check (
    is_supplier or not (rents_to_tp or rents_from_tp or trades_with_tp)
  ),
  add constraint clients_code_not_blank check (btrim(code) <> '');

-- Codes are compared case-insensitively ("vp-01" = "VP-01").
create unique index if not exists clients_code_ci_key
  on public.clients (lower(btrim(code)));

-- One partner per tax code (spaces ignored). 0 duplicates on 08/12/2026.
create unique index if not exists clients_tax_code_key
  on public.clients (regexp_replace(tax_code, '\s', '', 'g'))
  where tax_code is not null and btrim(tax_code) <> '';

create index if not exists clients_misa_code_idx on public.clients (misa_code);

-- ---------------------------------------------------------------------------
-- 2. billing_customers -> clients
-- ---------------------------------------------------------------------------
alter table public.billing_customers
  add column if not exists client_id uuid references public.clients (id) on delete restrict;

-- 2a. Same tax code -> same partner.
update public.billing_customers b
   set client_id = c.id
  from public.clients c
 where b.client_id is null
   and b.mst <> ''
   and c.tax_code is not null
   and regexp_replace(c.tax_code, '\s', '', 'g') = regexp_replace(b.mst, '\s', '', 'g');

-- 2b. Bên A values win over the client's (they are what the HSTT prints and
-- were checked against the hand-made files); a client value is kept only where
-- Bên A is empty. On 08/12/2026 this changes one field: the address of
-- KH-0159 (Việt Panel) becomes the HSTT one. The old value is in
-- backup-partners.sql.
update public.clients c
   set name                 = coalesce(nullif(btrim(b.ten_in_hoa), ''), c.name),
       name_normal          = coalesce(nullif(b.ten_thuong, ''), nullif(btrim(c.name_normal), '')),
       short_name           = coalesce(nullif(b.ten_rut_gon, ''), nullif(btrim(c.short_name), '')),
       address              = coalesce(nullif(b.dia_chi, ''), nullif(btrim(c.address), '')),
       phone                = coalesce(nullif(b.dien_thoai, ''), nullif(btrim(c.phone), '')),
       bank_account         = coalesce(nullif(b.so_tk, ''), nullif(btrim(c.bank_account), '')),
       bank_name            = coalesce(nullif(b.ngan_hang, ''), nullif(btrim(c.bank_name), '')),
       representative       = coalesce(nullif(b.dai_dien, ''), nullif(btrim(c.representative), '')),
       representative_title = coalesce(nullif(b.chuc_vu, ''), nullif(btrim(c.representative_title), '')),
       note                 = coalesce(nullif(btrim(c.note), ''), nullif(b.note, ''))
  from public.billing_customers b
 where b.client_id = c.id;

-- 2c. No match: new client with a placeholder code BENA-<8 hex>, listed in
-- check-partners-migration.sql so the owner can rename it (import or form).
insert into public.clients (
  code, name, name_normal, short_name, tax_code, address, phone,
  bank_account, bank_name, representative, representative_title, note,
  created_by
)
select 'BENA-' || upper(left(b.id::text, 8)),
       b.ten_in_hoa,
       nullif(b.ten_thuong, ''), nullif(b.ten_rut_gon, ''), nullif(b.mst, ''),
       nullif(b.dia_chi, ''), nullif(b.dien_thoai, ''), nullif(b.so_tk, ''),
       nullif(b.ngan_hang, ''), nullif(b.dai_dien, ''), nullif(b.chuc_vu, ''),
       nullif(b.note, ''), b.created_by
  from public.billing_customers b
 where b.client_id is null;

update public.billing_customers b
   set client_id = c.id
  from public.clients c
 where b.client_id is null
   and c.code = 'BENA-' || upper(left(b.id::text, 8));

-- ---------------------------------------------------------------------------
-- 3. Bên A of a contract now points to clients
-- ---------------------------------------------------------------------------
alter table public.billing_contract_hstt
  add column if not exists client_id uuid references public.clients (id) on delete restrict;

update public.billing_contract_hstt h
   set client_id = b.client_id
  from public.billing_customers b
 where h.customer_id = b.id
   and h.client_id is null;

create index if not exists billing_contract_hstt_client_idx
  on public.billing_contract_hstt (client_id);

-- customer_id stays (read-only history, needed by the revert); the app stops
-- writing it.

-- ---------------------------------------------------------------------------
-- 4. Freeze billing_customers: viewers still read it, nobody writes.
-- ---------------------------------------------------------------------------
drop policy if exists billing_customers_insert on public.billing_customers;
drop policy if exists billing_customers_update on public.billing_customers;
drop policy if exists billing_customers_delete on public.billing_customers;

-- ---------------------------------------------------------------------------
-- 5. Who maintains the catalogue
-- ---------------------------------------------------------------------------
-- clients: read stays "every signed-in user" (Documents sidebar needs names).
-- Insert / update: content managers (admin + manager) AND billing users
-- (admin + accountant). Delete stays admin-only (clients_admin_delete).
drop policy if exists clients_admin_insert on public.clients;
create policy clients_admin_insert on public.clients
  for insert to authenticated
  with check ((select private.is_content_manager()) or (select private.is_billing_user()));

drop policy if exists clients_admin_update on public.clients;
create policy clients_admin_update on public.clients
  for update to authenticated
  using ((select private.is_content_manager()) or (select private.is_billing_user()))
  with check ((select private.is_content_manager()) or (select private.is_billing_user()));

-- projects: billing viewers read every project (name, client, address) so a
-- contract can be linked to one (B4). Documents stay protected by their own
-- policy (documents_select: content manager or project member).
drop policy if exists projects_select_billing on public.projects;
create policy projects_select_billing on public.projects
  for select to authenticated
  using ((select private.is_billing_viewer()));

-- Accountants create / edit projects (construction sites) too. Delete stays
-- admin-only (projects_admin_delete).
drop policy if exists projects_admin_insert on public.projects;
create policy projects_admin_insert on public.projects
  for insert to authenticated
  with check ((select private.is_content_manager()) or (select private.is_billing_user()));

drop policy if exists projects_admin_update on public.projects;
create policy projects_admin_update on public.projects
  for update to authenticated
  using ((select private.is_content_manager()) or (select private.is_billing_user()))
  with check ((select private.is_content_manager()) or (select private.is_billing_user()));

-- ---------------------------------------------------------------------------
-- 6. B4: construction sites
-- ---------------------------------------------------------------------------
alter table public.projects
  add column if not exists address text;

alter table public.billing_contracts
  add column if not exists project_id uuid references public.projects (id) on delete restrict;

create index if not exists billing_contracts_project_idx
  on public.billing_contracts (project_id);

-- ---------------------------------------------------------------------------
-- 7. partners_import: apply a previewed Excel import in one transaction.
-- ---------------------------------------------------------------------------
-- p_rows: [{ "id": uuid | null, <column>: value, ... }]
--   id null  -> insert (code + name required);
--   id given -> update; a key that is absent keeps the current value, a key
--               present with null clears it (same rule as the price import).
-- SECURITY INVOKER: the caller's RLS applies (insert/update policies above).
-- Any error (duplicate code / tax code, check failure) rolls back everything.
create or replace function public.partners_import(p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item     jsonb;
  v_data     jsonb;
  v_client   public.clients;
  v_inserted int := 0;
  v_updated  int := 0;
  -- Columns an import may set; anything else in the payload is ignored.
  v_allowed  text[] := array[
    'code', 'name', 'name_normal', 'short_name', 'tax_code', 'address',
    'phone', 'email', 'bank_account', 'bank_name', 'representative',
    'representative_title', 'contact_name', 'contact_phone', 'misa_code',
    'note', 'is_customer', 'is_supplier', 'rents_to_tp', 'rents_from_tp',
    'trades_with_tp'
  ];
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'partners_import: p_rows must be a JSON array';
  end if;

  for v_item in select * from jsonb_array_elements(p_rows) loop
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
      into v_data
      from jsonb_each(v_item)
     where key = any (v_allowed);

    if v_item->>'id' is null then
      v_client := jsonb_populate_record(null::public.clients, v_data);
      insert into public.clients (
        code, name, name_normal, short_name, tax_code, address, phone, email,
        bank_account, bank_name, representative, representative_title,
        contact_name, contact_phone, misa_code, note,
        is_customer, is_supplier, rents_to_tp, rents_from_tp, trades_with_tp,
        created_by, updated_by
      ) values (
        v_client.code, v_client.name, v_client.name_normal, v_client.short_name,
        v_client.tax_code, v_client.address, v_client.phone, v_client.email,
        v_client.bank_account, v_client.bank_name, v_client.representative,
        v_client.representative_title, v_client.contact_name,
        v_client.contact_phone, v_client.misa_code, v_client.note,
        coalesce(v_client.is_customer, true), coalesce(v_client.is_supplier, false),
        coalesce(v_client.rents_to_tp, false), coalesce(v_client.rents_from_tp, false),
        coalesce(v_client.trades_with_tp, false),
        auth.uid(), auth.uid()
      );
      v_inserted := v_inserted + 1;
    else
      select * into v_client
        from public.clients
       where id = (v_item->>'id')::uuid
         for update;
      if not found then
        raise exception 'partners_import: partner % not found or not visible', v_item->>'id';
      end if;

      v_client := jsonb_populate_record(v_client, v_data);
      update public.clients
         set code = v_client.code, name = v_client.name,
             name_normal = v_client.name_normal, short_name = v_client.short_name,
             tax_code = v_client.tax_code, address = v_client.address,
             phone = v_client.phone, email = v_client.email,
             bank_account = v_client.bank_account, bank_name = v_client.bank_name,
             representative = v_client.representative,
             representative_title = v_client.representative_title,
             contact_name = v_client.contact_name, contact_phone = v_client.contact_phone,
             misa_code = v_client.misa_code, note = v_client.note,
             is_customer = v_client.is_customer, is_supplier = v_client.is_supplier,
             rents_to_tp = v_client.rents_to_tp, rents_from_tp = v_client.rents_from_tp,
             trades_with_tp = v_client.trades_with_tp,
             updated_by = auth.uid()
       where id = v_client.id;
      if not found then
        raise exception 'partners_import: no permission to update partner %', v_client.id;
      end if;
      v_updated := v_updated + 1;
    end if;
  end loop;

  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated);
end;
$$;

revoke execute on function public.partners_import(jsonb) from public, anon;
grant execute on function public.partners_import(jsonb) to authenticated;
