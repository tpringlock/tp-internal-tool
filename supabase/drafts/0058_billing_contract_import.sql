-- 0058_billing_contract_import.sql  (DRAFT, waiting for approval: not in migrations/)
--
-- Excel import of whole contracts (contract header, HSTT fields, transport
-- prices, advances, debt kept by hand, and optionally the price rows) in ONE
-- transaction: any error and nothing is written.
--
-- Only adds a function. No table, no column, no existing row changes.
--
--   billing_import_contracts(p_import jsonb) returns jsonb
--
-- p_import (built by lib/billing/contract-import.ts after the preview):
--   {
--     "contracts": [{
--       "misa_kho": "THACONS-01",
--       "create":   false,                 -- true: a new real contract
--       "base": {                          -- what the preview saw (stale check)
--         "contract_at": "<billing_contracts.updated_at>" | null,
--         "hstt_at":     "<billing_contract_hstt.updated_at>" | null,
--         "transport":   {"n": 3, "at": "<max updated_at>" | null},
--         "advances":    {"n": 2, "at": ...},
--         "debt":        {"n": 5, "at": ...}
--       },
--       "contract":  { only the changed columns of billing_contracts },
--       "hstt":      { only the changed columns of billing_contract_hstt },
--       "transport": null | [{"name","unit","unit_price","active"}],   -- the whole list
--       "advances":  null | [{"paid_on","amount"}],
--       "debt":      null | [{"kind","happened_on","doc_no","description","amount"}]
--     }],
--     "prices": null | <p_import of billing_import_price_lines (0036)>
--   }
--
-- Rules (the same as the screens):
--   * only real contracts (is_demo = false) are matched by Mã kho;
--   * a vehicle missing from the new transport list is deleted, or set to
--     "not used" when a period already uses it (FK on delete restrict);
--   * when a contract has debt history, Σ invoices − Σ payments must equal
--     its opening debt (saveDebtHistory checks the same);
--   * the price rows go through billing_import_price_lines, inside this
--     transaction, after the contracts exist;
--   * security invoker: RLS applies (writes: private.is_billing_user()).
--
-- Rollback: drop function public.billing_import_contracts(jsonb);

create or replace function public.billing_import_contracts(p_import jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_c        jsonb;
  v_base     jsonb;
  v_k        jsonb;   -- contract fields
  v_h        jsonb;   -- hstt fields
  v_x        jsonb;
  v_kho      text;
  v_cid      uuid;
  v_contract public.billing_contracts%rowtype;
  v_hstt     public.billing_contract_hstt%rowtype;
  v_n        bigint;
  v_at       timestamptz;
  v_names    text[];
  v_tp       record;
  v_i        integer;
  v_inv      bigint;
  v_pay      bigint;
  v_prices   jsonb := null;
  c_created  integer := 0;
  c_updated  integer := 0;
  t_lists    integer := 0;
  t_deactivated integer := 0;
  a_lists    integer := 0;
  d_lists    integer := 0;
begin
  if not private.is_billing_user() then
    raise exception 'Không có quyền nhập hợp đồng.' using errcode = '42501';
  end if;

  -- One import at a time, so the preview / stale checks are meaningful.
  perform pg_advisory_xact_lock(hashtext('billing_contract_import'));

  for v_c in select * from jsonb_array_elements(coalesce(p_import -> 'contracts', '[]'::jsonb)) loop
    v_kho  := v_c ->> 'misa_kho';
    v_base := coalesce(v_c -> 'base', '{}'::jsonb);
    v_k    := coalesce(v_c -> 'contract', '{}'::jsonb);
    v_h    := coalesce(v_c -> 'hstt', '{}'::jsonb);

    -- Same match as billing_import_price_lines: real contract, Mã kho trimmed
    -- with runs of spaces collapsed (normalizeCode).
    select c.* into v_contract
    from public.billing_contracts c
    where not c.is_demo
      and regexp_replace(btrim(c.misa_kho), '\s+', ' ', 'g') = v_kho
    for update;

    -- ---------------------------------------------------------------- contract
    if coalesce((v_c ->> 'create')::boolean, false) then
      if v_contract.id is not null then
        raise exception 'Kho % đã có hợp đồng (có người vừa tạo). Hãy xem trước lại.', v_kho using errcode = '40001';
      end if;
      insert into public.billing_contracts (
        code, customer_name, project_name, contract_no, misa_kho, misa_kho_name,
        period_start_day, contract_start, count_delivery_day, count_return_day, active, created_by
      ) values (
        v_k ->> 'code',
        v_k ->> 'customer_name',
        v_k ->> 'project_name',
        coalesce(v_k ->> 'contract_no', ''),
        v_kho,
        coalesce(v_k ->> 'misa_kho_name', ''),
        coalesce((v_k ->> 'period_start_day')::smallint, 26),
        (v_k ->> 'contract_start')::date,
        coalesce((v_k ->> 'count_delivery_day')::boolean, true),
        coalesce((v_k ->> 'count_return_day')::boolean, false),
        coalesce((v_k ->> 'active')::boolean, true),
        auth.uid()
      )
      returning id into v_cid;
      c_created := c_created + 1;
    else
      if v_contract.id is null then
        raise exception 'Không còn hợp đồng của kho %. Hãy xem trước lại.', v_kho using errcode = '40001';
      end if;
      v_cid := v_contract.id;

      -- Stale check: the contract and its lists are as the preview saw them.
      if v_contract.updated_at is distinct from (v_base ->> 'contract_at')::timestamptz then
        raise exception 'Hợp đồng kho % vừa được sửa. Hãy xem trước lại.', v_kho using errcode = '40001';
      end if;
      select h.updated_at into v_at from public.billing_contract_hstt h where h.contract_id = v_cid;
      if v_at is distinct from (v_base ->> 'hstt_at')::timestamptz then
        raise exception 'Thông tin HSTT kho % vừa được sửa. Hãy xem trước lại.', v_kho using errcode = '40001';
      end if;
      select count(*), max(updated_at) into v_n, v_at from public.billing_transport_prices where contract_id = v_cid;
      if v_n <> coalesce((v_base #>> '{transport,n}')::bigint, 0)
         or v_at is distinct from (v_base #>> '{transport,at}')::timestamptz then
        raise exception 'Đơn giá vận chuyển kho % vừa được sửa. Hãy xem trước lại.', v_kho using errcode = '40001';
      end if;
      select count(*), max(updated_at) into v_n, v_at from public.billing_contract_advances where contract_id = v_cid;
      if v_n <> coalesce((v_base #>> '{advances,n}')::bigint, 0)
         or v_at is distinct from (v_base #>> '{advances,at}')::timestamptz then
        raise exception 'Tạm ứng kho % vừa được sửa. Hãy xem trước lại.', v_kho using errcode = '40001';
      end if;
      select count(*), max(updated_at) into v_n, v_at from public.billing_debt_history where contract_id = v_cid;
      if v_n <> coalesce((v_base #>> '{debt,n}')::bigint, 0)
         or v_at is distinct from (v_base #>> '{debt,at}')::timestamptz then
        raise exception 'Lịch sử công nợ kho % vừa được sửa. Hãy xem trước lại.', v_kho using errcode = '40001';
      end if;

      if v_k <> '{}'::jsonb then
        update public.billing_contracts set
          contract_no        = case when v_k ? 'contract_no'        then coalesce(v_k ->> 'contract_no', '')            else contract_no end,
          customer_name      = case when v_k ? 'customer_name'      then v_k ->> 'customer_name'                        else customer_name end,
          project_name       = case when v_k ? 'project_name'       then v_k ->> 'project_name'                         else project_name end,
          misa_kho_name      = case when v_k ? 'misa_kho_name'      then coalesce(v_k ->> 'misa_kho_name', '')          else misa_kho_name end,
          period_start_day   = case when v_k ? 'period_start_day'   then (v_k ->> 'period_start_day')::smallint         else period_start_day end,
          contract_start     = case when v_k ? 'contract_start'     then (v_k ->> 'contract_start')::date               else contract_start end,
          count_delivery_day = case when v_k ? 'count_delivery_day' then (v_k ->> 'count_delivery_day')::boolean        else count_delivery_day end,
          count_return_day   = case when v_k ? 'count_return_day'   then (v_k ->> 'count_return_day')::boolean          else count_return_day end,
          active             = case when v_k ? 'active'             then (v_k ->> 'active')::boolean                    else active end
        where id = v_cid;
      end if;
    end if;

    -- -------------------------------------------------------------------- hstt
    if v_h <> '{}'::jsonb then
      insert into public.billing_contract_hstt (contract_id, updated_by)
      values (v_cid, auth.uid())
      on conflict (contract_id) do nothing;
      update public.billing_contract_hstt set
        client_id          = case when v_h ? 'client_id'          then (v_h ->> 'client_id')::uuid              else client_id end,
        contract_type      = case when v_h ? 'contract_type'      then v_h ->> 'contract_type'                  else contract_type end,
        contract_date      = case when v_h ? 'contract_date'      then (v_h ->> 'contract_date')::date          else contract_date end,
        du_an_ten          = case when v_h ? 'du_an_ten'          then coalesce(v_h ->> 'du_an_ten', '')        else du_an_ten end,
        du_an_dia_chi      = case when v_h ? 'du_an_dia_chi'      then coalesce(v_h ->> 'du_an_dia_chi', '')    else du_an_dia_chi end,
        can_cu_override    = case when v_h ? 'can_cu_override'    then v_h ->> 'can_cu_override'                else can_cu_override end,
        vat_percent        = case when v_h ? 'vat_percent'        then (v_h ->> 'vat_percent')::numeric         else vat_percent end,
        opening_debt       = case when v_h ? 'opening_debt'       then (v_h ->> 'opening_debt')::bigint         else opening_debt end,
        opening_debt_month = case when v_h ? 'opening_debt_month' then v_h ->> 'opening_debt_month'             else opening_debt_month end,
        advances_note      = case when v_h ? 'advances_note'      then coalesce(v_h ->> 'advances_note', '')    else advances_note end,
        updated_by         = auth.uid()
      where contract_id = v_cid;
    end if;

    if not coalesce((v_c ->> 'create')::boolean, false) and (v_k <> '{}'::jsonb or v_h <> '{}'::jsonb) then
      c_updated := c_updated + 1;
    end if;

    -- --------------------------------------------------------------- transport
    if jsonb_typeof(v_c -> 'transport') = 'array' then
      t_lists := t_lists + 1;
      select coalesce(array_agg(lower(btrim(x ->> 'name'))), '{}') into v_names
      from jsonb_array_elements(v_c -> 'transport') x;
      -- Vehicles no longer in the list: delete, or "not used" when a period uses them.
      for v_tp in
        select p.id, exists (select 1 from public.billing_period_transport t where t.transport_price_id = p.id) as used
        from public.billing_transport_prices p
        where p.contract_id = v_cid and not (lower(btrim(p.name)) = any (v_names))
      loop
        if v_tp.used then
          update public.billing_transport_prices set active = false, updated_by = auth.uid() where id = v_tp.id and active;
          if found then t_deactivated := t_deactivated + 1; end if;
        else
          delete from public.billing_transport_prices where id = v_tp.id;
        end if;
      end loop;
      v_i := 0;
      for v_x in select * from jsonb_array_elements(v_c -> 'transport') loop
        v_i := v_i + 1;
        update public.billing_transport_prices set
          name       = v_x ->> 'name',
          unit       = v_x ->> 'unit',
          unit_price = (v_x ->> 'unit_price')::bigint,
          active     = (v_x ->> 'active')::boolean,
          sort_order = v_i,
          updated_by = auth.uid()
        where contract_id = v_cid and lower(btrim(name)) = lower(btrim(v_x ->> 'name'));
        if not found then
          insert into public.billing_transport_prices (contract_id, name, unit, unit_price, active, sort_order, updated_by)
          values (v_cid, v_x ->> 'name', v_x ->> 'unit', (v_x ->> 'unit_price')::bigint,
                  (v_x ->> 'active')::boolean, v_i, auth.uid());
        end if;
      end loop;
    end if;

    -- ---------------------------------------------------------------- advances
    if jsonb_typeof(v_c -> 'advances') = 'array' then
      a_lists := a_lists + 1;
      delete from public.billing_contract_advances where contract_id = v_cid;
      insert into public.billing_contract_advances (contract_id, amount, paid_on, sort_order, updated_by)
      select v_cid, (x ->> 'amount')::bigint, (x ->> 'paid_on')::date, o::integer, auth.uid()
      from jsonb_array_elements(v_c -> 'advances') with ordinality as a(x, o);
    end if;

    -- -------------------------------------------------------------------- debt
    if jsonb_typeof(v_c -> 'debt') = 'array' then
      d_lists := d_lists + 1;
      delete from public.billing_debt_history where contract_id = v_cid;
      insert into public.billing_debt_history (contract_id, kind, happened_on, doc_no, description, amount, sort_order)
      select v_cid, x ->> 'kind', (x ->> 'happened_on')::date, coalesce(x ->> 'doc_no', ''),
             coalesce(x ->> 'description', ''), (x ->> 'amount')::bigint,
             row_number() over (partition by x ->> 'kind' order by o)::integer
      from jsonb_array_elements(v_c -> 'debt') with ordinality as d(x, o);
    end if;

    -- Debt history must add up to the opening debt (after both may have changed).
    select coalesce(sum(amount) filter (where kind = 'invoice'), 0),
           coalesce(sum(amount) filter (where kind = 'payment'), 0),
           count(*)
      into v_inv, v_pay, v_n
    from public.billing_debt_history where contract_id = v_cid;
    if v_n > 0 then
      select h.* into v_hstt from public.billing_contract_hstt h where h.contract_id = v_cid;
      if v_hstt.opening_debt is null or v_inv - v_pay <> v_hstt.opening_debt then
        raise exception 'Kho %: tổng hóa đơn − tổng thanh toán = % nhưng nợ đầu kỳ = %.',
          v_kho, v_inv - v_pay, coalesce(v_hstt.opening_debt::text, '(trống)')
          using errcode = '23514';
      end if;
    end if;
  end loop;

  -- ------------------------------------------------------------------ prices
  if jsonb_typeof(p_import -> 'prices') = 'object' then
    v_prices := public.billing_import_price_lines(p_import -> 'prices');
  end if;

  return jsonb_build_object(
    'contracts_created', c_created,
    'contracts_updated', c_updated,
    'transport_lists', t_lists,
    'vehicles_deactivated', t_deactivated,
    'advance_lists', a_lists,
    'debt_lists', d_lists,
    'prices', v_prices
  );
end;
$$;

revoke execute on function public.billing_import_contracts(jsonb) from public, anon;
grant  execute on function public.billing_import_contracts(jsonb) to authenticated;
