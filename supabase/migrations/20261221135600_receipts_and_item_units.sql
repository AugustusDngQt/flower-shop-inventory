create table if not exists public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  supplier_name text,
  received_at timestamptz not null default now(),
  note text,
  status text not null default 'draft' check (status in ('draft', 'posted')),
  idempotency_key uuid not null unique,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  posted_at timestamptz
);

create table if not exists public.purchase_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.purchase_receipts (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name_snapshot text not null,
  stock_unit_snapshot text not null,
  purchase_quantity numeric(14, 3) not null check (purchase_quantity > 0),
  purchase_unit text not null,
  conversion_factor numeric(14, 6) not null check (conversion_factor > 0),
  received_quantity_base numeric(14, 3) not null check (received_quantity_base > 0),
  unit_price_purchase numeric(14, 2) not null check (unit_price_purchase >= 0),
  unit_cost_base numeric(14, 4) not null check (unit_cost_base >= 0),
  waste_quantity_base numeric(14, 3) not null default 0 check (waste_quantity_base >= 0),
  waste_reason text,
  created_at timestamptz not null default now(),
  constraint purchase_receipt_line_waste_not_over_received
    check (waste_quantity_base <= received_quantity_base),
  constraint purchase_receipt_line_waste_requires_reason
    check (waste_quantity_base = 0 or nullif(trim(waste_reason), '') is not null)
);

create index if not exists purchase_receipts_received_idx
  on public.purchase_receipts (received_at desc, status);
create index if not exists purchase_receipt_lines_receipt_idx
  on public.purchase_receipt_lines (receipt_id);
create index if not exists purchase_receipt_lines_product_idx
  on public.purchase_receipt_lines (product_id, receipt_id);

comment on table public.purchase_receipts is 'Internal records of goods physically received';
comment on column public.purchase_receipt_lines.conversion_factor is
  'Stock units per entered purchase unit';
comment on column public.purchase_receipt_lines.waste_quantity_base is
  'Damaged quantity written off during receipt, in the item stock unit';

create or replace function public.create_purchase_receipt(
  p_idempotency_key uuid,
  p_supplier_name text,
  p_received_at timestamptz,
  p_note text,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_receipt_id uuid;
  v_line jsonb;
  v_product public.products%rowtype;
  v_product_id uuid;
  v_purchase_quantity numeric(14, 3);
  v_purchase_unit text;
  v_conversion_factor numeric(14, 6);
  v_unit_price numeric(14, 2);
  v_waste_quantity numeric(14, 3);
  v_waste_reason text;
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Receipt lines must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one receipt line is required' using errcode = '22023';
  end if;
  if p_idempotency_key is null then
    raise exception 'Receipt idempotency key is required' using errcode = '22023';
  end if;

  insert into public.purchase_receipts (idempotency_key, supplier_name, received_at, note, created_by)
  values (p_idempotency_key, nullif(trim(p_supplier_name), ''), coalesce(p_received_at, now()), nullif(trim(p_note), ''), auth.uid())
  on conflict (idempotency_key) do nothing
  returning id into v_receipt_id;
  if v_receipt_id is null then
    select id into v_receipt_id from public.purchase_receipts where idempotency_key = p_idempotency_key;
    if v_receipt_id is null then
      raise exception 'Could not resolve repeated receipt submission' using errcode = '40001';
    end if;
    return v_receipt_id;
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_product_id := (v_line ->> 'product_id')::uuid;
    v_purchase_quantity := (v_line ->> 'purchase_quantity')::numeric;
    v_purchase_unit := trim(coalesce(v_line ->> 'purchase_unit', ''));
    v_conversion_factor := (v_line ->> 'conversion_factor')::numeric;
    v_unit_price := (v_line ->> 'unit_price_purchase')::numeric;
    v_waste_quantity := coalesce((v_line ->> 'waste_quantity_base')::numeric, 0);
    v_waste_reason := nullif(trim(coalesce(v_line ->> 'waste_reason', '')), '');

    select * into v_product
    from public.products
    where id = v_product_id and is_active = true;
    if not found then
      raise exception 'Active item not found: %', v_product_id using errcode = 'P0002';
    end if;
    if v_purchase_quantity <= 0 or v_conversion_factor <= 0 or v_unit_price < 0 then
      raise exception 'Receipt quantity and conversion must be positive; price cannot be negative' using errcode = '22023';
    end if;
    if v_purchase_unit = '' then
      raise exception 'Purchase unit is required' using errcode = '22023';
    end if;
    if v_waste_quantity < 0 or v_waste_quantity > v_purchase_quantity * v_conversion_factor then
      raise exception 'Receipt waste quantity is outside the received quantity' using errcode = '22023';
    end if;
    if v_waste_quantity > 0 and v_waste_reason is null then
      raise exception 'A reason is required for damaged goods' using errcode = '22023';
    end if;
    if v_waste_quantity > 0
      and v_product.usage_mode <> 'flexible'
      and public.current_app_role() is distinct from 'OWNER' then
      raise exception 'Owner role required to write off recipe-controlled stock' using errcode = '42501';
    end if;

    insert into public.purchase_receipt_lines (
      receipt_id, product_id, product_name_snapshot, stock_unit_snapshot,
      purchase_quantity, purchase_unit, conversion_factor, received_quantity_base,
      unit_price_purchase, unit_cost_base, waste_quantity_base, waste_reason
    ) values (
      v_receipt_id, v_product.id, v_product.name, v_product.unit,
      v_purchase_quantity, v_purchase_unit, v_conversion_factor,
      round(v_purchase_quantity * v_conversion_factor, 3),
      v_unit_price, round(v_unit_price / v_conversion_factor, 4),
      v_waste_quantity, v_waste_reason
    );
  end loop;

  return v_receipt_id;
end;
$$;

create or replace function public.post_purchase_receipt(p_receipt_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_receipt public.purchase_receipts%rowtype;
  v_line public.purchase_receipt_lines%rowtype;
  v_product public.products%rowtype;
  v_new_quantity numeric(14, 3);
  v_new_average numeric(14, 4);
  v_total_cost numeric(16, 2);
begin
  if public.current_app_role() is null then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;

  select * into v_receipt
  from public.purchase_receipts
  where id = p_receipt_id
  for update;
  if not found then
    raise exception 'Receipt not found' using errcode = 'P0002';
  end if;
  if v_receipt.status <> 'draft' then
    return;
  end if;

  for v_line in
    select * from public.purchase_receipt_lines
    where receipt_id = p_receipt_id
    order by id
  loop
    select * into v_product
    from public.products
    where id = v_line.product_id and is_active = true
    for update;
    if not found then
      raise exception 'Active item not found: %', v_line.product_id using errcode = 'P0002';
    end if;

    v_new_quantity := v_product.quantity + v_line.received_quantity_base;
    if v_product.quantity = 0 then
      v_new_average := v_line.unit_cost_base;
    else
      v_new_average := (
        (v_product.quantity * v_product.cost_per_unit)
        + (v_line.received_quantity_base * v_line.unit_cost_base)
      ) / v_new_quantity;
    end if;
    v_total_cost := round(v_line.received_quantity_base * v_line.unit_cost_base, 2);

    update public.products
    set quantity = v_new_quantity,
        cost_per_unit = v_new_average,
        updated_at = now()
    where id = v_product.id;

    insert into public.inventory_movements (
      product_id, product_name_snapshot, unit_snapshot, movement_type,
      quantity_delta, unit_cost_snapshot, total_cost_snapshot,
      actor_id, reference_type, reference_id
    ) values (
      v_product.id, v_line.product_name_snapshot, v_line.stock_unit_snapshot, 'receipt',
      v_line.received_quantity_base, v_line.unit_cost_base, v_total_cost,
      auth.uid(), 'purchase_receipt', v_receipt.id
    );

    if v_line.waste_quantity_base > 0 then
      v_total_cost := round(v_line.waste_quantity_base * v_new_average, 2);
      update public.products
      set quantity = quantity - v_line.waste_quantity_base,
          updated_at = now()
      where id = v_product.id;

      insert into public.inventory_movements (
        product_id, product_name_snapshot, unit_snapshot, movement_type,
        quantity_delta, unit_cost_snapshot, total_cost_snapshot,
        actor_id, reason, reference_type, reference_id
      ) values (
        v_product.id, v_line.product_name_snapshot, v_line.stock_unit_snapshot, 'waste',
        -v_line.waste_quantity_base, v_new_average, v_total_cost,
        auth.uid(), v_line.waste_reason, 'purchase_receipt', v_receipt.id
      );
    end if;
  end loop;

  update public.purchase_receipts
  set status = 'posted', posted_at = now()
  where id = p_receipt_id;
end;
$$;

create or replace function public.receive_goods(
  p_idempotency_key uuid,
  p_supplier_name text,
  p_received_at timestamptz,
  p_note text,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_receipt_id uuid;
begin
  v_receipt_id := public.create_purchase_receipt(p_idempotency_key, p_supplier_name, p_received_at, p_note, p_lines);
  perform public.post_purchase_receipt(v_receipt_id);
  return v_receipt_id;
end;
$$;

alter table public.purchase_receipts enable row level security;
alter table public.purchase_receipt_lines enable row level security;

drop policy if exists staff_read_purchase_receipts on public.purchase_receipts;
create policy staff_read_purchase_receipts on public.purchase_receipts
  for select to authenticated using (public.is_active_staff());
drop policy if exists staff_read_purchase_receipt_lines on public.purchase_receipt_lines;
create policy staff_read_purchase_receipt_lines on public.purchase_receipt_lines
  for select to authenticated using (public.is_active_staff());

revoke all on public.purchase_receipts from anon, authenticated;
grant select on public.purchase_receipts to authenticated;
revoke all on public.purchase_receipt_lines from anon, authenticated;
grant select on public.purchase_receipt_lines to authenticated;

revoke all on function public.create_purchase_receipt(uuid, text, timestamptz, text, jsonb) from public, anon;
revoke all on function public.post_purchase_receipt(uuid) from public, anon;
revoke all on function public.receive_goods(uuid, text, timestamptz, text, jsonb) from public, anon;
grant execute on function public.create_purchase_receipt(uuid, text, timestamptz, text, jsonb) to authenticated;
grant execute on function public.post_purchase_receipt(uuid) to authenticated;
grant execute on function public.receive_goods(uuid, text, timestamptz, text, jsonb) to authenticated;
