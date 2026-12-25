-- Validate the new product's sale price against locked, actual recipe and accessory costs.
create or replace function public.make_product_with_accessory_cost(
  p_idempotency_key uuid, p_output_product_id uuid, p_output_quantity numeric,
  p_note text, p_inputs jsonb, p_accessory_cost numeric, p_price_per_unit numeric
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_run_id uuid;
  v_existing uuid;
  v_output public.inventory_items%rowtype;
  v_balance public.stock_balances%rowtype;
  v_item public.inventory_items%rowtype;
  v_line jsonb;
  v_item_id uuid;
  v_quantity numeric;
  v_total_cost numeric(16, 2) := 0;
  v_line_cost numeric(16, 2);
  v_output_cost numeric(14, 4);
begin
  if public.current_app_role() is null then raise exception 'Active staff account required' using errcode = '42501'; end if;
  if p_idempotency_key is null or p_output_quantity is null or p_output_quantity <= 0
    or p_output_quantity::text in ('NaN', 'Infinity', '-Infinity') or round(p_output_quantity, 3) <> p_output_quantity
    or jsonb_typeof(p_inputs) is distinct from 'array'
    or jsonb_array_length(p_inputs) = 0 or p_accessory_cost is null or p_accessory_cost < 0
    or p_accessory_cost::text in ('NaN', 'Infinity', '-Infinity')
    or round(p_accessory_cost, 2) <> p_accessory_cost
    or (p_price_per_unit is not null and (p_price_per_unit < 0
      or p_price_per_unit::text in ('NaN', 'Infinity', '-Infinity')
      or round(p_price_per_unit, 2) <> p_price_per_unit)) then
    raise exception 'Production payload is invalid' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_idempotency_key::text, 0));
  select id into v_existing from public.production_runs where idempotency_key = p_idempotency_key;
  if v_existing is not null then return v_existing; end if;
  select item.* into v_output from public.inventory_items item join public.products product on product.item_id = item.id
  where item.id = p_output_product_id and item.is_active for update;
  if not found then raise exception 'Active output product not found' using errcode = '22023', detail = 'WRONG_KIND'; end if;
  insert into public.production_runs (
    idempotency_key, output_product_id, output_name_snapshot, output_unit_snapshot,
    output_quantity, note, created_by, status, posted_at
  ) values (p_idempotency_key, p_output_product_id, v_output.name, v_output.unit,
    p_output_quantity, nullif(trim(p_note), ''), auth.uid(), 'draft', null)
  returning id into v_run_id;

  for v_line in select value from jsonb_array_elements(p_inputs)
  loop
    v_item_id := coalesce(nullif(v_line ->> 'material_id', '')::uuid, nullif(v_line ->> 'product_id', '')::uuid);
    v_quantity := (v_line ->> 'quantity_used')::numeric;
    select item.* into v_item from public.inventory_items item join public.materials material on material.item_id = item.id
    where item.id = v_item_id and item.is_active and material.usage_mode = 'recipe' for update of item;
    if not found or v_quantity <= 0 or v_quantity::text in ('NaN', 'Infinity', '-Infinity')
      or round(v_quantity, 3) <> v_quantity then
      raise exception 'Invalid recipe-material input' using errcode = '22023', detail = 'WRONG_KIND';
    end if;
    select * into v_balance from public.stock_balances where item_id = v_item.id for update;
    if v_balance.quantity < v_quantity then raise exception 'Insufficient recipe-material stock' using errcode = '23514'; end if;
    v_line_cost := round(v_quantity * v_balance.cost_per_unit, 2);
    insert into public.production_run_lines (production_run_id, input_product_id, input_name_snapshot, input_unit_snapshot, quantity_used, unit_cost_snapshot, total_cost)
    values (v_run_id, v_item.id, v_item.name, v_item.unit, v_quantity, v_balance.cost_per_unit, v_line_cost);
    perform private.append_stock_movement(v_item.id, 'production_input', -v_quantity, v_balance.cost_per_unit, v_line_cost, null, 'production_run', v_run_id);
    v_total_cost := v_total_cost + v_line_cost;
  end loop;
  v_total_cost := v_total_cost + p_accessory_cost;
  if p_price_per_unit is not null and p_price_per_unit <= v_total_cost / p_output_quantity then
    raise exception 'Price must exceed estimated unit cost' using errcode = '22023', detail = 'PRICE_BELOW_COST';
  end if;

  select * into v_balance from public.stock_balances where item_id = p_output_product_id for update;
  if v_balance.quantity = 0 then v_output_cost := round(v_total_cost / p_output_quantity, 4);
  else v_output_cost := round(((v_balance.quantity * v_balance.cost_per_unit) + v_total_cost) / (v_balance.quantity + p_output_quantity), 4); end if;
  update public.stock_balances set cost_per_unit = v_output_cost where item_id = p_output_product_id;
  perform private.append_stock_movement(p_output_product_id, 'production_output', p_output_quantity,
    round(v_total_cost / p_output_quantity, 4), v_total_cost, null, 'production_run', v_run_id);
  update public.production_runs set status = 'posted', posted_at = now(), total_cost = v_total_cost, accessory_cost = p_accessory_cost, unit_cost = v_output_cost where id = v_run_id;
  return v_run_id;
end;
$$;

create or replace function public.make_product_with_accessory_cost(
  p_idempotency_key uuid, p_output_product_id uuid, p_output_quantity numeric,
  p_note text, p_inputs jsonb, p_accessory_cost numeric
)
returns uuid
language sql
security definer
set search_path = pg_catalog, public, private
as $$
  select public.make_product_with_accessory_cost(
    p_idempotency_key, p_output_product_id, p_output_quantity, p_note, p_inputs, p_accessory_cost, null
  );
$$;

-- Keep the price-checking core private to the create RPC. Staff use the six-argument
-- overload only for adding stock to products that already have a sale price.
revoke all on function public.make_product_with_accessory_cost(uuid, uuid, numeric, text, jsonb, numeric, numeric) from public, anon, authenticated;
revoke all on function public.make_product_with_accessory_cost(uuid, uuid, numeric, text, jsonb, numeric) from public, anon;
grant execute on function public.make_product_with_accessory_cost(uuid, uuid, numeric, text, jsonb, numeric) to authenticated;

create or replace function public.create_and_make_product_with_accessory_cost(
  p_idempotency_key uuid, p_name text, p_unit text, p_price_per_unit numeric,
  p_image_paths text[], p_output_quantity numeric, p_note text,
  p_inputs jsonb, p_accessory_cost numeric
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_existing public.production_runs%rowtype;
  v_product_id uuid;
  v_run_id uuid;
  v_payload jsonb;
  v_unit public.product_unit;
begin
  if coalesce(public.current_app_role(), '') not in ('OWNER', 'EMPLOYEE') then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  if p_idempotency_key is null or p_output_quantity is null or p_output_quantity < 0.001
    or p_output_quantity::text in ('NaN', 'Infinity', '-Infinity')
    or p_price_per_unit is null or p_price_per_unit::text in ('NaN', 'Infinity', '-Infinity')
    or jsonb_typeof(p_inputs) is distinct from 'array'
    or jsonb_array_length(p_inputs) = 0 or p_accessory_cost is null or p_accessory_cost < 0
    or p_accessory_cost::text in ('NaN', 'Infinity', '-Infinity')
    or round(p_accessory_cost, 2) <> p_accessory_cost then
    raise exception 'Invalid first batch' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  begin
    v_unit := trim(p_unit)::public.product_unit;
  exception when invalid_text_representation then
    raise exception 'Unsupported product unit' using errcode = '22023', detail = 'INVALID_LINE';
  end;
  if exists (
    select 1 from jsonb_array_elements(p_inputs) line
    where coalesce((line->>'quantity_used')::numeric, 0) < 0.001
      or (line->>'quantity_used') in ('NaN', 'Infinity', '-Infinity')
  ) then
    raise exception 'Invalid material quantity' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  if nullif(trim(p_name), '') is null or p_price_per_unit < 0
    or cardinality(coalesce(p_image_paths, '{}')) > 12 or exists (
      select 1 from unnest(coalesce(p_image_paths, '{}')) path
      where path is null or path !~ '^catalog/[A-Za-z0-9._-]{1,128}$'
    ) or cardinality(coalesce(p_image_paths, '{}')) <> (
      select count(distinct path) from unnest(coalesce(p_image_paths, '{}')) path
    ) then
    raise exception 'Invalid product fields' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  v_payload := jsonb_build_object(
    'name', trim(p_name), 'unit', v_unit::text, 'price', p_price_per_unit,
    'images', coalesce(p_image_paths, '{}'), 'quantity', p_output_quantity,
    'note', nullif(trim(p_note), ''), 'inputs', p_inputs, 'accessory_cost', p_accessory_cost
  );
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_idempotency_key::text, 0));
  select * into v_existing from public.production_runs where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.created_by is distinct from auth.uid() or v_existing.creation_payload is distinct from v_payload then
      raise exception 'Idempotency key has a different payload' using errcode = '22023', detail = 'KEY_CONFLICT';
    end if;
    return v_existing.id;
  end if;
  v_product_id := gen_random_uuid();
  insert into public.inventory_items (id, kind, sku, name, category, unit, low_stock_threshold, notes, image_paths)
  values (v_product_id, 'product', null, trim(p_name), 'Thành phẩm', v_unit::text, 0, null, coalesce(p_image_paths, '{}'));
  insert into public.products (item_id, price_per_unit, is_sellable, unit_option)
  values (v_product_id, p_price_per_unit, true, v_unit);
  insert into public.stock_balances (item_id) values (v_product_id);
  v_run_id := public.make_product_with_accessory_cost(p_idempotency_key, v_product_id, p_output_quantity, p_note, p_inputs, p_accessory_cost, p_price_per_unit);
  update public.production_runs set creation_payload = v_payload where id = v_run_id;
  return v_run_id;
end;
$$;

revoke all on function public.create_and_make_product_with_accessory_cost(uuid, text, text, numeric, text[], numeric, text, jsonb, numeric) from public, anon;
grant execute on function public.create_and_make_product_with_accessory_cost(uuid, text, text, numeric, text[], numeric, text, jsonb, numeric) to authenticated;

-- Legacy endpoints accept flexible-use rows and must not bypass the current form rules.
revoke all on function public.create_and_make_product(uuid, text, text, numeric, text[], numeric, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.make_product(uuid, uuid, numeric, text, jsonb, jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';
