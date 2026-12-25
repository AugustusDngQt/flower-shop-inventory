create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  name text not null,
  category text not null default 'other',
  unit text not null default 'stem',
  quantity numeric(10, 2) not null default 0 check (quantity >= 0),
  low_stock_threshold numeric(10, 2) not null default 0 check (low_stock_threshold >= 0),
  cost_per_unit numeric(12, 2) not null default 0 check (cost_per_unit >= 0),
  price_per_unit numeric(12, 2) not null default 0 check (price_per_unit >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_name_idx on public.products (name);
create index if not exists products_category_idx on public.products (category);

alter table public.products enable row level security;

create policy "Authenticated users can view products"
  on public.products for select to authenticated
  using (true);

create policy "Authenticated users can add products"
  on public.products for insert to authenticated
  with check (true);

create policy "Authenticated users can update products"
  on public.products for update to authenticated
  using (true) with check (true);

create policy "Authenticated users can delete products"
  on public.products for delete to authenticated
  using (true);
