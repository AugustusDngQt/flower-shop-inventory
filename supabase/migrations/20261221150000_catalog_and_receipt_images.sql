-- Keep only private object keys in Postgres; image bytes live in Cloudflare R2.
alter table public.products
  add column if not exists image_paths text[] not null default '{}';

alter table public.purchase_receipts
  add column if not exists image_paths text[] not null default '{}';

create or replace function public.save_inventory_item_with_images(
  p_id uuid,
  p_sku text,
  p_name text,
  p_category text,
  p_unit text,
  p_usage_mode text,
  p_is_sellable boolean,
  p_is_producible boolean,
  p_low_stock_threshold numeric,
  p_price_per_unit numeric,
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
  if public.current_app_role() is distinct from 'OWNER' then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if cardinality(v_paths) = 0 or cardinality(v_paths) > 12
    or exists (
      select 1
      from unnest(v_paths) as images(path)
      where path is null
        or (path !~ '^catalog/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.](jpg|png|webp)$'
          and path !~ '^catalog/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}-[a-zA-Z0-9._-]{1,80}$')
    ) then
    raise exception 'One to twelve catalog images are required' using errcode = '22023';
  end if;

  v_id := public.save_inventory_item(
    p_id, p_sku, p_name, p_category, p_unit, p_usage_mode,
    p_is_sellable, p_is_producible, p_low_stock_threshold, p_price_per_unit, p_notes
  );
  update public.products set image_paths = v_paths where id = v_id;
  return v_id;
end;
$$;

create or replace function public.receive_goods_with_images(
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
  v_id uuid;
  v_paths text[] := coalesce(p_image_paths, '{}');
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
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
  v_id := public.receive_goods(p_idempotency_key, p_supplier_name, p_received_at, p_note, p_lines);
  update public.purchase_receipts set image_paths = v_paths where id = v_id;
  return v_id;
end;
$$;

revoke all on function public.save_inventory_item_with_images(uuid, text, text, text, text, text, boolean, boolean, numeric, numeric, text, text[]) from public, anon;
revoke all on function public.receive_goods_with_images(uuid, text, timestamptz, text, jsonb, text[]) from public, anon;
grant execute on function public.save_inventory_item_with_images(uuid, text, text, text, text, text, boolean, boolean, numeric, numeric, text, text[]) to authenticated;
grant execute on function public.receive_goods_with_images(uuid, text, timestamptz, text, jsonb, text[]) to authenticated;
