-- This table intentionally precedes the split so a failed classification can
-- be reviewed and corrected locally before the cutover migration is retried.
create table if not exists public.catalog_kind_overrides (
  item_id uuid primary key,
  kind text not null check (kind in ('material', 'product')),
  reason text not null check (nullif(trim(reason), '') is not null),
  created_at timestamptz not null default now()
);
revoke all on public.catalog_kind_overrides from public, anon, authenticated;
