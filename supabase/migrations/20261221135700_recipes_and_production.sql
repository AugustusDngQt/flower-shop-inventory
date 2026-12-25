create table if not exists public.product_recipes (
  id uuid primary key default gen_random_uuid(),
  output_product_id uuid not null unique references public.products (id) on delete restrict,
  output_quantity numeric(14, 3) not null default 1 check (output_quantity > 0),
  updated_by uuid not null references auth.users (id) on delete restrict,
  updated_at timestamptz not null default now()
);

create table if not exists public.product_recipe_lines (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.product_recipes (id) on delete cascade,
  input_product_id uuid not null references public.products (id) on delete restrict,
  input_name_snapshot text not null,
  input_unit_snapshot text not null,
  quantity_per_output numeric(14, 3) not null check (quantity_per_output > 0),
  created_at timestamptz not null default now(),
  unique (recipe_id, input_product_id)
);

create table if not exists public.production_runs (
  id uuid primary key default gen_random_uuid(),
  output_product_id uuid not null references public.products (id) on delete restrict,
  output_name_snapshot text not null,
  output_unit_snapshot text not null,
  output_quantity numeric(14, 3) not null check (output_quantity > 0),
  status text not null default 'draft' check (status in ('draft', 'posted')),
  idempotency_key uuid not null unique,
  note text,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  posted_at timestamptz,
  total_cost numeric(16, 2) not null default 0 check (total_cost >= 0),
  unit_cost numeric(14, 4) not null default 0 check (unit_cost >= 0)
);

create table if not exists public.production_run_lines (
  id uuid primary key default gen_random_uuid(),
  production_run_id uuid not null references public.production_runs (id) on delete cascade,
  input_product_id uuid not null references public.products (id) on delete restrict,
  input_name_snapshot text not null,
  input_unit_snapshot text not null,
  quantity_used numeric(14, 3) not null check (quantity_used > 0),
  unit_cost_snapshot numeric(14, 4) not null default 0 check (unit_cost_snapshot >= 0),
  total_cost numeric(16, 2) not null default 0 check (total_cost >= 0)
);

create table if not exists public.production_flexible_uses (
  id uuid primary key default gen_random_uuid(),
  production_run_id uuid not null references public.production_runs (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name_snapshot text not null,
  unit_snapshot text not null,
  quantity_used numeric(14, 3) not null check (quantity_used > 0),
  reason text not null check (nullif(trim(reason), '') is not null),
  unit_cost_snapshot numeric(14, 4) not null default 0 check (unit_cost_snapshot >= 0),
  total_cost numeric(16, 2) not null default 0 check (total_cost >= 0)
);

create index if not exists product_recipe_lines_recipe_idx
  on public.product_recipe_lines (recipe_id);
create index if not exists product_recipe_lines_input_idx
  on public.product_recipe_lines (input_product_id);
create index if not exists production_runs_created_idx
  on public.production_runs (created_at desc, status);
create index if not exists production_runs_output_idx
  on public.production_runs (output_product_id, created_at desc);
create index if not exists production_run_lines_run_idx
  on public.production_run_lines (production_run_id);
create index if not exists production_run_lines_input_idx
  on public.production_run_lines (input_product_id);
create index if not exists production_flexible_uses_run_idx
  on public.production_flexible_uses (production_run_id);
create index if not exists production_flexible_uses_product_idx
  on public.production_flexible_uses (product_id, production_run_id);

comment on table public.product_recipes is 'Current reusable production recipe; runs preserve actual input snapshots';
comment on table public.production_runs is 'Prepared or made-to-order production output';
comment on table public.production_flexible_uses is 'Actual flexible-supply use recorded for a production run';

create or replace function public.save_product_recipe(
  p_output_product_id uuid,
  p_output_quantity numeric,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_recipe_id uuid;
  v_output public.products%rowtype;
  v_line jsonb;
  v_input public.products%rowtype;
  v_input_id uuid;
  v_quantity numeric(14, 3);
begin
  if public.current_app_role() is distinct from 'OWNER' then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if p_output_quantity <= 0 or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Recipe requires a positive output quantity and at least one input' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) = 0 then
    raise exception 'Recipe requires at least one input' using errcode = '22023';
  end if;
  select * into v_output from public.products
  where id = p_output_product_id and is_active and is_producible;
  if not found then
    raise exception 'Active producible output item not found' using errcode = 'P0002';
  end if;

  insert into public.product_recipes (output_product_id, output_quantity, updated_by)
  values (v_output.id, p_output_quantity, auth.uid())
  on conflict (output_product_id) do update
    set output_quantity = excluded.output_quantity,
        updated_by = excluded.updated_by,
        updated_at = now()
  returning id into v_recipe_id;

  delete from public.product_recipe_lines where recipe_id = v_recipe_id;
  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_input_id := (v_line ->> 'product_id')::uuid;
    v_quantity := (v_line ->> 'quantity_per_output')::numeric;
    select * into v_input from public.products
    where id = v_input_id and is_active and usage_mode = 'recipe';
    if not found or v_input.id = v_output.id then
      raise exception 'Recipe input must be an active recipe-controlled item and differ from its output' using errcode = '22023';
    end if;
    if v_quantity <= 0 then
      raise exception 'Recipe input quantity must be positive' using errcode = '22023';
    end if;
    insert into public.product_recipe_lines (
      recipe_id, input_product_id, input_name_snapshot, input_unit_snapshot, quantity_per_output
    ) values (
      v_recipe_id, v_input.id, v_input.name, v_input.unit,
      round(v_quantity / p_output_quantity, 3)
    );
  end loop;

  return v_recipe_id;
end;
$$;

create or replace function public.create_production_run(
  p_idempotency_key uuid,
  p_output_product_id uuid,
  p_output_quantity numeric,
  p_note text,
  p_inputs jsonb,
  p_flexible_uses jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_run_id uuid;
  v_output public.products%rowtype;
  v_line jsonb;
  v_product public.products%rowtype;
  v_product_id uuid;
  v_quantity numeric(14, 3);
  v_reason text;
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  if p_output_quantity <= 0 then
    raise exception 'Output quantity must be positive' using errcode = '22023';
  end if;
  if p_idempotency_key is null then
    raise exception 'Production idempotency key is required' using errcode = '22023';
  end if;
  if jsonb_typeof(p_inputs) is distinct from 'array' or jsonb_typeof(p_flexible_uses) is distinct from 'array' then
    raise exception 'Input and flexible-use rows must be arrays' using errcode = '22023';
  end if;
  if jsonb_array_length(p_inputs) + jsonb_array_length(p_flexible_uses) = 0 then
    raise exception 'Production must consume at least one item' using errcode = '22023';
  end if;
  select * into v_output from public.products
  where id = p_output_product_id and is_active and is_producible;
  if not found then
    raise exception 'Active producible output item not found' using errcode = 'P0002';
  end if;

  insert into public.production_runs (
    idempotency_key, output_product_id, output_name_snapshot, output_unit_snapshot,
    output_quantity, note, created_by
  ) values (
    p_idempotency_key, v_output.id, v_output.name, v_output.unit, p_output_quantity,
    nullif(trim(p_note), ''), auth.uid()
  ) on conflict (idempotency_key) do nothing returning id into v_run_id;
  if v_run_id is null then
    select id into v_run_id from public.production_runs where idempotency_key = p_idempotency_key;
    if v_run_id is null then
      raise exception 'Could not resolve repeated production submission' using errcode = '40001';
    end if;
    return v_run_id;
  end if;

  for v_line in select value from jsonb_array_elements(p_inputs)
  loop
    v_product_id := (v_line ->> 'product_id')::uuid;
    v_quantity := (v_line ->> 'quantity_used')::numeric;
    select * into v_product from public.products
    where id = v_product_id and is_active and usage_mode = 'recipe';
    if not found or v_product.id = v_output.id or v_quantity <= 0 then
      raise exception 'Invalid recipe-controlled production input' using errcode = '22023';
    end if;
    insert into public.production_run_lines (
      production_run_id, input_product_id, input_name_snapshot,
      input_unit_snapshot, quantity_used
    ) values (
      v_run_id, v_product.id, v_product.name, v_product.unit, v_quantity
    );
  end loop;

  for v_line in select value from jsonb_array_elements(p_flexible_uses)
  loop
    v_product_id := (v_line ->> 'product_id')::uuid;
    v_quantity := (v_line ->> 'quantity_used')::numeric;
    v_reason := nullif(trim(coalesce(v_line ->> 'reason', '')), '');
    select * into v_product from public.products
    where id = v_product_id and is_active and usage_mode = 'flexible';
    if not found or v_product.id = v_output.id or v_quantity <= 0 or v_reason is null then
      raise exception 'Flexible use needs an active flexible item, positive quantity, and reason' using errcode = '22023';
    end if;
    insert into public.production_flexible_uses (
      production_run_id, product_id, product_name_snapshot, unit_snapshot,
      quantity_used, reason
    ) values (
      v_run_id, v_product.id, v_product.name, v_product.unit, v_quantity, v_reason
    );
  end loop;

  return v_run_id;
end;
$$;

create or replace function public.post_production_run(p_production_run_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_run public.production_runs%rowtype;
  v_product public.products%rowtype;
  v_line public.production_run_lines%rowtype;
  v_flexible public.production_flexible_uses%rowtype;
  v_total_cost numeric(16, 2) := 0;
  v_line_cost numeric(16, 2);
  v_output_average numeric(14, 4);
  v_output_quantity numeric(14, 3);
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  select * into v_run from public.production_runs
  where id = p_production_run_id for update;
  if not found then
    raise exception 'Production run not found' using errcode = 'P0002';
  end if;
  if v_run.status <> 'draft' then
    return;
  end if;

  for v_line in select * from public.production_run_lines
    where production_run_id = v_run.id order by input_product_id
  loop
    select * into v_product from public.products
    where id = v_line.input_product_id and is_active and usage_mode = 'recipe'
    for update;
    if not found or v_product.quantity < v_line.quantity_used then
      raise exception 'Insufficient recipe-controlled stock for %', v_line.input_name_snapshot using errcode = '23514';
    end if;
    v_line_cost := round(v_line.quantity_used * v_product.cost_per_unit, 2);
    update public.products set quantity = quantity - v_line.quantity_used, updated_at = now()
    where id = v_product.id;
    update public.production_run_lines
    set unit_cost_snapshot = v_product.cost_per_unit, total_cost = v_line_cost
    where id = v_line.id;
    insert into public.inventory_movements (
      product_id, product_name_snapshot, unit_snapshot, movement_type,
      quantity_delta, unit_cost_snapshot, total_cost_snapshot,
      actor_id, reference_type, reference_id
    ) values (
      v_product.id, v_line.input_name_snapshot, v_line.input_unit_snapshot, 'production_input',
      -v_line.quantity_used, v_product.cost_per_unit, v_line_cost,
      auth.uid(), 'production_run', v_run.id
    );
    v_total_cost := v_total_cost + v_line_cost;
  end loop;

  for v_flexible in select * from public.production_flexible_uses
    where production_run_id = v_run.id order by product_id
  loop
    select * into v_product from public.products
    where id = v_flexible.product_id and is_active and usage_mode = 'flexible'
    for update;
    if not found or v_product.quantity < v_flexible.quantity_used then
      raise exception 'Insufficient flexible-supply stock for %', v_flexible.product_name_snapshot using errcode = '23514';
    end if;
    v_line_cost := round(v_flexible.quantity_used * v_product.cost_per_unit, 2);
    update public.products set quantity = quantity - v_flexible.quantity_used, updated_at = now()
    where id = v_product.id;
    update public.production_flexible_uses
    set unit_cost_snapshot = v_product.cost_per_unit, total_cost = v_line_cost
    where id = v_flexible.id;
    insert into public.inventory_movements (
      product_id, product_name_snapshot, unit_snapshot, movement_type,
      quantity_delta, unit_cost_snapshot, total_cost_snapshot,
      actor_id, reason, reference_type, reference_id
    ) values (
      v_product.id, v_flexible.product_name_snapshot, v_flexible.unit_snapshot, 'flexible_use',
      -v_flexible.quantity_used, v_product.cost_per_unit, v_line_cost,
      auth.uid(), v_flexible.reason, 'production_run', v_run.id
    );
    v_total_cost := v_total_cost + v_line_cost;
  end loop;

  v_output_quantity := v_run.output_quantity;
  select * into v_product from public.products
  where id = v_run.output_product_id and is_active and is_producible
  for update;
  if not found then
    raise exception 'Active producible output item not found' using errcode = 'P0002';
  end if;
  if v_product.quantity = 0 then
    v_output_average := v_total_cost / v_output_quantity;
  else
    v_output_average := (
      (v_product.quantity * v_product.cost_per_unit) + v_total_cost
    ) / (v_product.quantity + v_output_quantity);
  end if;
  update public.products
  set quantity = quantity + v_output_quantity,
      cost_per_unit = v_output_average,
      updated_at = now()
  where id = v_product.id;
  insert into public.inventory_movements (
    product_id, product_name_snapshot, unit_snapshot, movement_type,
    quantity_delta, unit_cost_snapshot, total_cost_snapshot,
    actor_id, reference_type, reference_id
  ) values (
    v_product.id, v_run.output_name_snapshot, v_run.output_unit_snapshot, 'production_output',
    v_output_quantity, round(v_total_cost / v_output_quantity, 4), v_total_cost,
    auth.uid(), 'production_run', v_run.id
  );
  update public.production_runs
  set status = 'posted', posted_at = now(), total_cost = v_total_cost,
      unit_cost = round(v_total_cost / v_output_quantity, 4)
  where id = v_run.id;
end;
$$;

create or replace function public.make_product(
  p_idempotency_key uuid,
  p_output_product_id uuid,
  p_output_quantity numeric,
  p_note text,
  p_inputs jsonb,
  p_flexible_uses jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_run_id uuid;
begin
  v_run_id := public.create_production_run(
    p_idempotency_key, p_output_product_id, p_output_quantity, p_note, p_inputs, p_flexible_uses
  );
  perform public.post_production_run(v_run_id);
  return v_run_id;
end;
$$;

alter table public.product_recipes enable row level security;
alter table public.product_recipe_lines enable row level security;
alter table public.production_runs enable row level security;
alter table public.production_run_lines enable row level security;
alter table public.production_flexible_uses enable row level security;

create policy staff_read_product_recipes on public.product_recipes
  for select to authenticated using (public.is_active_staff());
create policy staff_read_product_recipe_lines on public.product_recipe_lines
  for select to authenticated using (public.is_active_staff());
create policy staff_read_production_runs on public.production_runs
  for select to authenticated using (public.is_active_staff());
create policy staff_read_production_run_lines on public.production_run_lines
  for select to authenticated using (public.is_active_staff());
create policy staff_read_production_flexible_uses on public.production_flexible_uses
  for select to authenticated using (public.is_active_staff());

revoke all on public.product_recipes, public.product_recipe_lines, public.production_runs,
  public.production_run_lines, public.production_flexible_uses from anon, authenticated;
grant select on public.product_recipes, public.product_recipe_lines, public.production_runs,
  public.production_run_lines, public.production_flexible_uses to authenticated;

revoke all on function public.save_product_recipe(uuid, numeric, jsonb) from public, anon;
revoke all on function public.create_production_run(uuid, uuid, numeric, text, jsonb, jsonb) from public, anon;
revoke all on function public.post_production_run(uuid) from public, anon;
revoke all on function public.make_product(uuid, uuid, numeric, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_product_recipe(uuid, numeric, jsonb) to authenticated;
grant execute on function public.create_production_run(uuid, uuid, numeric, text, jsonb, jsonb) to authenticated;
grant execute on function public.post_production_run(uuid) to authenticated;
grant execute on function public.make_product(uuid, uuid, numeric, text, jsonb, jsonb) to authenticated;
