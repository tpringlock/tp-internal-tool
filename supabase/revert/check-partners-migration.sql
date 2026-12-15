-- READ-ONLY check after 0050_partners.sql. Expected on production (08/12/2026):
--   bena_link: 2 rows (Việt Panel -> KH-0159 by tax code, "quyền" -> BENA-*);
--   placeholder_clients: 1 row (the TEST customer of thacons-01);
--   contracts_without_client: 0;  mismatched_links: 0;  bena_field_diffs: [] (HSTT prints the same Bên A);
--   clients: 164;  customers: 164;  suppliers: 0.
--   npx supabase db query --linked --read-only -f supabase/revert/check-partners-migration.sql
select jsonb_build_object(
  'bena_link', (
    select jsonb_agg(jsonb_build_object(
      'bena', b.ten_rut_gon, 'bena_mst', b.mst,
      'client_code', c.code, 'client_name', c.name, 'client_mst', c.tax_code,
      'matched_by', case when c.code like 'BENA-%' then 'new' else 'tax_code' end))
      from public.billing_customers b
      left join public.clients c on c.id = b.client_id),
  'placeholder_clients', (
    select jsonb_agg(jsonb_build_object('code', code, 'name', name))
      from public.clients where code like 'BENA-%'),
  'contracts_without_client', (
    select count(*) from public.billing_contract_hstt
     where customer_id is not null and client_id is null),
  'mismatched_links', (
    select count(*) from public.billing_contract_hstt h
      join public.billing_customers b on b.id = h.customer_id
     where h.client_id is distinct from b.client_id),
  'bena_field_diffs', (
    select coalesce(jsonb_agg(jsonb_build_object('client', c.code, 'field', d.field)), '[]'::jsonb)
      from public.billing_customers b
      join public.clients c on c.id = b.client_id
     cross join lateral (values
       ('name', b.ten_in_hoa, c.name),
       ('name_normal', b.ten_thuong, coalesce(c.name_normal, '')),
       ('short_name', b.ten_rut_gon, coalesce(c.short_name, '')),
       ('address', b.dia_chi, coalesce(c.address, '')),
       ('phone', b.dien_thoai, coalesce(c.phone, '')),
       ('bank_account', b.so_tk, coalesce(c.bank_account, '')),
       ('bank_name', b.ngan_hang, coalesce(c.bank_name, '')),
       ('tax_code', b.mst, coalesce(regexp_replace(c.tax_code, '\s', '', 'g'), '')),
       ('representative', b.dai_dien, coalesce(c.representative, '')),
       ('representative_title', b.chuc_vu, coalesce(c.representative_title, ''))
     ) as d(field, bena, client)
     where d.bena <> '' and d.bena is distinct from d.client),
  'clients', (select count(*) from public.clients),
  'customers', (select count(*) from public.clients where is_customer),
  'suppliers', (select count(*) from public.clients where is_supplier),
  'billing_customers_policies', (
    select jsonb_agg(policyname order by policyname) from pg_policies
     where schemaname = 'public' and tablename = 'billing_customers')
) as check_0050;
