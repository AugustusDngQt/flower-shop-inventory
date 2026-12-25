create or replace function public.receive_goods_with_new_items(
  p_idempotency_key uuid,
  p_supplier_name text,
  p_received_at timestamptz,
  p_note text,
  p_lines jsonb,
  p_image_paths text[]
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_existing_id uuid;
  v_receipt_id uuid;
  v_line jsonb;
  v_new_item jsonb;
  v_product_id uuid;
  v_product_id_text text;
  v_name text;
  v_unit text;
  v_usage_mode text;
  v_threshold numeric(10, 3);
  v_lines jsonb := '[]'::jsonb;
  v_paths text[] := coalesce(p_image_paths, '{}');
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  if p_idempotency_key is null or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Receipt idempotency key and at least one line are required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) = 0 then
    raise exception 'Receipt idempotency key and at least one line are required' using errcode = '22023';
  end if;
  if cardinality(v_paths) > 12
    or exists (
      select 1
      from unnest(v_paths) as images(path)
      where path is null
        or (path !~ '^receipts/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.](jpg|png|webp)$'
          and path !~ '^receipts/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}-[a-zA-Z0-9._-]{1,80}$')
    ) then
    raise exception 'Invalid receipt image paths' using errcode = '22023';
  end if;

  -- Serialize repeated submissions with the same key before creating any products.
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select id into v_existing_id
  from public.purchase_receipts
  where idempotency_key = p_idempotency_key;
  if v_existing_id is not null then
    return v_existing_id;
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_new_item := v_line -> 'new_item';
    v_product_id_text := nullif(trim(coalesce(v_line ->> 'product_id', '')), '');
    if jsonb_typeof(v_new_item) = 'object' then
      if v_product_id_text is not null then
        raise exception 'Receipt line cannot select and create an item at the same time' using errcode = '22023';
      end if;

      v_name := nullif(trim(coalesce(v_new_item ->> 'name', '')), '');
      v_unit := nullif(trim(coalesce(v_new_item ->> 'unit', '')), '');
      v_usage_mode := nullif(trim(coalesce(v_new_item ->> 'usage_mode', '')), '');
      v_threshold := coalesce((v_new_item ->> 'low_stock_threshold')::numeric, -1);
      if v_name is null or v_unit is null or v_usage_mode is null
        or v_usage_mode not in ('recipe', 'flexible') or v_threshold < 0 then
        raise exception 'New receipt item needs a name, stock unit, valid usage mode, and nonnegative threshold' using errcode = '22023';
      end if;

      insert into public.products (
        sku, name, category, unit, quantity, low_stock_threshold, cost_per_unit,
        price_per_unit, notes, usage_mode, is_sellable, is_producible, is_active, image_paths
      ) values (
        nullif(trim(coalesce(v_new_item ->> 'sku', '')), ''),
        v_name,
        coalesce(nullif(trim(coalesce(v_new_item ->> 'category', '')), ''), 'other'),
        v_unit,
        0,
        v_threshold,
        0,
        0,
        nullif(trim(coalesce(v_new_item ->> 'notes', '')), ''),
        v_usage_mode,
        false,
        false,
        true,
        '{}'
      ) returning id into v_product_id;
    else
      if v_product_id_text is null then
        raise exception 'Receipt line must select an item or provide new item details' using errcode = '22023';
      end if;
      v_product_id := v_product_id_text::uuid;
    end if;

    v_lines := v_lines || jsonb_build_array(
      (v_line - 'new_item') || jsonb_build_object('product_id', v_product_id)
    );
  end loop;

  v_receipt_id := public.receive_goods_with_images(
    p_idempotency_key,
    p_supplier_name,
    p_received_at,
    p_note,
    v_lines,
    v_paths
  );
  return v_receipt_id;
end;
$$;

revoke all on function public.receive_goods_with_new_items(uuid, text, timestamptz, text, jsonb, text[]) from public, anon;
grant execute on function public.receive_goods_with_new_items(uuid, text, timestamptz, text, jsonb, text[]) to authenticated;
