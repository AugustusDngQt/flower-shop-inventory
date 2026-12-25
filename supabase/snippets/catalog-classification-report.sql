-- Run against a disposable/local database BEFORE applying the catalog split.
-- Sales are shown as weak evidence only; they never decide material/product kind.
with evidence as (
  select item.id, item.sku, item.name, item.is_producible, item.usage_mode,
    exists (select 1 from public.product_recipes r where r.output_product_id = item.id) as has_recipe_output,
    exists (select 1 from public.production_runs r where r.output_product_id = item.id) as has_production_output,
    exists (select 1 from public.purchase_receipt_lines r where r.product_id = item.id) as has_receipt,
    exists (select 1 from public.product_recipe_lines r where r.input_product_id = item.id) as has_recipe_input,
    exists (select 1 from public.production_run_lines r where r.input_product_id = item.id) as has_production_input,
    exists (select 1 from public.production_flexible_uses r where r.product_id = item.id) as has_flexible_production_use,
    exists (select 1 from public.manual_supply_uses r where r.product_id = item.id) as has_manual_use,
    exists (select 1 from public.sale_flexible_uses r where r.product_id = item.id) as has_sale_supply_use,
    exists (select 1 from public.sale_lines r where r.product_id = item.id) as has_sale_line
  from public.products item
), classified as (
  select evidence.*,
    (is_producible or has_recipe_output or has_production_output) as product_signal,
    (usage_mode = 'flexible' or has_receipt or has_recipe_input or has_production_input
      or has_flexible_production_use or has_manual_use or has_sale_supply_use) as material_signal
  from evidence
)
select id, sku, name, is_producible, usage_mode,
  product_signal, material_signal, has_sale_line,
  case when product_signal and not material_signal then 'product'
       when material_signal and not product_signal then 'material'
       else 'review / explicit override required' end as suggested_kind
from classified
order by suggested_kind, name, id;
