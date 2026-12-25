do $$ begin
  create type public.product_unit as enum ('bó', 'giỏ', 'lẵng', 'bình', 'chậu', 'hộp', 'set', 'cái');
exception when duplicate_object then null;
end $$;

alter table public.products
  add column if not exists unit_option public.product_unit not null default 'cái';

-- Keep existing product units as the matching enum when they already use a supported option.
update public.products product
set unit_option = item.unit::public.product_unit
from public.inventory_items item
where item.id = product.item_id
  and item.unit in ('bó', 'giỏ', 'lẵng', 'bình', 'chậu', 'hộp', 'set', 'cái');

create or replace function public.create_and_make_product(
  p_idempotency_key uuid, p_name text, p_unit text, p_price_per_unit numeric,
  p_image_paths text[], p_output_quantity numeric, p_note text,
  p_inputs jsonb, p_flexible_uses jsonb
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
    or jsonb_typeof(p_flexible_uses) is distinct from 'array' then
    raise exception 'Invalid first batch' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  begin
    v_unit := trim(p_unit)::public.product_unit;
  exception when invalid_text_representation then
    raise exception 'Unsupported product unit' using errcode = '22023', detail = 'INVALID_LINE';
  end;
  if exists (
    select 1 from jsonb_array_elements(p_inputs || p_flexible_uses) line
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
    'note', nullif(trim(p_note), ''), 'inputs', p_inputs, 'flexible', p_flexible_uses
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
  v_run_id := public.make_product(p_idempotency_key, v_product_id, p_output_quantity, p_note, p_inputs, p_flexible_uses);
  update public.production_runs set creation_payload = v_payload where id = v_run_id;
  return v_run_id;
end;
$$;

notify pgrst, 'reload schema';
