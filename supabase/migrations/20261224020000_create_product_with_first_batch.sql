-- Create the catalog product and its first batch in one transaction.
-- A replay must match the original request and must never create another product.
alter table public.production_runs add column if not exists creation_payload jsonb;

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
begin
  if public.current_app_role() is distinct from 'OWNER' then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if p_idempotency_key is null or p_output_quantity is null or p_output_quantity < 0.001
    or p_output_quantity::text in ('NaN', 'Infinity', '-Infinity')
    or p_price_per_unit is null or p_price_per_unit::text in ('NaN', 'Infinity', '-Infinity')
    or jsonb_typeof(p_inputs) is distinct from 'array'
    or jsonb_typeof(p_flexible_uses) is distinct from 'array' then
    raise exception 'Invalid first batch' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_inputs || p_flexible_uses) line
    where coalesce((line->>'quantity_used')::numeric, 0) < 0.001
      or (line->>'quantity_used') in ('NaN', 'Infinity', '-Infinity')
  ) then
    raise exception 'Invalid material quantity' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  v_payload := jsonb_build_object(
    'name', trim(p_name), 'unit', trim(p_unit), 'price', p_price_per_unit,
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
  v_product_id := public.save_product(null, null, p_name, 'Thành phẩm', p_unit, 0, null, p_image_paths, p_price_per_unit, true);
  v_run_id := public.make_product(p_idempotency_key, v_product_id, p_output_quantity, p_note, p_inputs, p_flexible_uses);
  update public.production_runs set creation_payload = v_payload where id = v_run_id;
  return v_run_id;
end;
$$;

revoke all on function public.create_and_make_product(uuid, text, text, numeric, text[], numeric, text, jsonb, jsonb) from public, anon;
grant execute on function public.create_and_make_product(uuid, text, text, numeric, text[], numeric, text, jsonb, jsonb) to authenticated;
notify pgrst, 'reload schema';
