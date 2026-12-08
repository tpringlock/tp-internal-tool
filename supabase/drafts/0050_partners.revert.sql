-- Revert for 0050_partners.sql (DRAFT; moves to supabase/revert/ once 0050 is approved).
-- Hand-written, NOT a migration: run only on the owner's decision, with the
-- code from before 0050 deployed first.
--
-- What it does:
--   * Bên A chosen after 0050 (billing_contract_hstt.client_id without a
--     billing_customers row) is copied back into billing_customers so the old
--     code still prints the same Bên A;
--   * billing_customers write policies come back;
--   * new columns, policies, index and the RPC are dropped.
-- Partner fields edited after 0050 (bank account, representative, ...) are
-- lost except for what step 1 copies back. Clients created after 0050 stay
-- (they are ordinary Documents companies); placeholder BENA-* clients stay too
-- (they may already hold projects).

begin;

-- 1. Bring back a billing_customers row for every Bên A that has none.
insert into public.billing_customers (
  ten_in_hoa, ten_thuong, ten_rut_gon, dia_chi, dien_thoai, so_tk, ngan_hang,
  mst, dai_dien, chuc_vu, note, client_id
)
select c.name, coalesce(c.name_normal, ''), coalesce(c.short_name, ''),
       coalesce(c.address, ''), coalesce(c.phone, ''), coalesce(c.bank_account, ''),
       coalesce(c.bank_name, ''), coalesce(regexp_replace(c.tax_code, '\s', '', 'g'), ''),
       coalesce(c.representative, ''), coalesce(c.representative_title, ''),
       coalesce(c.note, ''), c.id
  from public.clients c
 where c.id in (select h.client_id from public.billing_contract_hstt h where h.client_id is not null)
   and not exists (select 1 from public.billing_customers b where b.client_id = c.id);

-- 2. Point every contract back at billing_customers (latest Bên A wins).
update public.billing_contract_hstt h
   set customer_id = b.id
  from public.billing_customers b
 where h.client_id is not null
   and b.client_id = h.client_id;

-- 3. Copy the latest partner fields back onto the old Bên A rows.
update public.billing_customers b
   set ten_in_hoa = c.name,
       ten_thuong = coalesce(c.name_normal, ''),
       ten_rut_gon = coalesce(c.short_name, ''),
       dia_chi = coalesce(c.address, ''),
       dien_thoai = coalesce(c.phone, ''),
       so_tk = coalesce(c.bank_account, ''),
       ngan_hang = coalesce(c.bank_name, ''),
       dai_dien = coalesce(c.representative, ''),
       chuc_vu = coalesce(c.representative_title, '')
  from public.clients c
 where b.client_id = c.id;

-- 4. billing_customers writable again (same policies as 0038 / 0034).
create policy billing_customers_insert on public.billing_customers
  for insert to authenticated with check ((select private.is_billing_user()));
create policy billing_customers_update on public.billing_customers
  for update to authenticated
  using ((select private.is_billing_user())) with check ((select private.is_billing_user()));
create policy billing_customers_delete on public.billing_customers
  for delete to authenticated using ((select private.is_billing_user()));

-- 5. Policies on clients / projects back to 0017.
drop policy if exists clients_admin_insert on public.clients;
create policy clients_admin_insert on public.clients
  for insert to authenticated with check ((select private.is_content_manager()));
drop policy if exists clients_admin_update on public.clients;
create policy clients_admin_update on public.clients
  for update to authenticated using ((select private.is_content_manager()))
  with check ((select private.is_content_manager()));

drop policy if exists projects_select_billing on public.projects;
drop policy if exists projects_admin_insert on public.projects;
create policy projects_admin_insert on public.projects
  for insert to authenticated with check ((select private.is_content_manager()));
drop policy if exists projects_admin_update on public.projects;
create policy projects_admin_update on public.projects
  for update to authenticated using ((select private.is_content_manager()))
  with check ((select private.is_content_manager()));

-- 6. Drop what 0050 added.
drop function if exists public.partners_import(jsonb);

alter table public.billing_contracts drop column if exists project_id;
alter table public.projects drop column if exists address;
alter table public.billing_contract_hstt drop column if exists client_id;
alter table public.billing_customers drop column if exists client_id;

drop index if exists public.clients_misa_code_idx;
drop index if exists public.clients_tax_code_key;
drop index if exists public.clients_code_ci_key;
alter table public.clients
  drop constraint if exists clients_role_check,
  drop constraint if exists clients_relation_check,
  drop constraint if exists clients_code_not_blank,
  drop column if exists name_normal,
  drop column if exists short_name,
  drop column if exists email,
  drop column if exists bank_account,
  drop column if exists bank_name,
  drop column if exists representative,
  drop column if exists representative_title,
  drop column if exists contact_name,
  drop column if exists contact_phone,
  drop column if exists misa_code,
  drop column if exists note,
  drop column if exists is_customer,
  drop column if exists is_supplier,
  drop column if exists rents_to_tp,
  drop column if exists rents_from_tp,
  drop column if exists trades_with_tp,
  drop column if exists updated_by;

commit;
