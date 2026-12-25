-- Split the legacy mixed products table into common catalog, typed subtypes,
-- and a single shared stock balance. Never edit older applied migrations.
create schema if not exists private;

create table if not exists public.catalog_kind_overrides (
  item_id uuid primary key,
  kind text not null check (kind in ('material', 'product')),
  reason text not null check (nullif(trim(reason), '') is not null),
  created_at timestamptz not null default now()
);

create temporary table catalog_classification on commit drop as
with evidence as (
  select item.id,
    (item.is_producible
      or exists (select 1 from public.product_recipes r where r.output_product_id = item.id)
      or exists (select 1 from public.production_runs r where r.output_product_id = item.id)) as product_signal,
    (item.usage_mode = 'flexible'
      or exists (select 1 from public.purchase_receipt_lines l where l.product_id = item.id)
      or exists (select 1 from public.product_recipe_lines l where l.input_product_id = item.id)
      or exists (select 1 from public.production_run_lines l where l.input_product_id = item.id)
      or exists (select 1 from public.production_flexible_uses l where l.product_id = item.id)
      or exists (select 1 from public.manual_supply_uses l where l.product_id = item.id)
      or exists (select 1 from public.sale_flexible_uses l where l.product_id = item.id)) as material_signal
  from public.products item
), decisions as (
  select evidence.id,
    overrides.kind as override_kind,
    evidence.product_signal,
    evidence.material_signal,
    case
      when overrides.kind is not null then overrides.kind
      when evidence.product_signal and not evidence.material_signal then 'product'
      when evidence.material_signal and not evidence.product_signal then 'material'
      else null
    end as kind
  from evidence
  left join public.catalog_kind_overrides overrides on overrides.item_id = evidence.id
)
select * from decisions;

do $$
declare
  v_unresolved text;
  v_duplicate_skus text;
begin
  select string_agg(format('%s (%s)', item.id, item.name), ', ' order by item.name, item.id)
  into v_unresolved
  from catalog_classification classification
  join public.products item on item.id = classification.id
  where classification.kind is null;
  if v_unresolved is not null then
    raise exception 'Catalog classification is unresolved or contradictory. Add explicit rows to public.catalog_kind_overrides (item_id, kind, reason), then retry. Items: %', v_unresolved
      using errcode = '22023';
  end if;

  select string_agg(format('%s (%s)', item.id, item.name), ', ' order by item.name, item.id)
  into v_duplicate_skus
  from public.products item
  where item.sku is not null and nullif(trim(item.sku), '') is not null
    and upper(trim(item.sku)) in (
      select upper(trim(duplicate.sku)) from public.products duplicate
      where duplicate.sku is not null and nullif(trim(duplicate.sku), '') is not null
      group by upper(trim(duplicate.sku)) having count(*) > 1
    );
  if v_duplicate_skus is not null then
    raise exception 'Catalog SKU normalization collision. Correct the listed rows before retrying: %', v_duplicate_skus
      using errcode = '23505';
  end if;
end;
$$;

alter table public.products rename to inventory_items;
alter table public.inventory_items add column kind text;
update public.inventory_items item
set kind = classification.kind,
    sku = nullif(upper(trim(item.sku)), '')
from catalog_classification classification
where classification.id = item.id;
alter table public.inventory_items alter column kind set not null;
alter table public.inventory_items add constraint inventory_items_kind_check check (kind in ('material', 'product'));
alter table public.inventory_items add constraint inventory_items_kind_id_unique unique (kind, id);
create index inventory_items_active_name_idx on public.inventory_items (is_active, name, id);

create table public.materials (
  item_id uuid primary key references public.inventory_items (id) on delete restrict,
  kind text not null default 'material' check (kind = 'material'),
  usage_mode text not null check (usage_mode in ('recipe', 'flexible')),
  unique (kind, item_id),
  constraint materials_kind_item_fk foreign key (kind, item_id)
    references public.inventory_items (kind, id) on delete restrict
);

create table public.products (
  item_id uuid primary key references public.inventory_items (id) on delete restrict,
  kind text not null default 'product' check (kind = 'product'),
  price_per_unit numeric(14, 2) not null default 0 check (price_per_unit >= 0),
  is_sellable boolean not null default false,
  unique (kind, item_id),
  constraint products_kind_item_fk foreign key (kind, item_id)
    references public.inventory_items (kind, id) on delete restrict
);

create table public.stock_balances (
  item_id uuid primary key references public.inventory_items (id) on delete restrict,
  quantity numeric(14, 3) not null default 0 check (quantity >= 0),
  cost_per_unit numeric(14, 4) not null default 0 check (cost_per_unit >= 0),
  updated_at timestamptz not null default now()
);

insert into public.materials (item_id, usage_mode)
select item.id, item.usage_mode
from public.inventory_items item
join catalog_classification classification on classification.id = item.id
where classification.kind = 'material';
insert into public.products (item_id, price_per_unit, is_sellable)
select item.id, item.price_per_unit, item.is_sellable
from public.inventory_items item
join catalog_classification classification on classification.id = item.id
where classification.kind = 'product';
insert into public.stock_balances (item_id, quantity, cost_per_unit, updated_at)
select id, quantity, cost_per_unit, updated_at from public.inventory_items;

alter table public.inventory_items drop column quantity;
alter table public.inventory_items drop column cost_per_unit;
alter table public.inventory_items drop column price_per_unit;
alter table public.inventory_items drop column usage_mode;
alter table public.inventory_items drop column is_sellable;
alter table public.inventory_items drop column is_producible;

-- Historical movements keep their IDs and snapshots, now pointing to the shared item.
alter table public.inventory_movements rename column product_id to item_id;
alter table public.inventory_movements rename column product_name_snapshot to item_name_snapshot;
alter table public.inventory_movements add column quantity_after numeric(14, 3) check (quantity_after is null or quantity_after >= 0);
alter index if exists public.inventory_movements_product_created_idx rename to inventory_movements_item_created_idx;

-- Keep legacy references on the base ID so historical cross-kind rows survive.
-- Typed write guards below reject incompatible new references and legacy drafts.
alter table public.purchase_receipt_lines rename column product_id to material_id;
alter index if exists public.purchase_receipt_lines_product_idx rename to purchase_receipt_lines_material_idx;
alter table public.purchase_receipt_lines add column line_position integer not null default 0;
with ordered as (
  select id, row_number() over (partition by receipt_id order by created_at, id)::integer as position
  from public.purchase_receipt_lines
)
update public.purchase_receipt_lines line set line_position = ordered.position
from ordered where ordered.id = line.id;
alter table public.purchase_receipt_lines add constraint purchase_receipt_lines_receipt_position_unique unique (receipt_id, line_position);
alter table public.purchase_receipts drop column supplier_name;
alter table public.purchase_receipts add column request_hash text;
alter table public.purchase_receipts add column receipt_result jsonb;


create or replace function private.enforce_typed_item_reference()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_item_id uuid := (to_jsonb(new) ->> tg_argv[1])::uuid;
  v_expected text := tg_argv[0];
  v_found boolean;
begin
  if v_expected = 'material' then
    select exists (select 1 from public.materials where item_id = v_item_id) into v_found;
  else
    select exists (select 1 from public.products where item_id = v_item_id) into v_found;
  end if;
  if not v_found then
    raise exception 'Reference % must target a %', v_item_id, v_expected using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger receipt_lines_material_kind before insert or update of material_id on public.purchase_receipt_lines
for each row execute function private.enforce_typed_item_reference('material', 'material_id');
create trigger recipes_output_product_kind before insert or update of output_product_id on public.product_recipes
for each row execute function private.enforce_typed_item_reference('product', 'output_product_id');
create trigger recipe_lines_input_material_kind before insert or update of input_product_id on public.product_recipe_lines
for each row execute function private.enforce_typed_item_reference('material', 'input_product_id');
create trigger production_output_product_kind before insert or update of output_product_id on public.production_runs
for each row execute function private.enforce_typed_item_reference('product', 'output_product_id');
create trigger production_input_material_kind before insert or update of input_product_id on public.production_run_lines
for each row execute function private.enforce_typed_item_reference('material', 'input_product_id');
create trigger production_flexible_material_kind before insert or update of product_id on public.production_flexible_uses
for each row execute function private.enforce_typed_item_reference('material', 'product_id');
create trigger sale_lines_product_kind before insert or update of product_id on public.sale_lines
for each row execute function private.enforce_typed_item_reference('product', 'product_id');
create trigger sale_flexible_material_kind before insert or update of product_id on public.sale_flexible_uses
for each row execute function private.enforce_typed_item_reference('material', 'product_id');
create trigger manual_supply_material_kind before insert or update of product_id on public.manual_supply_uses
for each row execute function private.enforce_typed_item_reference('material', 'product_id');

create or replace function private.enforce_material_usage_mode()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_material_id uuid := (to_jsonb(new) ->> tg_argv[1])::uuid;
  v_expected_mode text := tg_argv[0];
  v_usage_mode text;
begin
  select usage_mode into v_usage_mode from public.materials where item_id = v_material_id;
  if v_usage_mode is distinct from v_expected_mode then
    raise exception 'Reference % must target a % material', v_material_id, v_expected_mode using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Preserve historical rows while restricting new writes to matching material use modes.
create trigger recipe_lines_recipe_mode before insert or update of input_product_id on public.product_recipe_lines
for each row execute function private.enforce_material_usage_mode('recipe', 'input_product_id');
create trigger production_lines_recipe_mode before insert or update of input_product_id on public.production_run_lines
for each row execute function private.enforce_material_usage_mode('recipe', 'input_product_id');
create trigger production_flexible_mode before insert or update of product_id on public.production_flexible_uses
for each row execute function private.enforce_material_usage_mode('flexible', 'product_id');
create trigger sale_flexible_mode before insert or update of product_id on public.sale_flexible_uses
for each row execute function private.enforce_material_usage_mode('flexible', 'product_id');
create trigger manual_supply_flexible_mode before insert or update of product_id on public.manual_supply_uses
for each row execute function private.enforce_material_usage_mode('flexible', 'product_id');

create or replace function private.assert_inventory_item_shape()
returns trigger
language plpgsql
set search_path = pg_catalog, public, private
as $$
declare
  v_id uuid;
  v_kind text;
  v_material_count integer;
  v_product_count integer;
  v_balance_count integer;
begin
  if tg_table_name = 'inventory_items' then
    v_id := coalesce((to_jsonb(new) ->> 'id')::uuid, (to_jsonb(old) ->> 'id')::uuid);
  else
    v_id := coalesce((to_jsonb(new) ->> 'item_id')::uuid, (to_jsonb(old) ->> 'item_id')::uuid);
  end if;
  select kind into v_kind from public.inventory_items where id = v_id;
  if not found then return null; end if;
  select count(*) into v_material_count from public.materials where item_id = v_id;
  select count(*) into v_product_count from public.products where item_id = v_id;
  select count(*) into v_balance_count from public.stock_balances where item_id = v_id;
  if v_balance_count <> 1 or v_material_count + v_product_count <> 1
    or (v_kind = 'material' and (v_material_count <> 1 or v_product_count <> 0))
    or (v_kind = 'product' and (v_product_count <> 1 or v_material_count <> 0)) then
    raise exception 'Inventory item % must have exactly one matching subtype and one stock balance', v_id
      using errcode = '23514';
  end if;
  return null;
end;
$$;

create or replace function private.reject_inventory_kind_change()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.kind is distinct from old.kind then
    raise exception 'Inventory item kind is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger inventory_items_kind_immutable before update of kind on public.inventory_items
for each row execute function private.reject_inventory_kind_change();
create constraint trigger inventory_items_shape after insert or update or delete on public.inventory_items
deferrable initially deferred for each row execute function private.assert_inventory_item_shape();
create constraint trigger materials_shape after insert or update or delete on public.materials
deferrable initially deferred for each row execute function private.assert_inventory_item_shape();
create constraint trigger products_shape after insert or update or delete on public.products
deferrable initially deferred for each row execute function private.assert_inventory_item_shape();
create constraint trigger stock_balances_shape after insert or update or delete on public.stock_balances
deferrable initially deferred for each row execute function private.assert_inventory_item_shape();

alter table public.inventory_items enable row level security;
alter table public.materials enable row level security;
alter table public.products enable row level security;
alter table public.stock_balances enable row level security;
drop policy if exists staff_read_products on public.inventory_items;
drop policy if exists "Authenticated users can view products" on public.inventory_items;
drop policy if exists "Authenticated users can add products" on public.inventory_items;
drop policy if exists "Authenticated users can update products" on public.inventory_items;
drop policy if exists "Authenticated users can delete products" on public.inventory_items;
create policy staff_read_inventory_items on public.inventory_items for select to authenticated using (public.is_active_staff());
create policy staff_read_materials on public.materials for select to authenticated using (public.is_active_staff());
create policy staff_read_products on public.products for select to authenticated using (public.is_active_staff());
create policy staff_read_stock_balances on public.stock_balances for select to authenticated using (public.is_active_staff());
revoke all on public.inventory_items, public.materials, public.products, public.stock_balances, public.catalog_kind_overrides from anon, authenticated;
grant select on public.inventory_items, public.materials, public.products, public.stock_balances to authenticated;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to postgres;

-- Rebuild the legacy projection after the mixed products table was split.
create or replace function public.get_latest_product_materials()
returns table (
  output_product_id uuid,
  input_product_id uuid,
  usage_mode text,
  quantity_per_output numeric
)
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  with latest_runs as (
    select distinct on (runs.output_product_id)
      runs.id, runs.output_product_id, runs.output_quantity
    from public.production_runs runs
    where runs.status = 'posted'
    order by runs.output_product_id, runs.posted_at desc nulls last, runs.created_at desc, runs.id desc
  )
  select latest.output_product_id, line.input_product_id, 'recipe'::text,
    round(line.quantity_used / latest.output_quantity, 6)
  from latest_runs latest
  join public.production_run_lines line on line.production_run_id = latest.id
  join public.materials material on material.item_id = line.input_product_id and material.usage_mode = 'recipe'
  join public.inventory_items item on item.id = material.item_id and item.is_active
  union all
  select latest.output_product_id, flexible.product_id, 'flexible'::text,
    round(flexible.quantity_used / latest.output_quantity, 6)
  from latest_runs latest
  join public.production_flexible_uses flexible on flexible.production_run_id = latest.id
  join public.materials material on material.item_id = flexible.product_id and material.usage_mode = 'flexible'
  join public.inventory_items item on item.id = material.item_id and item.is_active;
$$;
revoke all on function public.get_latest_product_materials() from public, anon;
grant execute on function public.get_latest_product_materials() to authenticated;

-- Full-period totals are calculated in SQL, before list filters and paging.
create or replace function public.get_receipt_period_totals(
  p_from date, p_to date, p_material_id uuid default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_from timestamptz;
  v_until timestamptz;
  v_result jsonb;
begin
  if public.current_app_role() is null then raise exception 'Active staff account required' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Receipt period is invalid' using errcode = '22023'; end if;
  v_from := p_from::timestamp at time zone 'Asia/Ho_Chi_Minh';
  v_until := (p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh';
  with scoped_receipts as (
    select receipt.id, receipt.image_paths
    from public.purchase_receipts receipt
    where receipt.status = 'posted' and receipt.received_at >= v_from and receipt.received_at < v_until
      and (p_material_id is null or exists (
        select 1 from public.purchase_receipt_lines selected_line
        where selected_line.receipt_id = receipt.id and selected_line.material_id = p_material_id
      ))
  ), scoped_lines as (
    select line.* from public.purchase_receipt_lines line
    join scoped_receipts receipt on receipt.id = line.receipt_id
    where p_material_id is null or line.material_id = p_material_id
  ), grouped_units as (
    select line.stock_unit_snapshot as unit,
      sum(line.received_quantity_base) as received_quantity,
      sum(line.waste_quantity_base) as waste_quantity
    from scoped_lines line
    group by line.stock_unit_snapshot
  )
  select jsonb_build_object(
    'totalSpend', coalesce((select sum(line.purchase_quantity * line.unit_price_purchase) from scoped_lines line), 0),
    'receiptCount', (select count(*) from scoped_receipts),
    'wasteReceiptCount', (select count(distinct line.receipt_id) from scoped_lines line where line.waste_quantity_base > 0),
    'photoReceiptCount', (select count(*) from scoped_receipts receipt where cardinality(receipt.image_paths) > 0),
    'byUnit', coalesce((select jsonb_agg(jsonb_build_object(
      'unit', unit.unit, 'receivedQuantity', unit.received_quantity, 'wasteQuantity', unit.waste_quantity
    ) order by unit.unit) from grouped_units unit), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.get_receipt_period_totals(date, date, uuid) from public, anon;
grant execute on function public.get_receipt_period_totals(date, date, uuid) to authenticated;

create or replace function private.append_stock_movement(
  p_item_id uuid,
  p_movement_type text,
  p_quantity_delta numeric,
  p_unit_cost numeric,
  p_total_cost numeric,
  p_reason text,
  p_reference_type text,
  p_reference_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_item public.inventory_items%rowtype;
  v_quantity_after numeric(14, 3);
begin
  select * into v_item from public.inventory_items where id = p_item_id and is_active for update;
  if not found then raise exception 'Active catalog item not found' using errcode = 'P0002'; end if;
  update public.stock_balances
  set quantity = quantity + p_quantity_delta, updated_at = now()
  where item_id = p_item_id and quantity + p_quantity_delta >= 0
  returning quantity into v_quantity_after;
  if not found then raise exception 'Insufficient stock' using errcode = '23514'; end if;
  insert into public.inventory_movements (
    item_id, item_name_snapshot, unit_snapshot, movement_type, quantity_delta, quantity_after,
    unit_cost_snapshot, total_cost_snapshot, actor_id, reason, reference_type, reference_id
  ) values (
    p_item_id, v_item.name, v_item.unit, p_movement_type, p_quantity_delta, v_quantity_after,
    p_unit_cost, p_total_cost, auth.uid(), nullif(trim(p_reason), ''), p_reference_type, p_reference_id
  );
end;
$$;

create or replace function public.save_material(
  p_id uuid, p_sku text, p_name text, p_category text, p_unit text,
  p_low_stock_threshold numeric, p_notes text, p_image_paths text[], p_usage_mode text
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
    or coalesce(p_low_stock_threshold, -1) < 0 or p_usage_mode not in ('recipe', 'flexible') then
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
    insert into public.materials (item_id, usage_mode) values (v_id, p_usage_mode);
    insert into public.stock_balances (item_id) values (v_id);
  else
    select item.id into v_id from public.inventory_items item join public.materials material on material.item_id = item.id
    where item.id = p_id and item.is_active for update;
    if v_id is null then raise exception 'Active material not found' using errcode = 'P0002'; end if;
    update public.inventory_items set sku = nullif(upper(trim(p_sku)), ''), name = trim(p_name),
      category = coalesce(nullif(trim(p_category), ''), 'other'), unit = trim(p_unit),
      low_stock_threshold = p_low_stock_threshold, notes = nullif(trim(p_notes), ''), image_paths = v_paths, updated_at = now()
    where id = v_id;
    update public.materials set usage_mode = p_usage_mode where item_id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.save_product(
  p_id uuid, p_sku text, p_name text, p_category text, p_unit text,
  p_low_stock_threshold numeric, p_notes text, p_image_paths text[],
  p_price_per_unit numeric, p_is_sellable boolean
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
    or coalesce(p_low_stock_threshold, -1) < 0 or coalesce(p_price_per_unit, -1) < 0 or p_is_sellable is null then
    raise exception 'Invalid product fields' using errcode = '22023';
  end if;
  if cardinality(v_paths) > 12 or exists (
    select 1 from unnest(v_paths) path where path is null or path !~ '^catalog/[A-Za-z0-9._-]{1,128}$'
  ) or cardinality(v_paths) <> (select count(distinct path) from unnest(v_paths) path) then
    raise exception 'Invalid catalog image paths' using errcode = '22023';
  end if;
  if p_id is null then
    v_id := gen_random_uuid();
    insert into public.inventory_items (id, kind, sku, name, category, unit, low_stock_threshold, notes, image_paths)
    values (v_id, 'product', nullif(upper(trim(p_sku)), ''), trim(p_name), coalesce(nullif(trim(p_category), ''), 'other'), trim(p_unit), p_low_stock_threshold, nullif(trim(p_notes), ''), v_paths);
    insert into public.products (item_id, price_per_unit, is_sellable) values (v_id, p_price_per_unit, p_is_sellable);
    insert into public.stock_balances (item_id) values (v_id);
  else
    select item.id into v_id from public.inventory_items item join public.products product on product.item_id = item.id
    where item.id = p_id and item.is_active for update;
    if v_id is null then raise exception 'Active product not found' using errcode = 'P0002'; end if;
    update public.inventory_items set sku = nullif(upper(trim(p_sku)), ''), name = trim(p_name),
      category = coalesce(nullif(trim(p_category), ''), 'other'), unit = trim(p_unit),
      low_stock_threshold = p_low_stock_threshold, notes = nullif(trim(p_notes), ''), image_paths = v_paths, updated_at = now()
    where id = v_id;
    update public.products set price_per_unit = p_price_per_unit, is_sellable = p_is_sellable where item_id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.set_inventory_item_active(p_product_id uuid, p_is_active boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_quantity numeric(14, 3);
begin
  if public.current_app_role() is distinct from 'OWNER' then raise exception 'Owner role required' using errcode = '42501'; end if;
  if p_is_active is null then raise exception 'Active state is required' using errcode = '22023'; end if;
  select quantity into v_quantity from public.stock_balances where item_id = p_product_id for update;
  if not found then raise exception 'Item not found' using errcode = 'P0002'; end if;
  if not p_is_active and v_quantity <> 0 then raise exception 'An item must have zero stock before archive' using errcode = '23514'; end if;
  update public.inventory_items set is_active = p_is_active, updated_at = now() where id = p_product_id;
end;
$$;

create or replace function public.set_product_images(p_product_id uuid, p_image_paths text[])
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_paths text[] := coalesce(p_image_paths, '{}');
begin
  if public.current_app_role() is null then raise exception 'Active staff account required' using errcode = '42501'; end if;
  if p_product_id is null or cardinality(v_paths) > 12 or exists (
    select 1 from unnest(v_paths) path where path is null or path !~ '^catalog/[A-Za-z0-9._-]{1,128}$'
  ) or cardinality(v_paths) <> (select count(distinct path) from unnest(v_paths) path) then
    raise exception 'Invalid catalog image paths' using errcode = '22023';
  end if;
  update public.inventory_items set image_paths = v_paths, updated_at = now()
  where id = p_product_id and is_active;
  if not found then raise exception 'Active item not found' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.post_goods_receipt(
  p_idempotency_key uuid,
  p_received_at timestamptz,
  p_note text,
  p_image_paths text[],
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_receipt_id uuid;
  v_receipt public.purchase_receipts%rowtype;
  v_line jsonb;
  v_line_id uuid;
  v_material_id uuid;
  v_new jsonb;
  v_name text;
  v_sku text;
  v_unit text;
  v_category text;
  v_usage text;
  v_threshold numeric(10, 3);
  v_purchase numeric(14, 3);
  v_factor numeric(14, 6);
  v_price numeric(14, 2);
  v_gross numeric(14, 3);
  v_waste numeric(14, 3);
  v_reason text;
  v_paths text[] := coalesce(p_image_paths, '{}');
  v_hash text;
  v_payload jsonb;
  v_result jsonb;
  v_total_lines integer := 0;
  v_index integer := 0;
begin
  if public.current_app_role() is null then raise exception 'Active staff account required' using errcode = '42501'; end if;
  if p_idempotency_key is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Receipt requires an idempotency key and lines' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lines) line
    where nullif(line.value ->> 'line_id', '') is null
  ) or (select count(*) from jsonb_array_elements(p_lines)) <>
       (select count(distinct line.value ->> 'line_id') from jsonb_array_elements(p_lines) line) then
    raise exception 'Receipt line IDs must be present and distinct' using errcode = '22023', detail = 'DUPLICATE_LINE';
  end if;
  if cardinality(v_paths) > 12 or exists (
    select 1 from unnest(v_paths) path where path is null or path !~ '^receipts/[A-Za-z0-9._-]{1,128}$'
  ) or cardinality(v_paths) <> (select count(distinct path) from unnest(v_paths) path) then
    raise exception 'Invalid receipt image paths' using errcode = '22023', detail = 'IMAGE_INVALID';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lines) line
    where jsonb_typeof(line.value -> 'new_material') = 'object'
      and nullif(upper(trim(line.value -> 'new_material' ->> 'sku')), '') is not null
    group by upper(trim(line.value -> 'new_material' ->> 'sku')) having count(*) > 1
  ) then raise exception 'Duplicate SKU in receipt' using errcode = '23505', detail = 'DUPLICATE_SKU'; end if;

  v_payload := jsonb_build_object('received_at', p_received_at, 'note', p_note, 'image_paths', v_paths, 'lines', p_lines);
  v_hash := md5(v_payload::text);
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_idempotency_key::text, 0));
  select * into v_receipt from public.purchase_receipts where idempotency_key = p_idempotency_key for update;
  if found then
    if v_receipt.created_by <> auth.uid() then raise exception 'Idempotency key belongs to another actor' using errcode = '42501'; end if;
    if v_receipt.request_hash is not null and v_receipt.request_hash <> v_hash then
      raise exception 'Idempotency key was committed with different content' using errcode = '23505', detail = 'KEY_CONFLICT';
    end if;
    if v_receipt.receipt_result is not null then
      return v_receipt.receipt_result || jsonb_build_object('replayed', true);
    end if;
    return jsonb_build_object('receipt_id', v_receipt.id, 'posted_at', v_receipt.posted_at, 'lines', '[]'::jsonb, 'replayed', true);
  end if;

  insert into public.purchase_receipts (idempotency_key, received_at, note, image_paths, created_by, request_hash)
  values (p_idempotency_key, coalesce(p_received_at, now()), nullif(trim(p_note), ''), v_paths, auth.uid(), v_hash)
  returning id into v_receipt_id;

  for v_line in select value from jsonb_array_elements(p_lines) with ordinality as rows(value, ordinality) order by ordinality
  loop
    v_index := v_index + 1;
    v_total_lines := v_total_lines + 1;
    begin v_line_id := (v_line ->> 'line_id')::uuid;
    exception when others then raise exception 'Invalid receipt line id' using errcode = '22023', detail = 'INVALID_LINE'; end;
    v_new := v_line -> 'new_material';
    if (v_new is not null and jsonb_typeof(v_new) <> 'object')
      or ((v_new is null) = (nullif(trim(coalesce(v_line ->> 'material_id', '')), '') is null)) then
      raise exception 'Receipt line must select one material or create one' using errcode = '22023', detail = 'INVALID_LINE';
    end if;
    begin
      v_purchase := (v_line ->> 'purchase_quantity')::numeric;
      v_factor := (v_line ->> 'conversion_factor')::numeric;
      v_price := (v_line ->> 'unit_price_purchase')::numeric;
      v_waste := coalesce((v_line ->> 'waste_quantity_base')::numeric, 0);
    exception when others then raise exception 'Receipt numeric fields are invalid' using errcode = '22023', detail = 'INVALID_LINE'; end;
    v_reason := nullif(trim(coalesce(v_line ->> 'waste_reason', '')), '');
    v_gross := round(v_purchase * v_factor, 3);
    if v_purchase <= 0 or v_factor <= 0 or v_price < 0 or v_gross <= 0 or v_waste < 0 or v_waste > v_gross
      or nullif(trim(coalesce(v_line ->> 'purchase_unit', '')), '') is null
      or (v_waste > 0 and v_reason is null) then
      raise exception 'Receipt quantities, conversion, price, or waste fields are invalid' using errcode = '22023', detail = format('INVALID_LINE:%s', v_line_id);
    end if;
    if v_new is not null then
      v_name := nullif(trim(v_new ->> 'name'), '');
      v_sku := nullif(upper(trim(v_new ->> 'sku')), '');
      v_category := coalesce(nullif(trim(v_new ->> 'category'), ''), 'other');
      v_unit := nullif(trim(v_new ->> 'unit'), '');
      v_usage := v_new ->> 'usage_mode';
      begin v_threshold := coalesce((v_new ->> 'low_stock_threshold')::numeric, -1);
      exception when others then raise exception 'Material threshold is invalid' using errcode = '22023', detail = format('INVALID_LINE:%s', v_line_id); end;
      if v_name is null or v_unit is null or v_usage not in ('recipe', 'flexible') or v_threshold < 0 then
        raise exception 'New material fields are invalid' using errcode = '22023', detail = format('INVALID_LINE:%s', v_line_id);
      end if;
      if v_sku is not null and exists (select 1 from public.inventory_items where sku = v_sku) then
        raise exception 'SKU already exists' using errcode = '23505', detail = format('DUPLICATE_SKU:%s', v_line_id);
      end if;
      v_material_id := gen_random_uuid();
      insert into public.inventory_items (id, kind, sku, name, category, unit, low_stock_threshold, notes, image_paths)
      values (v_material_id, 'material', v_sku, v_name, v_category, v_unit, v_threshold, nullif(trim(v_new ->> 'notes'), ''), '{}');
      insert into public.materials (item_id, usage_mode) values (v_material_id, v_usage);
      insert into public.stock_balances (item_id) values (v_material_id);
    else
      begin v_material_id := (v_line ->> 'material_id')::uuid;
      exception when others then raise exception 'Material ID is invalid' using errcode = '22023', detail = format('INVALID_LINE:%s', v_line_id); end;
      perform 1 from public.inventory_items item join public.materials material on material.item_id = item.id
      where item.id = v_material_id and item.is_active for update of item;
      if not found then
        if exists (select 1 from public.inventory_items where id = v_material_id and not is_active) then
          raise exception 'Material is inactive' using errcode = '22023', detail = format('INACTIVE:%s', v_line_id);
        end if;
        if exists (select 1 from public.products where item_id = v_material_id) then
          raise exception 'Receipt target is a product' using errcode = '22023', detail = format('WRONG_KIND:%s', v_line_id);
        end if;
        raise exception 'Material not found' using errcode = '22023', detail = format('INVALID_LINE:%s', v_line_id);
      end if;
      select item.unit, material.usage_mode into v_unit, v_usage
      from public.inventory_items item join public.materials material on material.item_id = item.id where item.id = v_material_id;
      if v_waste > 0 and public.current_app_role() <> 'OWNER' then
        raise exception 'Owner role required for receipt damage' using errcode = '42501';
      end if;
    end if;
    if v_waste > v_gross then raise exception 'Waste exceeds converted receipt quantity' using errcode = '22023', detail = format('INVALID_LINE:%s', v_line_id); end if;
    insert into public.purchase_receipt_lines (
      id, receipt_id, material_id, product_name_snapshot, stock_unit_snapshot,
      purchase_quantity, purchase_unit, conversion_factor, received_quantity_base,
      unit_price_purchase, unit_cost_base, waste_quantity_base, waste_reason, line_position
    ) select v_line_id, v_receipt_id, v_material_id, item.name, item.unit,
      v_purchase, trim(v_line ->> 'purchase_unit'), v_factor, v_gross,
      v_price, round((v_purchase * v_price) / v_gross, 4), v_waste, v_reason, v_index
    from public.inventory_items item where item.id = v_material_id;
  end loop;

  drop table if exists pg_temp.receipt_group_cost;
  create temporary table receipt_group_cost on commit drop as
  select line.material_id, balance.quantity as opening_quantity, balance.cost_per_unit as opening_cost,
    sum(line.received_quantity_base) as received_quantity,
    sum(round(line.purchase_quantity * line.unit_price_purchase, 2)) as received_value,
    round(((balance.quantity * balance.cost_per_unit) + sum(round(line.purchase_quantity * line.unit_price_purchase, 2)))
      / nullif(balance.quantity + sum(line.received_quantity_base), 0), 4) as new_average
  from public.purchase_receipt_lines line
  join public.stock_balances balance on balance.item_id = line.material_id
  where line.receipt_id = v_receipt_id
  group by line.material_id, balance.quantity, balance.cost_per_unit;

  perform balance.item_id from public.stock_balances balance
  join receipt_group_cost grouped on grouped.material_id = balance.item_id
  order by balance.item_id for update of balance;
  update public.stock_balances balance set cost_per_unit = grouped.new_average
  from receipt_group_cost grouped where grouped.material_id = balance.item_id;

  for v_line in select to_jsonb(line) as value from public.purchase_receipt_lines line
    where line.receipt_id = v_receipt_id order by line.line_position
  loop
    perform private.append_stock_movement(
      (v_line ->> 'material_id')::uuid, 'receipt', (v_line ->> 'received_quantity_base')::numeric,
      (v_line ->> 'unit_cost_base')::numeric,
      round((v_line ->> 'purchase_quantity')::numeric * (v_line ->> 'unit_price_purchase')::numeric, 2),
      null, 'purchase_receipt', v_receipt_id
    );
  end loop;
  for v_line in select to_jsonb(line) as value from public.purchase_receipt_lines line
    where line.receipt_id = v_receipt_id and line.waste_quantity_base > 0 order by line.line_position
  loop
    select new_average into v_factor from receipt_group_cost where material_id = (v_line ->> 'material_id')::uuid;
    perform private.append_stock_movement(
      (v_line ->> 'material_id')::uuid, 'waste', -(v_line ->> 'waste_quantity_base')::numeric,
      v_factor, round((v_line ->> 'waste_quantity_base')::numeric * v_factor, 2),
      v_line ->> 'waste_reason', 'purchase_receipt', v_receipt_id
    );
  end loop;
  update public.purchase_receipts set status = 'posted', posted_at = now() where id = v_receipt_id;
  select jsonb_build_object(
    'receipt_id', v_receipt_id, 'posted_at', posted_at, 'replayed', false,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'line_id', line.id, 'material_id', line.material_id,
        'quantity_delta', line.received_quantity_base - line.waste_quantity_base,
        'quantity_after', balance.quantity
      ) order by line.line_position)
      from public.purchase_receipt_lines line
      join public.stock_balances balance on balance.item_id = line.material_id
      where line.receipt_id = v_receipt_id
    ), '[]'::jsonb)
  ) into v_result from public.purchase_receipts where id = v_receipt_id;
  update public.purchase_receipts set receipt_result = v_result where id = v_receipt_id;
  return v_result;
end;
$$;

create or replace function public.save_product_recipe(p_output_product_id uuid, p_output_quantity numeric, p_lines jsonb)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_recipe_id uuid;
  v_output public.inventory_items%rowtype;
  v_material public.inventory_items%rowtype;
  v_line jsonb;
  v_material_id uuid;
  v_quantity numeric(14, 3);
  v_normalized numeric(14, 3);
begin
  if public.current_app_role() is distinct from 'OWNER' then raise exception 'Owner role required' using errcode = '42501'; end if;
  if coalesce(p_output_quantity, 0) <= 0 or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Recipe requires positive output and at least one material' using errcode = '22023';
  end if;
  select item.* into v_output from public.inventory_items item join public.products product on product.item_id = item.id
  where item.id = p_output_product_id and item.is_active;
  if not found then raise exception 'Active product not found' using errcode = '22023', detail = 'WRONG_KIND'; end if;
  insert into public.product_recipes (output_product_id, output_quantity, updated_by)
  values (p_output_product_id, p_output_quantity, auth.uid())
  on conflict (output_product_id) do update set output_quantity = excluded.output_quantity, updated_by = excluded.updated_by, updated_at = now()
  returning id into v_recipe_id;
  delete from public.product_recipe_lines where recipe_id = v_recipe_id;
  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_material_id := coalesce(nullif(v_line ->> 'material_id', '')::uuid, nullif(v_line ->> 'product_id', '')::uuid);
    v_quantity := (v_line ->> 'quantity_per_output')::numeric;
    select item.* into v_material from public.inventory_items item join public.materials material on material.item_id = item.id
    where item.id = v_material_id and item.is_active and material.usage_mode = 'recipe';
    if not found then raise exception 'Recipe input must be an active recipe material' using errcode = '22023', detail = 'WRONG_KIND'; end if;
    if v_quantity <= 0 then raise exception 'Recipe quantity must be positive' using errcode = '22023', detail = 'INVALID_LINE'; end if;
    v_normalized := round(v_quantity / p_output_quantity, 3);
    if v_normalized <= 0 then raise exception 'Recipe quantity rounds to zero' using errcode = '22023', detail = 'INVALID_LINE'; end if;
    insert into public.product_recipe_lines (recipe_id, input_product_id, input_name_snapshot, input_unit_snapshot, quantity_per_output)
    values (v_recipe_id, v_material.id, v_material.name, v_material.unit, v_normalized);
  end loop;
  return v_recipe_id;
end;
$$;

create or replace function public.make_product(
  p_idempotency_key uuid, p_output_product_id uuid, p_output_quantity numeric,
  p_note text, p_inputs jsonb, p_flexible_uses jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_run_id uuid;
  v_existing uuid;
  v_output public.inventory_items%rowtype;
  v_balance public.stock_balances%rowtype;
  v_item public.inventory_items%rowtype;
  v_line jsonb;
  v_item_id uuid;
  v_quantity numeric(14, 3);
  v_reason text;
  v_total_cost numeric(16, 2) := 0;
  v_line_cost numeric(16, 2);
  v_output_cost numeric(14, 4);
begin
  if public.current_app_role() is null then raise exception 'Active staff account required' using errcode = '42501'; end if;
  if p_idempotency_key is null or p_output_quantity <= 0 or jsonb_typeof(p_inputs) is distinct from 'array'
    or jsonb_typeof(p_flexible_uses) is distinct from 'array' or jsonb_array_length(p_inputs) + jsonb_array_length(p_flexible_uses) = 0 then
    raise exception 'Production payload is invalid' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_idempotency_key::text, 0));
  select id into v_existing from public.production_runs where idempotency_key = p_idempotency_key;
  if v_existing is not null then return v_existing; end if;
  select item.* into v_output from public.inventory_items item join public.products product on product.item_id = item.id
  where item.id = p_output_product_id and item.is_active for update;
  if not found then raise exception 'Active output product not found' using errcode = '22023', detail = 'WRONG_KIND'; end if;
  insert into public.production_runs (
    idempotency_key, output_product_id, output_name_snapshot, output_unit_snapshot,
    output_quantity, note, created_by, status, posted_at
  ) values (p_idempotency_key, p_output_product_id, v_output.name, v_output.unit,
    p_output_quantity, nullif(trim(p_note), ''), auth.uid(), 'draft', null)
  returning id into v_run_id;

  for v_line in select value from jsonb_array_elements(p_inputs)
  loop
    v_item_id := coalesce(nullif(v_line ->> 'material_id', '')::uuid, nullif(v_line ->> 'product_id', '')::uuid);
    v_quantity := (v_line ->> 'quantity_used')::numeric;
    select item.* into v_item from public.inventory_items item join public.materials material on material.item_id = item.id
    where item.id = v_item_id and item.is_active and material.usage_mode = 'recipe' for update of item;
    if not found or v_quantity <= 0 then raise exception 'Invalid recipe-material input' using errcode = '22023', detail = 'WRONG_KIND'; end if;
    select * into v_balance from public.stock_balances where item_id = v_item.id for update;
    if v_balance.quantity < v_quantity then raise exception 'Insufficient recipe-material stock' using errcode = '23514'; end if;
    v_line_cost := round(v_quantity * v_balance.cost_per_unit, 2);
    insert into public.production_run_lines (production_run_id, input_product_id, input_name_snapshot, input_unit_snapshot, quantity_used, unit_cost_snapshot, total_cost)
    values (v_run_id, v_item.id, v_item.name, v_item.unit, v_quantity, v_balance.cost_per_unit, v_line_cost);
    perform private.append_stock_movement(v_item.id, 'production_input', -v_quantity, v_balance.cost_per_unit, v_line_cost, null, 'production_run', v_run_id);
    v_total_cost := v_total_cost + v_line_cost;
  end loop;
  for v_line in select value from jsonb_array_elements(p_flexible_uses)
  loop
    v_item_id := coalesce(nullif(v_line ->> 'material_id', '')::uuid, nullif(v_line ->> 'product_id', '')::uuid);
    v_quantity := (v_line ->> 'quantity_used')::numeric;
    v_reason := nullif(trim(v_line ->> 'reason'), '');
    select item.* into v_item
    from public.inventory_items item join public.materials material on material.item_id = item.id
    where item.id = v_item_id and item.is_active and material.usage_mode = 'flexible' for update of item;
    if not found or v_quantity <= 0 or v_reason is null then raise exception 'Invalid flexible-material use' using errcode = '22023', detail = 'INVALID_LINE'; end if;
    select * into v_balance from public.stock_balances where item_id = v_item.id for update;
    if v_balance.quantity < v_quantity then raise exception 'Insufficient flexible-material stock' using errcode = '23514'; end if;
    v_line_cost := round(v_quantity * v_balance.cost_per_unit, 2);
    insert into public.production_flexible_uses (production_run_id, product_id, product_name_snapshot, unit_snapshot, quantity_used, reason, unit_cost_snapshot, total_cost)
    values (v_run_id, v_item.id, v_item.name, v_item.unit, v_quantity, v_reason, v_balance.cost_per_unit, v_line_cost);
    perform private.append_stock_movement(v_item.id, 'flexible_use', -v_quantity, v_balance.cost_per_unit, v_line_cost, v_reason, 'production_run', v_run_id);
    v_total_cost := v_total_cost + v_line_cost;
  end loop;

  select * into v_balance from public.stock_balances where item_id = p_output_product_id for update;
  if v_balance.quantity = 0 then v_output_cost := round(v_total_cost / p_output_quantity, 4);
  else v_output_cost := round(((v_balance.quantity * v_balance.cost_per_unit) + v_total_cost) / (v_balance.quantity + p_output_quantity), 4); end if;
  update public.stock_balances set cost_per_unit = v_output_cost where item_id = p_output_product_id;
  perform private.append_stock_movement(p_output_product_id, 'production_output', p_output_quantity,
    round(v_total_cost / p_output_quantity, 4), v_total_cost, null, 'production_run', v_run_id);
  update public.production_runs set status = 'posted', posted_at = now(), total_cost = v_total_cost, unit_cost = v_output_cost where id = v_run_id;
  return v_run_id;
end;
$$;

create or replace function public.complete_sale(
  p_idempotency_key uuid, p_sold_at timestamptz, p_note text, p_discount_amount numeric,
  p_lines jsonb, p_flexible_uses jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_sale_id uuid;
  v_existing uuid;
  v_line jsonb;
  v_product_id uuid;
  v_material_id uuid;
  v_quantity numeric(14, 3);
  v_price numeric(14, 2);
  v_reason text;
  v_item public.inventory_items%rowtype;
  v_balance public.stock_balances%rowtype;
  v_subtotal numeric(16, 2);
  v_total_cost numeric(16, 2) := 0;
  v_flexible_cost numeric(16, 2) := 0;
  v_line_cost numeric(16, 2);
  v_revenue numeric(16, 2);
begin
  if public.current_app_role() is null then raise exception 'Active staff account required' using errcode = '42501'; end if;
  if p_idempotency_key is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0
    or jsonb_typeof(p_flexible_uses) is distinct from 'array' or coalesce(p_discount_amount, -1) < 0 then
    raise exception 'Sale payload is invalid' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_idempotency_key::text, 0));
  select id into v_existing from public.sales where idempotency_key = p_idempotency_key;
  if v_existing is not null then return v_existing; end if;
  insert into public.sales (idempotency_key, sold_at, note, created_by, discount_amount)
  values (p_idempotency_key, coalesce(p_sold_at, now()), nullif(trim(p_note), ''), auth.uid(), p_discount_amount)
  returning id into v_sale_id;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_product_id := (v_line ->> 'product_id')::uuid;
    v_quantity := (v_line ->> 'quantity')::numeric;
    v_price := (v_line ->> 'unit_price')::numeric;
    select item.* into v_item from public.inventory_items item join public.products product on product.item_id = item.id
    where item.id = v_product_id and item.is_active and product.is_sellable;
    if not found or v_quantity <= 0 or v_price < 0 then raise exception 'Sale line is invalid or not sellable' using errcode = '22023', detail = 'WRONG_KIND'; end if;
    insert into public.sale_lines (sale_id, product_id, product_name_snapshot, unit_snapshot, quantity, unit_price, subtotal)
    values (v_sale_id, v_item.id, v_item.name, v_item.unit, v_quantity, v_price, round(v_quantity * v_price, 2));
  end loop;
  for v_line in select value from jsonb_array_elements(p_flexible_uses)
  loop
    v_material_id := coalesce(nullif(v_line ->> 'material_id', '')::uuid, nullif(v_line ->> 'product_id', '')::uuid);
    v_quantity := (v_line ->> 'quantity_used')::numeric;
    v_reason := nullif(trim(v_line ->> 'reason'), '');
    select item.* into v_item from public.inventory_items item join public.materials material on material.item_id = item.id
    where item.id = v_material_id and item.is_active and material.usage_mode = 'flexible';
    if not found or v_quantity <= 0 or v_reason is null then raise exception 'Sale flexible-use line is invalid' using errcode = '22023', detail = 'WRONG_KIND'; end if;
    insert into public.sale_flexible_uses (sale_id, product_id, product_name_snapshot, unit_snapshot, quantity_used, reason)
    values (v_sale_id, v_item.id, v_item.name, v_item.unit, v_quantity, v_reason);
  end loop;

  select sum(subtotal) into v_subtotal from public.sale_lines where sale_id = v_sale_id;
  if p_discount_amount > v_subtotal then raise exception 'Discount cannot exceed subtotal' using errcode = '22023', detail = 'INVALID_LINE'; end if;
  with shares as (
    select id, subtotal,
      case when v_subtotal = 0 then 0::numeric else floor((p_discount_amount * subtotal / v_subtotal) * 100) / 100 end base_discount,
      case when v_subtotal = 0 then 0::numeric else ((p_discount_amount * subtotal / v_subtotal) * 100) - floor((p_discount_amount * subtotal / v_subtotal) * 100) end fractional_cent
    from public.sale_lines where sale_id = v_sale_id
  ), ranked as (
    select id, base_discount, row_number() over (order by fractional_cent desc, subtotal desc, id) rank,
      round(p_discount_amount - sum(base_discount) over (), 2) * 100 remaining_cents from shares
  )
  update public.sale_lines line set allocated_discount = ranked.base_discount
    + case when ranked.rank <= ranked.remaining_cents then 0.01 else 0 end
  from ranked where line.id = ranked.id;

  for v_line in select to_jsonb(line) as value from public.sale_lines line where line.sale_id = v_sale_id order by line.id
  loop
    v_product_id := (v_line ->> 'product_id')::uuid;
    v_quantity := (v_line ->> 'quantity')::numeric;
    select item.* into v_item from public.inventory_items item join public.products product on product.item_id = item.id
    where item.id = v_product_id and item.is_active and product.is_sellable for update of item;
    select * into v_balance from public.stock_balances where item_id = v_product_id for update;
    if not found or v_balance.quantity < v_quantity then raise exception 'Insufficient product stock' using errcode = '23514'; end if;
    v_line_cost := round(v_quantity * v_balance.cost_per_unit, 2);
    v_revenue := (v_line ->> 'subtotal')::numeric - (v_line ->> 'allocated_discount')::numeric;
    update public.sale_lines set revenue = v_revenue, unit_cost_snapshot = v_balance.cost_per_unit,
      total_cost = v_line_cost, gross_profit = v_revenue - v_line_cost where id = (v_line ->> 'id')::uuid;
    perform private.append_stock_movement(v_product_id, 'sale', -v_quantity, v_balance.cost_per_unit, v_line_cost, null, 'sale', v_sale_id);
    v_total_cost := v_total_cost + v_line_cost;
  end loop;
  for v_line in select to_jsonb(line) as value from public.sale_flexible_uses line where line.sale_id = v_sale_id order by line.id
  loop
    v_material_id := (v_line ->> 'product_id')::uuid;
    v_quantity := (v_line ->> 'quantity_used')::numeric;
    select * into v_balance from public.stock_balances where item_id = v_material_id for update;
    if not found or v_balance.quantity < v_quantity then raise exception 'Insufficient flexible-material stock' using errcode = '23514'; end if;
    v_line_cost := round(v_quantity * v_balance.cost_per_unit, 2);
    update public.sale_flexible_uses set unit_cost_snapshot = v_balance.cost_per_unit, total_cost = v_line_cost where id = (v_line ->> 'id')::uuid;
    perform private.append_stock_movement(v_material_id, 'flexible_use', -v_quantity, v_balance.cost_per_unit,
      v_line_cost, v_line ->> 'reason', 'sale', v_sale_id);
    v_flexible_cost := v_flexible_cost + v_line_cost;
  end loop;
  update public.sales set status = 'posted', posted_at = now(), subtotal = v_subtotal,
    total_amount = v_subtotal - p_discount_amount, total_cost = v_total_cost + v_flexible_cost,
    gross_profit = v_subtotal - p_discount_amount - v_total_cost - v_flexible_cost where id = v_sale_id;
  return v_sale_id;
end;
$$;

create or replace function public.make_and_sell_product(
  p_idempotency_key uuid, p_output_product_id uuid, p_quantity numeric, p_unit_price numeric,
  p_discount_amount numeric, p_note text, p_production_inputs jsonb,
  p_production_flexible_uses jsonb, p_sale_flexible_uses jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_run_id uuid;
  v_sale_id uuid;
begin
  if not exists (select 1 from public.products where item_id = p_output_product_id and is_sellable) then
    raise exception 'Made-to-order output must be sellable' using errcode = '22023', detail = 'WRONG_KIND';
  end if;
  v_run_id := public.make_product(p_idempotency_key, p_output_product_id, p_quantity, p_note,
    p_production_inputs, p_production_flexible_uses);
  v_sale_id := public.complete_sale(p_idempotency_key, now(), p_note, p_discount_amount,
    jsonb_build_array(jsonb_build_object('product_id', p_output_product_id, 'quantity', p_quantity, 'unit_price', p_unit_price)),
    p_sale_flexible_uses);
  update public.sales set production_run_id = v_run_id where id = v_sale_id;
  return v_sale_id;
end;
$$;

create or replace function public.post_manual_supply_use(
  p_idempotency_key uuid, p_product_id uuid, p_quantity numeric, p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_use_id uuid;
  v_item public.inventory_items%rowtype;
  v_balance public.stock_balances%rowtype;
  v_total_cost numeric(16, 2);
begin
  if public.current_app_role() is null then raise exception 'Active staff account required' using errcode = '42501'; end if;
  if p_idempotency_key is null or p_quantity <= 0 or nullif(trim(p_reason), '') is null then
    raise exception 'Supply use requires a key, positive quantity and reason' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_idempotency_key::text, 0));
  select id into v_use_id from public.manual_supply_uses where idempotency_key = p_idempotency_key;
  if v_use_id is not null then return v_use_id; end if;
  select item.* into v_item from public.inventory_items item join public.materials material on material.item_id = item.id
  where item.id = p_product_id and item.is_active and material.usage_mode = 'flexible' for update of item;
  if not found then raise exception 'Manual use requires an active flexible material' using errcode = '22023', detail = 'WRONG_KIND'; end if;
  select * into v_balance from public.stock_balances where item_id = p_product_id for update;
  if v_balance.quantity < p_quantity then raise exception 'Insufficient stock' using errcode = '23514'; end if;
  v_total_cost := round(p_quantity * v_balance.cost_per_unit, 2);
  insert into public.manual_supply_uses (
    idempotency_key, product_id, product_name_snapshot, unit_snapshot, quantity_used,
    reason, unit_cost_snapshot, total_cost, created_by
  ) values (p_idempotency_key, p_product_id, v_item.name, v_item.unit, p_quantity,
    trim(p_reason), v_balance.cost_per_unit, v_total_cost, auth.uid()) returning id into v_use_id;
  perform private.append_stock_movement(p_product_id, 'flexible_use', -p_quantity, v_balance.cost_per_unit,
    v_total_cost, p_reason, 'manual_supply_use', v_use_id);
  return v_use_id;
end;
$$;

create or replace function public.post_stock_adjustment(
  p_idempotency_key uuid, p_product_id uuid, p_quantity_delta numeric,
  p_reason text, p_incoming_unit_cost numeric
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_adjustment_id uuid;
  v_item public.inventory_items%rowtype;
  v_balance public.stock_balances%rowtype;
  v_new_average numeric(14, 4);
  v_unit_cost numeric(14, 4);
  v_total_cost numeric(16, 2);
  v_movement_type text;
begin
  if public.current_app_role() is distinct from 'OWNER' then raise exception 'Owner role required' using errcode = '42501'; end if;
  if p_idempotency_key is null or p_quantity_delta = 0 or nullif(trim(p_reason), '') is null
    or (p_incoming_unit_cost is not null and p_incoming_unit_cost < 0) then
    raise exception 'Adjustment requires a key, nonzero quantity, reason and valid cost' using errcode = '22023', detail = 'INVALID_LINE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_idempotency_key::text, 0));
  select id into v_adjustment_id from public.stock_adjustments where idempotency_key = p_idempotency_key;
  if v_adjustment_id is not null then return v_adjustment_id; end if;
  select * into v_item from public.inventory_items where id = p_product_id and is_active for update;
  if not found then raise exception 'Active item not found' using errcode = 'P0002'; end if;
  select * into v_balance from public.stock_balances where item_id = p_product_id for update;
  if v_balance.quantity + p_quantity_delta < 0 then raise exception 'Adjustment would make stock negative' using errcode = '23514'; end if;
  if p_quantity_delta > 0 then
    if p_incoming_unit_cost is null then raise exception 'Incoming unit cost is required' using errcode = '22023', detail = 'INVALID_LINE'; end if;
    v_unit_cost := p_incoming_unit_cost;
    if v_balance.quantity = 0 then v_new_average := p_incoming_unit_cost;
    else v_new_average := round(((v_balance.quantity * v_balance.cost_per_unit) + (p_quantity_delta * p_incoming_unit_cost)) / (v_balance.quantity + p_quantity_delta), 4); end if;
    v_movement_type := 'correction';
  else
    v_unit_cost := v_balance.cost_per_unit;
    v_new_average := v_balance.cost_per_unit;
    v_movement_type := 'waste';
  end if;
  v_total_cost := round(abs(p_quantity_delta) * v_unit_cost, 2);
  insert into public.stock_adjustments (
    idempotency_key, product_id, product_name_snapshot, unit_snapshot, quantity_delta,
    unit_cost_snapshot, total_cost, reason, created_by
  ) values (p_idempotency_key, p_product_id, v_item.name, v_item.unit, p_quantity_delta,
    v_unit_cost, v_total_cost, trim(p_reason), auth.uid()) returning id into v_adjustment_id;
  update public.stock_balances set cost_per_unit = v_new_average where item_id = p_product_id;
  perform private.append_stock_movement(p_product_id, v_movement_type, p_quantity_delta, v_unit_cost,
    v_total_cost, p_reason, 'stock_adjustment', v_adjustment_id);
  return v_adjustment_id;
end;
$$;

-- Remove alternate RPC paths which still write the legacy mixed table.
drop function if exists public.create_purchase_receipt(uuid, text, timestamptz, text, jsonb);
drop function if exists public.post_purchase_receipt(uuid);
drop function if exists public.receive_goods(uuid, text, timestamptz, text, jsonb);
drop function if exists public.receive_goods_with_images(uuid, text, timestamptz, text, jsonb, text[]);
drop function if exists public.receive_goods_with_new_items(uuid, text, timestamptz, text, jsonb, text[]);
drop function if exists public.save_inventory_item(uuid, text, text, text, text, text, boolean, boolean, numeric, numeric, text);
drop function if exists public.save_inventory_item_with_images(uuid, text, text, text, text, text, boolean, boolean, numeric, numeric, text, text[]);
drop function if exists public.create_receipt_inventory_item(text, text, text, text, text, numeric, text, text[]);
drop function if exists public.create_production_run(uuid, uuid, numeric, text, jsonb, jsonb);
drop function if exists public.post_production_run(uuid);
drop function if exists public.create_sale(uuid, timestamptz, text, numeric, jsonb, jsonb);
drop function if exists public.post_sale(uuid);

-- PostgREST grants are explicit. Public helpers and old bypasses are never callable by clients.
revoke all on function private.append_stock_movement(uuid, text, numeric, numeric, numeric, text, text, uuid) from public, anon, authenticated;
revoke all on function private.assert_inventory_item_shape() from public, anon, authenticated;
revoke all on function private.reject_inventory_kind_change() from public, anon, authenticated;
revoke all on function private.enforce_typed_item_reference() from public, anon, authenticated;
revoke all on function private.enforce_material_usage_mode() from public, anon, authenticated;
revoke all on function public.save_material(uuid, text, text, text, text, numeric, text, text[], text) from public, anon;
revoke all on function public.save_product(uuid, text, text, text, text, numeric, text, text[], numeric, boolean) from public, anon;
revoke all on function public.set_inventory_item_active(uuid, boolean) from public, anon;
revoke all on function public.set_product_images(uuid, text[]) from public, anon;
revoke all on function public.post_goods_receipt(uuid, timestamptz, text, text[], jsonb) from public, anon;
revoke all on function public.save_product_recipe(uuid, numeric, jsonb) from public, anon;
revoke all on function public.make_product(uuid, uuid, numeric, text, jsonb, jsonb) from public, anon;
revoke all on function public.complete_sale(uuid, timestamptz, text, numeric, jsonb, jsonb) from public, anon;
revoke all on function public.make_and_sell_product(uuid, uuid, numeric, numeric, numeric, text, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.post_manual_supply_use(uuid, uuid, numeric, text) from public, anon;
revoke all on function public.post_stock_adjustment(uuid, uuid, numeric, text, numeric) from public, anon;
grant execute on function public.save_material(uuid, text, text, text, text, numeric, text, text[], text) to authenticated;
grant execute on function public.save_product(uuid, text, text, text, text, numeric, text, text[], numeric, boolean) to authenticated;
grant execute on function public.set_inventory_item_active(uuid, boolean) to authenticated;
grant execute on function public.set_product_images(uuid, text[]) to authenticated;
grant execute on function public.post_goods_receipt(uuid, timestamptz, text, text[], jsonb) to authenticated;
grant execute on function public.save_product_recipe(uuid, numeric, jsonb) to authenticated;
grant execute on function public.make_product(uuid, uuid, numeric, text, jsonb, jsonb) to authenticated;
grant execute on function public.complete_sale(uuid, timestamptz, text, numeric, jsonb, jsonb) to authenticated;
grant execute on function public.make_and_sell_product(uuid, uuid, numeric, numeric, numeric, text, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.post_manual_supply_use(uuid, uuid, numeric, text) to authenticated;
grant execute on function public.post_stock_adjustment(uuid, uuid, numeric, text, numeric) to authenticated;

