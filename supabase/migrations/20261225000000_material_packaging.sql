-- Packaging is an explicit property of a flexible material, independent of its category.
alter table public.materials add column is_packaging boolean not null default false;

alter table public.materials add constraint materials_packaging_flexible_check
  check (not is_packaging or usage_mode = 'flexible');

-- Existing stock is not packaging unless explicitly identified by the shop.
update public.materials material
set usage_mode = 'flexible', is_packaging = true
from public.inventory_items item
where item.id = material.item_id and lower(trim(item.name)) = lower('Túi đựng hoa Size M');

create or replace function public.save_material(
  p_id uuid, p_sku text, p_name text, p_category text, p_unit text,
  p_low_stock_threshold numeric, p_notes text, p_image_paths text[], p_usage_mode text, p_is_packaging boolean
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_id uuid;
  v_paths text[] := coalesce(p_image_paths, '{}');
begin
  if public.current_app_role() is distinct from 'OWNER' then raise exception 'Owner role required' using errcode = '42501'; end if;
  if nullif(trim(p_name), '') is null or nullif(trim(p_unit), '') is null
    or coalesce(p_low_stock_threshold, -1) < 0 or p_usage_mode not in ('recipe', 'flexible')
    or p_is_packaging is null or (p_is_packaging and p_usage_mode <> 'flexible') then
    raise exception 'Invalid material fields' using errcode = '22023';
  end if;
  if cardinality(v_paths) > 12 or exists (
    select 1 from unnest(v_paths) path where path is null or path !~ '^catalog/[A-Za-z0-9._-]{1,128}$'
  ) or cardinality(v_paths) <> (select count(distinct path) from unnest(v_paths) path) then
    raise exception 'Invalid catalog image paths' using errcode = '22023';
  end if;
  if p_id is null then
    v_id := gen_random_uuid();
    insert into public.inventory_items (id, kind, sku, name, category, unit, low_stock_threshold, notes, image_paths)
    values (v_id, 'material', nullif(upper(trim(p_sku)), ''), trim(p_name), coalesce(nullif(trim(p_category), ''), 'other'), trim(p_unit), p_low_stock_threshold, nullif(trim(p_notes), ''), v_paths);
    insert into public.materials (item_id, usage_mode, is_packaging) values (v_id, p_usage_mode, p_is_packaging);
    insert into public.stock_balances (item_id) values (v_id);
  else
    select item.id into v_id from public.inventory_items item join public.materials material on material.item_id = item.id
    where item.id = p_id and item.is_active for update;
    if v_id is null then raise exception 'Active material not found' using errcode = 'P0002'; end if;
    update public.inventory_items set sku = nullif(upper(trim(p_sku)), ''), name = trim(p_name),
      category = coalesce(nullif(trim(p_category), ''), 'other'), unit = trim(p_unit),
      low_stock_threshold = p_low_stock_threshold, notes = nullif(trim(p_notes), ''), image_paths = v_paths, updated_at = now()
    where id = v_id;
    update public.materials set usage_mode = p_usage_mode, is_packaging = p_is_packaging where item_id = v_id;
  end if;
  return v_id;
end;
$$;

revoke all on function public.save_material(uuid, text, text, text, text, numeric, text, text[], text, boolean) from public, anon;
grant execute on function public.save_material(uuid, text, text, text, text, numeric, text, text[], text, boolean) to authenticated;
