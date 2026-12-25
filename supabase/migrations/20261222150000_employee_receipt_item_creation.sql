create or replace function public.create_receipt_inventory_item(
  p_sku text,
  p_name text,
  p_category text,
  p_unit text,
  p_usage_mode text,
  p_low_stock_threshold numeric,
  p_notes text,
  p_image_paths text[]
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
  v_paths text[] := coalesce(p_image_paths, '{}');
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  if nullif(trim(p_name), '') is null or nullif(trim(p_unit), '') is null then
    raise exception 'Item name and stock unit are required' using errcode = '22023';
  end if;
  if p_usage_mode is null or p_usage_mode not in ('recipe', 'flexible') then
    raise exception 'Invalid item usage mode' using errcode = '22023';
  end if;
  if coalesce(p_low_stock_threshold, -1) < 0 then
    raise exception 'Low-stock threshold cannot be negative' using errcode = '22023';
  end if;
  if cardinality(v_paths) = 0 or cardinality(v_paths) > 12
    or exists (
      select 1
      from unnest(v_paths) as images(path)
      where path is null
        or (path !~ '^catalog/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.](jpg|png|webp)$'
          and path !~ '^catalog/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}-[a-zA-Z0-9._-]{1,80}$')
    )
    or cardinality(v_paths) <> (
      select count(*) from (select distinct path from unnest(v_paths) as images(path)) as unique_paths
    ) then
    raise exception 'One to twelve unique catalog images are required' using errcode = '22023';
  end if;

  insert into public.products (
    sku,
    name,
    category,
    unit,
    quantity,
    low_stock_threshold,
    cost_per_unit,
    price_per_unit,
    notes,
    usage_mode,
    is_sellable,
    is_producible,
    is_active,
    image_paths
  ) values (
    nullif(trim(p_sku), ''),
    trim(p_name),
    coalesce(nullif(trim(p_category), ''), 'other'),
    trim(p_unit),
    0,
    p_low_stock_threshold,
    0,
    0,
    nullif(trim(p_notes), ''),
    p_usage_mode,
    false,
    false,
    true,
    v_paths
  ) returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.create_receipt_inventory_item(text, text, text, text, text, numeric, text, text[]) from public, anon;
grant execute on function public.create_receipt_inventory_item(text, text, text, text, text, numeric, text, text[]) to authenticated;
