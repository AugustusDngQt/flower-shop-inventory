create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  sold_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft', 'posted')),
  idempotency_key uuid not null unique,
  note text,
  created_by uuid not null references auth.users (id) on delete restrict,
  production_run_id uuid references public.production_runs (id) on delete restrict,
  created_at timestamptz not null default now(),
  posted_at timestamptz,
  subtotal numeric(16, 2) not null default 0 check (subtotal >= 0),
  discount_amount numeric(16, 2) not null default 0 check (discount_amount >= 0),
  total_amount numeric(16, 2) not null default 0 check (total_amount >= 0),
  total_cost numeric(16, 2) not null default 0 check (total_cost >= 0),
  gross_profit numeric(16, 2) not null default 0
);

create table if not exists public.sale_lines (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name_snapshot text not null,
  unit_snapshot text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  subtotal numeric(16, 2) not null check (subtotal >= 0),
  allocated_discount numeric(16, 2) not null default 0 check (allocated_discount >= 0),
  revenue numeric(16, 2) not null default 0 check (revenue >= 0),
  unit_cost_snapshot numeric(14, 4) not null default 0 check (unit_cost_snapshot >= 0),
  total_cost numeric(16, 2) not null default 0 check (total_cost >= 0),
  gross_profit numeric(16, 2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.sale_flexible_uses (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name_snapshot text not null,
  unit_snapshot text not null,
  quantity_used numeric(14, 3) not null check (quantity_used > 0),
  reason text not null check (nullif(trim(reason), '') is not null),
  unit_cost_snapshot numeric(14, 4) not null default 0 check (unit_cost_snapshot >= 0),
  total_cost numeric(16, 2) not null default 0 check (total_cost >= 0)
);

create index if not exists sales_sold_status_idx
  on public.sales (sold_at desc, status);
create index if not exists sales_created_by_idx
  on public.sales (created_by, sold_at desc);
create index if not exists sales_production_run_idx
  on public.sales (production_run_id)
  where production_run_id is not null;
create index if not exists sale_lines_sale_idx
  on public.sale_lines (sale_id);
create index if not exists sale_lines_product_idx
  on public.sale_lines (product_id, sale_id);
create index if not exists sale_flexible_uses_sale_idx
  on public.sale_flexible_uses (sale_id);
create index if not exists sale_flexible_uses_product_idx
  on public.sale_flexible_uses (product_id, sale_id);

comment on table public.sales is 'Posted internal counter sales; no customer account is required';
comment on table public.sale_lines is 'Sale price and cost snapshots used for historical profit';

create or replace function public.create_sale(
  p_idempotency_key uuid,
  p_sold_at timestamptz,
  p_note text,
  p_discount_amount numeric,
  p_lines jsonb,
  p_flexible_uses jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_sale_id uuid;
  v_line jsonb;
  v_flexible jsonb;
  v_product public.products%rowtype;
  v_product_id uuid;
  v_quantity numeric(14, 3);
  v_price numeric(14, 2);
  v_reason text;
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Sale lines must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one sale line is required' using errcode = '22023';
  end if;
  if jsonb_typeof(p_flexible_uses) is distinct from 'array' or coalesce(p_discount_amount, -1) < 0 then
    raise exception 'Invalid sale details' using errcode = '22023';
  end if;
  if p_idempotency_key is null then
    raise exception 'Sale idempotency key is required' using errcode = '22023';
  end if;

  insert into public.sales (idempotency_key, sold_at, note, created_by, discount_amount)
  values (p_idempotency_key, coalesce(p_sold_at, now()), nullif(trim(p_note), ''), auth.uid(), p_discount_amount)
  on conflict (idempotency_key) do nothing
  returning id into v_sale_id;
  if v_sale_id is null then
    select id into v_sale_id from public.sales where idempotency_key = p_idempotency_key;
    if v_sale_id is null then
      raise exception 'Could not resolve repeated sale submission' using errcode = '40001';
    end if;
    return v_sale_id;
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_product_id := (v_line ->> 'product_id')::uuid;
    v_quantity := (v_line ->> 'quantity')::numeric;
    v_price := (v_line ->> 'unit_price')::numeric;
    select * into v_product from public.products
    where id = v_product_id and is_active and is_sellable;
    if not found or v_quantity <= 0 or v_price < 0 then
      raise exception 'Invalid sale item, quantity, or price' using errcode = '22023';
    end if;
    insert into public.sale_lines (
      sale_id, product_id, product_name_snapshot, unit_snapshot,
      quantity, unit_price, subtotal
    ) values (
      v_sale_id, v_product.id, v_product.name, v_product.unit,
      v_quantity, v_price, round(v_quantity * v_price, 2)
    );
  end loop;

  for v_flexible in select value from jsonb_array_elements(p_flexible_uses)
  loop
    v_product_id := (v_flexible ->> 'product_id')::uuid;
    v_quantity := (v_flexible ->> 'quantity_used')::numeric;
    v_reason := nullif(trim(coalesce(v_flexible ->> 'reason', '')), '');
    select * into v_product from public.products
    where id = v_product_id and is_active and usage_mode = 'flexible';
    if not found or v_quantity <= 0 or v_reason is null then
      raise exception 'Flexible use needs an active flexible item, positive quantity, and reason' using errcode = '22023';
    end if;
    insert into public.sale_flexible_uses (
      sale_id, product_id, product_name_snapshot, unit_snapshot, quantity_used, reason
    ) values (
      v_sale_id, v_product.id, v_product.name, v_product.unit, v_quantity, v_reason
    );
  end loop;

  return v_sale_id;
end;
$$;

create or replace function public.post_sale(p_sale_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_sale public.sales%rowtype;
  v_line public.sale_lines%rowtype;
  v_flexible public.sale_flexible_uses%rowtype;
  v_product public.products%rowtype;
  v_subtotal numeric(16, 2);
  v_discount numeric(16, 2);
  v_allocated_discount numeric(16, 2);
  v_revenue numeric(16, 2);
  v_total_cost numeric(16, 2) := 0;
  v_flexible_cost numeric(16, 2) := 0;
  v_line_cost numeric(16, 2);
  v_line_count integer;
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Sale not found' using errcode = 'P0002';
  end if;
  if v_sale.status <> 'draft' then
    return;
  end if;

  select coalesce(sum(subtotal), 0), count(*)
  into v_subtotal, v_line_count
  from public.sale_lines where sale_id = v_sale.id;
  if v_line_count = 0 or v_sale.discount_amount > v_subtotal then
    raise exception 'Sale requires lines and discount cannot exceed subtotal' using errcode = '22023';
  end if;
  v_discount := v_sale.discount_amount;

  with line_shares as (
    select id, subtotal,
      case when v_subtotal = 0 then 0::numeric
        else floor((v_discount * subtotal / v_subtotal) * 100) / 100 end as base_discount,
      case when v_subtotal = 0 then 0::numeric
        else ((v_discount * subtotal / v_subtotal) * 100)
          - floor((v_discount * subtotal / v_subtotal) * 100) end as fractional_cent
    from public.sale_lines
    where sale_id = v_sale.id
  ), ranked_shares as (
    select id, base_discount, fractional_cent,
      row_number() over (order by fractional_cent desc, subtotal desc, id) as remainder_rank,
      round(v_discount - sum(base_discount) over (), 2) * 100 as remaining_cents
    from line_shares
  )
  update public.sale_lines as line
  set allocated_discount = ranked.base_discount
      + case when ranked.remainder_rank <= ranked.remaining_cents then 0.01 else 0 end
  from ranked_shares as ranked
  where line.id = ranked.id;

  for v_line in select * from public.sale_lines
    where sale_id = v_sale.id order by id
  loop
    select * into v_product from public.products
    where id = v_line.product_id and is_active and is_sellable
    for update;
    if not found or v_product.quantity < v_line.quantity then
      raise exception 'Insufficient stock for %', v_line.product_name_snapshot using errcode = '23514';
    end if;

    v_allocated_discount := v_line.allocated_discount;
    v_revenue := v_line.subtotal - v_allocated_discount;
    v_line_cost := round(v_line.quantity * v_product.cost_per_unit, 2);

    update public.products set quantity = quantity - v_line.quantity, updated_at = now()
    where id = v_product.id;
    update public.sale_lines
    set allocated_discount = v_allocated_discount,
        revenue = v_revenue,
        unit_cost_snapshot = v_product.cost_per_unit,
        total_cost = v_line_cost,
        gross_profit = v_revenue - v_line_cost
    where id = v_line.id;
    insert into public.inventory_movements (
      product_id, product_name_snapshot, unit_snapshot, movement_type,
      quantity_delta, unit_cost_snapshot, total_cost_snapshot,
      actor_id, reference_type, reference_id
    ) values (
      v_product.id, v_line.product_name_snapshot, v_line.unit_snapshot, 'sale',
      -v_line.quantity, v_product.cost_per_unit, v_line_cost,
      auth.uid(), 'sale', v_sale.id
    );
    v_total_cost := v_total_cost + v_line_cost;
  end loop;

  for v_flexible in select * from public.sale_flexible_uses
    where sale_id = v_sale.id order by product_id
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
    update public.sale_flexible_uses
    set unit_cost_snapshot = v_product.cost_per_unit, total_cost = v_line_cost
    where id = v_flexible.id;
    insert into public.inventory_movements (
      product_id, product_name_snapshot, unit_snapshot, movement_type,
      quantity_delta, unit_cost_snapshot, total_cost_snapshot,
      actor_id, reason, reference_type, reference_id
    ) values (
      v_product.id, v_flexible.product_name_snapshot, v_flexible.unit_snapshot, 'flexible_use',
      -v_flexible.quantity_used, v_product.cost_per_unit, v_line_cost,
      auth.uid(), v_flexible.reason, 'sale', v_sale.id
    );
    v_flexible_cost := v_flexible_cost + v_line_cost;
  end loop;

  update public.sales
  set status = 'posted', posted_at = now(), subtotal = v_subtotal,
      total_amount = v_subtotal - v_discount,
      total_cost = v_total_cost + v_flexible_cost,
      gross_profit = (v_subtotal - v_discount) - v_total_cost - v_flexible_cost
  where id = v_sale.id;
end;
$$;

create or replace function public.complete_sale(
  p_idempotency_key uuid,
  p_sold_at timestamptz,
  p_note text,
  p_discount_amount numeric,
  p_lines jsonb,
  p_flexible_uses jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_sale_id uuid;
begin
  v_sale_id := public.create_sale(p_idempotency_key, p_sold_at, p_note, p_discount_amount, p_lines, p_flexible_uses);
  perform public.post_sale(v_sale_id);
  return v_sale_id;
end;
$$;

create or replace function public.make_and_sell_product(
  p_idempotency_key uuid,
  p_output_product_id uuid,
  p_quantity numeric,
  p_unit_price numeric,
  p_discount_amount numeric,
  p_note text,
  p_production_inputs jsonb,
  p_production_flexible_uses jsonb,
  p_sale_flexible_uses jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_production_run_id uuid;
  v_sale_id uuid;
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  v_production_run_id := public.create_production_run(
    p_idempotency_key, p_output_product_id, p_quantity, p_note, p_production_inputs, p_production_flexible_uses
  );
  perform public.post_production_run(v_production_run_id);
  v_sale_id := public.create_sale(
    p_idempotency_key, now(), p_note, p_discount_amount,
    jsonb_build_array(jsonb_build_object(
      'product_id', p_output_product_id,
      'quantity', p_quantity,
      'unit_price', p_unit_price
    )),
    p_sale_flexible_uses
  );
  update public.sales set production_run_id = v_production_run_id where id = v_sale_id;
  perform public.post_sale(v_sale_id);
  return v_sale_id;
end;
$$;

alter table public.sales enable row level security;
alter table public.sale_lines enable row level security;
alter table public.sale_flexible_uses enable row level security;

create policy staff_read_sales on public.sales
  for select to authenticated using (public.is_active_staff());
create policy staff_read_sale_lines on public.sale_lines
  for select to authenticated using (public.is_active_staff());
create policy staff_read_sale_flexible_uses on public.sale_flexible_uses
  for select to authenticated using (public.is_active_staff());

revoke all on public.sales, public.sale_lines, public.sale_flexible_uses from anon, authenticated;
grant select on public.sales, public.sale_lines, public.sale_flexible_uses to authenticated;

revoke all on function public.create_sale(uuid, timestamptz, text, numeric, jsonb, jsonb) from public, anon;
revoke all on function public.post_sale(uuid) from public, anon;
revoke all on function public.complete_sale(uuid, timestamptz, text, numeric, jsonb, jsonb) from public, anon;
revoke all on function public.make_and_sell_product(uuid, uuid, numeric, numeric, numeric, text, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.create_sale(uuid, timestamptz, text, numeric, jsonb, jsonb) to authenticated;
grant execute on function public.post_sale(uuid) to authenticated;
grant execute on function public.complete_sale(uuid, timestamptz, text, numeric, jsonb, jsonb) to authenticated;
grant execute on function public.make_and_sell_product(uuid, uuid, numeric, numeric, numeric, text, jsonb, jsonb, jsonb) to authenticated;
