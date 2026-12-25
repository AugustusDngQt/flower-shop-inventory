-- Allow any active staff role to manage product photos without granting catalog edit access.
create or replace function public.set_product_images(
  p_product_id uuid,
  p_image_paths text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_paths text[] := coalesce(p_image_paths, '{}');
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  if p_product_id is null then
    raise exception 'Product id is required' using errcode = '22023';
  end if;
  if cardinality(v_paths) < 1 or cardinality(v_paths) > 12
    or exists (
      select 1 from unnest(v_paths) as path
      where path is null or path !~ '^catalog/[A-Za-z0-9._-]{1,128}$'
    ) then
    raise exception 'One to twelve valid catalog image paths are required' using errcode = '22023';
  end if;

  update public.products
  set image_paths = v_paths,
      updated_at = now()
  where id = p_product_id and is_active = true;

  if not found then
    raise exception 'Active item not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.set_product_images(uuid, text[]) from public, anon;
grant execute on function public.set_product_images(uuid, text[]) to authenticated;
