create table if not exists public.manual_supply_uses (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name_snapshot text not null,
  unit_snapshot text not null,
  quantity_used numeric(14, 3) not null check (quantity_used > 0),
  reason text not null check (nullif(trim(reason), '') is not null),
  unit_cost_snapshot numeric(14, 4) not null check (unit_cost_snapshot >= 0),
  total_cost numeric(16, 2) not null check (total_cost >= 0),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name_snapshot text not null,
  unit_snapshot text not null,
  quantity_delta numeric(14, 3) not null check (quantity_delta <> 0),
  unit_cost_snapshot numeric(14, 4) not null check (unit_cost_snapshot >= 0),
  total_cost numeric(16, 2) not null check (total_cost >= 0),
  reason text not null check (nullif(trim(reason), '') is not null),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists manual_supply_uses_product_created_idx
  on public.manual_supply_uses (product_id, created_at desc);
create index if not exists manual_supply_uses_actor_created_idx
  on public.manual_supply_uses (created_by, created_at desc);
create index if not exists stock_adjustments_product_created_idx
  on public.stock_adjustments (product_id, created_at desc);

comment on table public.manual_supply_uses is
  'Flexible-supply consumption that is not part of a production run or sale';
comment on table public.stock_adjustments is
  'Owner-posted waste and stock-count corrections with reason and cost snapshot';

create or replace function public.post_manual_supply_use(
  p_idempotency_key uuid,
  p_product_id uuid,
  p_quantity numeric,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_product public.products%rowtype;
  v_use_id uuid;
  v_total_cost numeric(16, 2);
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  if p_quantity <= 0 or nullif(trim(p_reason), '') is null then
    raise exception 'A positive quantity and reason are required' using errcode = '22023';
  end if;
  if p_idempotency_key is null then
    raise exception 'Supply-use idempotency key is required' using errcode = '22023';
  end if;
  select id into v_use_id from public.manual_supply_uses where idempotency_key = p_idempotency_key;
  if v_use_id is not null then
    return v_use_id;
  end if;

  select * into v_product from public.products
  where id = p_product_id and is_active and usage_mode = 'flexible'
  for update;
  if not found then
    raise exception 'Active flexible supply not found' using errcode = 'P0002';
  end if;
  if v_product.quantity < p_quantity then
    raise exception 'Insufficient stock for %', v_product.name using errcode = '23514';
  end if;
  v_total_cost := round(p_quantity * v_product.cost_per_unit, 2);
  insert into public.manual_supply_uses (
    idempotency_key, product_id, product_name_snapshot, unit_snapshot, quantity_used,
    reason, unit_cost_snapshot, total_cost, created_by
  ) values (
    p_idempotency_key, v_product.id, v_product.name, v_product.unit, p_quantity,
    trim(p_reason), v_product.cost_per_unit, v_total_cost, auth.uid()
  ) on conflict (idempotency_key) do nothing returning id into v_use_id;
  if v_use_id is null then
    select id into v_use_id from public.manual_supply_uses where idempotency_key = p_idempotency_key;
    if v_use_id is null then
      raise exception 'Could not resolve repeated supply-use submission' using errcode = '40001';
    end if;
    return v_use_id;
  end if;
  update public.products set quantity = quantity - p_quantity, updated_at = now()
  where id = v_product.id;
  insert into public.inventory_movements (
    product_id, product_name_snapshot, unit_snapshot, movement_type,
    quantity_delta, unit_cost_snapshot, total_cost_snapshot,
    actor_id, reason, reference_type, reference_id
  ) values (
    v_product.id, v_product.name, v_product.unit, 'flexible_use',
    -p_quantity, v_product.cost_per_unit, v_total_cost,
    auth.uid(), trim(p_reason), 'manual_supply_use', v_use_id
  );
  return v_use_id;
end;
$$;

create or replace function public.post_stock_adjustment(
  p_idempotency_key uuid,
  p_product_id uuid,
  p_quantity_delta numeric,
  p_reason text,
  p_incoming_unit_cost numeric
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_product public.products%rowtype;
  v_adjustment_id uuid;
  v_unit_cost numeric(14, 4);
  v_total_cost numeric(16, 2);
  v_new_quantity numeric(14, 3);
  v_new_average numeric(14, 4);
  v_movement_type text;
begin
  if public.current_app_role() is distinct from 'OWNER' then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if p_quantity_delta = 0 or nullif(trim(p_reason), '') is null then
    raise exception 'A non-zero quantity and reason are required' using errcode = '22023';
  end if;
  if p_idempotency_key is null then
    raise exception 'Stock-adjustment idempotency key is required' using errcode = '22023';
  end if;
  select id into v_adjustment_id from public.stock_adjustments where idempotency_key = p_idempotency_key;
  if v_adjustment_id is not null then
    return v_adjustment_id;
  end if;
  if p_incoming_unit_cost is not null and p_incoming_unit_cost < 0 then
    raise exception 'Incoming unit cost cannot be negative' using errcode = '22023';
  end if;

  select * into v_product from public.products where id = p_product_id and is_active for update;
  if not found then
    raise exception 'Active item not found' using errcode = 'P0002';
  end if;
  v_new_quantity := v_product.quantity + p_quantity_delta;
  if v_new_quantity < 0 then
    raise exception 'Stock adjustment cannot make quantity negative' using errcode = '23514';
  end if;

  if p_quantity_delta > 0 then
    if p_incoming_unit_cost is null then
      raise exception 'Incoming unit cost is required for positive corrections' using errcode = '22023';
    end if;
    if v_product.quantity = 0 then
      v_new_average := p_incoming_unit_cost;
    else
      v_new_average := (
        (v_product.quantity * v_product.cost_per_unit)
        + (p_quantity_delta * p_incoming_unit_cost)
      ) / v_new_quantity;
    end if;
    v_unit_cost := p_incoming_unit_cost;
    v_movement_type := 'correction';
  else
    v_unit_cost := v_product.cost_per_unit;
    v_new_average := v_product.cost_per_unit;
    v_movement_type := 'waste';
  end if;
  v_total_cost := round(abs(p_quantity_delta) * v_unit_cost, 2);

  insert into public.stock_adjustments (
    idempotency_key, product_id, product_name_snapshot, unit_snapshot, quantity_delta,
    unit_cost_snapshot, total_cost, reason, created_by
  ) values (
    p_idempotency_key, v_product.id, v_product.name, v_product.unit, p_quantity_delta,
    v_unit_cost, v_total_cost, trim(p_reason), auth.uid()
  ) on conflict (idempotency_key) do nothing returning id into v_adjustment_id;
  if v_adjustment_id is null then
    select id into v_adjustment_id from public.stock_adjustments where idempotency_key = p_idempotency_key;
    if v_adjustment_id is null then
      raise exception 'Could not resolve repeated stock-adjustment submission' using errcode = '40001';
    end if;
    return v_adjustment_id;
  end if;
  update public.products
  set quantity = v_new_quantity, cost_per_unit = v_new_average, updated_at = now()
  where id = v_product.id;
  insert into public.inventory_movements (
    product_id, product_name_snapshot, unit_snapshot, movement_type,
    quantity_delta, unit_cost_snapshot, total_cost_snapshot,
    actor_id, reason, reference_type, reference_id
  ) values (
    v_product.id, v_product.name, v_product.unit, v_movement_type,
    p_quantity_delta, v_unit_cost, v_total_cost,
    auth.uid(), trim(p_reason), 'stock_adjustment', v_adjustment_id
  );
  return v_adjustment_id;
end;
$$;

alter table public.manual_supply_uses enable row level security;
alter table public.stock_adjustments enable row level security;
create policy staff_read_manual_supply_uses on public.manual_supply_uses
  for select to authenticated using (public.is_active_staff());
create policy staff_read_stock_adjustments on public.stock_adjustments
  for select to authenticated using (public.is_active_staff());

revoke all on public.manual_supply_uses, public.stock_adjustments from anon, authenticated;
grant select on public.manual_supply_uses, public.stock_adjustments to authenticated;
revoke all on function public.post_manual_supply_use(uuid, uuid, numeric, text) from public, anon;
revoke all on function public.post_stock_adjustment(uuid, uuid, numeric, text, numeric) from public, anon;
grant execute on function public.post_manual_supply_use(uuid, uuid, numeric, text) to authenticated;
grant execute on function public.post_stock_adjustment(uuid, uuid, numeric, text, numeric) to authenticated;
