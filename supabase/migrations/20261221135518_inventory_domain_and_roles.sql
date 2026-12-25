-- Inventory foundations, internal roles, and the stock movement audit trail.

alter table public.products
  alter column quantity type numeric(14, 3) using quantity::numeric(14, 3),
  alter column cost_per_unit type numeric(14, 4) using cost_per_unit::numeric(14, 4),
  alter column price_per_unit type numeric(14, 2) using price_per_unit::numeric(14, 2);

alter table public.products
  add column if not exists usage_mode text not null default 'recipe'
    check (usage_mode in ('recipe', 'flexible')),
  add column if not exists is_sellable boolean not null default true,
  add column if not exists is_producible boolean not null default false,
  add column if not exists is_active boolean not null default true;

comment on column public.products.usage_mode is
  'recipe items are deducted through production; flexible items may be directly deducted by employees';
comment on column public.products.quantity is
  'Current stock quantity in the product stock unit; changed only by authorized posting functions';
comment on column public.products.cost_per_unit is
  'Moving quantity-weighted average cost per stock unit';

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  display_name text not null default '',
  role text not null default 'EMPLOYEE' check (role in ('OWNER', 'EMPLOYEE')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists email text not null default '';

create index if not exists profiles_role_active_idx
  on public.profiles (role, is_active);

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select profile.role
  from public.profiles as profile
  where profile.user_id = auth.uid()
    and profile.is_active = true
  limit 1
$$;

create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.current_app_role() is not null
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.profiles (user_id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

insert into public.profiles (user_id, email, display_name)
select
  users.id,
  coalesce(users.email, ''),
  coalesce(users.raw_user_meta_data ->> 'display_name', users.raw_user_meta_data ->> 'full_name', '')
from auth.users as users
on conflict (user_id) do update
set email = excluded.email,
    display_name = case
      when nullif(public.profiles.display_name, '') is null then excluded.display_name
      else public.profiles.display_name
    end;

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  product_name_snapshot text not null,
  unit_snapshot text not null,
  movement_type text not null check (movement_type in (
    'receipt', 'production_input', 'production_output', 'sale',
    'flexible_use', 'waste', 'correction', 'reversal'
  )),
  quantity_delta numeric(14, 3) not null check (quantity_delta <> 0),
  unit_cost_snapshot numeric(14, 4) not null default 0 check (unit_cost_snapshot >= 0),
  total_cost_snapshot numeric(16, 2) not null default 0 check (total_cost_snapshot >= 0),
  actor_id uuid not null references auth.users (id) on delete restrict,
  reason text,
  reference_type text,
  reference_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists inventory_movements_product_created_idx
  on public.inventory_movements (product_id, created_at desc);
create index if not exists inventory_movements_reference_idx
  on public.inventory_movements (reference_type, reference_id)
  where reference_id is not null;
create index if not exists inventory_movements_actor_created_idx
  on public.inventory_movements (actor_id, created_at desc);

comment on table public.inventory_movements is
  'Append-only audit trail for every posted stock increase or decrease';

create or replace function public.reject_inventory_movement_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'Inventory movements are immutable; post a reversal or correction instead.'
    using errcode = '55000';
end;
$$;

drop trigger if exists inventory_movements_immutable on public.inventory_movements;
create trigger inventory_movements_immutable
  before update or delete on public.inventory_movements
  for each row execute function public.reject_inventory_movement_mutation();

create or replace function public.save_inventory_item(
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
  p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
begin
  if public.current_app_role() is distinct from 'OWNER' then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if nullif(trim(p_name), '') is null then
    raise exception 'Item name is required' using errcode = '22023';
  end if;
  if nullif(trim(p_unit), '') is null then
    raise exception 'Stock unit is required' using errcode = '22023';
  end if;
  if p_usage_mode not in ('recipe', 'flexible') then
    raise exception 'Invalid item usage mode' using errcode = '22023';
  end if;
  if coalesce(p_low_stock_threshold, -1) < 0 or coalesce(p_price_per_unit, -1) < 0 then
    raise exception 'Threshold and sale price cannot be negative' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.products (
      sku, name, category, unit, quantity, low_stock_threshold, cost_per_unit,
      price_per_unit, notes, usage_mode, is_sellable, is_producible, is_active
    ) values (
      nullif(trim(p_sku), ''), trim(p_name), coalesce(nullif(trim(p_category), ''), 'other'),
      trim(p_unit), 0, p_low_stock_threshold, 0, p_price_per_unit,
      nullif(trim(p_notes), ''), p_usage_mode, p_is_sellable, p_is_producible, true
    ) returning id into v_id;
  else
    update public.products
    set sku = nullif(trim(p_sku), ''),
        name = trim(p_name),
        category = coalesce(nullif(trim(p_category), ''), 'other'),
        unit = trim(p_unit),
        low_stock_threshold = p_low_stock_threshold,
        price_per_unit = p_price_per_unit,
        notes = nullif(trim(p_notes), ''),
        usage_mode = p_usage_mode,
        is_sellable = p_is_sellable,
        is_producible = p_is_producible,
        updated_at = now()
    where id = p_id and is_active = true
    returning id into v_id;
    if v_id is null then
      raise exception 'Active item not found' using errcode = 'P0002';
    end if;
  end if;

  return v_id;
end;
$$;

create or replace function public.set_employee_active(p_user_id uuid, p_is_active boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if public.current_app_role() is distinct from 'OWNER' then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  update public.profiles
  set is_active = p_is_active, updated_at = now()
  where user_id = p_user_id and role = 'EMPLOYEE';
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.set_inventory_item_active(p_product_id uuid, p_is_active boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_product public.products%rowtype;
begin
  if public.current_app_role() is distinct from 'OWNER' then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if p_is_active is null then
    raise exception 'Active state is required' using errcode = '22023';
  end if;

  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Item not found' using errcode = 'P0002';
  end if;
  if not p_is_active and v_product.quantity <> 0 then
    raise exception 'An item must have zero stock before it can be deactivated' using errcode = '23514';
  end if;

  update public.products set is_active = p_is_active, updated_at = now()
  where id = v_product.id;
end;
$$;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.inventory_movements enable row level security;

drop policy if exists "Authenticated users can view products" on public.products;
drop policy if exists "Authenticated users can add products" on public.products;
drop policy if exists "Authenticated users can update products" on public.products;
drop policy if exists "Authenticated users can delete products" on public.products;
drop policy if exists staff_read_products on public.products;
create policy staff_read_products on public.products
  for select to authenticated using (public.is_active_staff());

drop policy if exists staff_read_profiles on public.profiles;
create policy staff_read_profiles on public.profiles
  for select to authenticated
  using (user_id = auth.uid() or public.current_app_role() = 'OWNER');

drop policy if exists staff_read_inventory_movements on public.inventory_movements;
create policy staff_read_inventory_movements on public.inventory_movements
  for select to authenticated using (public.is_active_staff());

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
revoke all on public.products from anon, authenticated;
grant select on public.products to authenticated;
revoke all on public.inventory_movements from anon, authenticated;
grant select on public.inventory_movements to authenticated;

revoke all on function public.current_app_role() from public, anon;
revoke all on function public.is_active_staff() from public, anon;
revoke all on function public.save_inventory_item(uuid, text, text, text, text, text, boolean, boolean, numeric, numeric, text) from public, anon;
revoke all on function public.set_employee_active(uuid, boolean) from public, anon;
revoke all on function public.set_inventory_item_active(uuid, boolean) from public, anon;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_active_staff() to authenticated;
grant execute on function public.save_inventory_item(uuid, text, text, text, text, text, boolean, boolean, numeric, numeric, text) to authenticated;
grant execute on function public.set_employee_active(uuid, boolean) to authenticated;
grant execute on function public.set_inventory_item_active(uuid, boolean) to authenticated;
