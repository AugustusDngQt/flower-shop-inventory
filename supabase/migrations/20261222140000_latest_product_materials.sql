create index if not exists production_runs_latest_posted_idx
  on public.production_runs (output_product_id, posted_at desc, created_at desc, id desc)
  where status = 'posted';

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
      runs.id,
      runs.output_product_id,
      runs.output_quantity
    from public.production_runs as runs
    where runs.status = 'posted'
    order by
      runs.output_product_id,
      runs.posted_at desc nulls last,
      runs.created_at desc,
      runs.id desc
  )
  select
    latest.output_product_id,
    line.input_product_id,
    'recipe'::text as usage_mode,
    round(line.quantity_used / latest.output_quantity, 6) as quantity_per_output
  from latest_runs as latest
  join public.production_run_lines as line on line.production_run_id = latest.id
  join public.products as product
    on product.id = line.input_product_id
    and product.is_active
    and product.usage_mode = 'recipe'

  union all

  select
    latest.output_product_id,
    flexible.product_id as input_product_id,
    'flexible'::text as usage_mode,
    round(flexible.quantity_used / latest.output_quantity, 6) as quantity_per_output
  from latest_runs as latest
  join public.production_flexible_uses as flexible on flexible.production_run_id = latest.id
  join public.products as product
    on product.id = flexible.product_id
    and product.is_active
    and product.usage_mode = 'flexible';
$$;

revoke all on function public.get_latest_product_materials() from public, anon;
grant execute on function public.get_latest_product_materials() to authenticated;
