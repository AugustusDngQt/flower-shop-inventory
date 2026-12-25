-- Idempotent local catalog seed. Materials are received; finished products are not.
begin;

with seed(kind, sku, name, category, unit, threshold, cost, price, notes, usage_mode, is_sellable) as (
  values
    ('material', 'DEMO-FL-ROSE-PINK', 'Hoa hồng pastel', 'Hoa tươi', 'cành', 12::numeric, 8500::numeric, 0::numeric, 'Hoa cắt cành, tông hồng phấn.', 'recipe', false),
    ('material', 'DEMO-FL-LILY-WHT', 'Ly kép trắng', 'Hoa tươi', 'cành', 8, 14000, 0, 'Hoa ly thơm, dùng cắm bình hoặc bó hoa.', 'recipe', false),
    ('material', 'DEMO-GRN-EUC', 'Lá bạch đàn', 'Lá và phụ liệu', 'cành', 10, 4000, 0, 'Lá tạo nền cho bó hoa.', 'recipe', false),
    ('material', 'DEMO-PK-WRAP-KRF', 'Giấy gói kraft', 'Giấy gói', 'tờ', 15, 3500, 0, 'Khổ gói bó hoa tiêu chuẩn.', 'flexible', false),
    ('material', 'DEMO-ACC-RIBBON', 'Ruy băng satin kem', 'Phụ kiện', 'mét', 10, 2500, 0, 'Bản rộng 2 cm.', 'flexible', false),
    ('product', 'DEMO-PROD-SUNNY', 'Bó Ngày Nắng', 'Bó hoa', 'bó', 2, 0, 280000, 'Thành phẩm mẫu để thử bán sản phẩm.', null, true)
), saved_items as (
  insert into public.inventory_items (kind, sku, name, category, unit, low_stock_threshold, notes, is_active, image_paths)
  select kind, sku, name, category, unit, threshold, notes, true, '{}' from seed
  on conflict (sku) do update set name = excluded.name, category = excluded.category,
    unit = excluded.unit, low_stock_threshold = excluded.low_stock_threshold,
    notes = excluded.notes, is_active = true, updated_at = now()
  returning id, kind, sku
)
insert into public.materials (item_id, usage_mode)
select saved.id, seed.usage_mode from saved_items saved join seed using (sku) where saved.kind = 'material'
on conflict (item_id) do update set usage_mode = excluded.usage_mode;

with seed(sku, price) as (values ('DEMO-PROD-SUNNY', 280000::numeric))
insert into public.products (item_id, price_per_unit, is_sellable)
select item.id, seed.price, true from public.inventory_items item join seed using (sku)
on conflict (item_id) do update set price_per_unit = excluded.price_per_unit, is_sellable = excluded.is_sellable;

with seed(sku, quantity, cost) as (
  values ('DEMO-FL-ROSE-PINK', 0::numeric, 8500::numeric), ('DEMO-FL-LILY-WHT', 0, 14000),
    ('DEMO-GRN-EUC', 0, 4000), ('DEMO-PK-WRAP-KRF', 0, 3500), ('DEMO-ACC-RIBBON', 0, 2500),
    ('DEMO-PROD-SUNNY', 0, 0)
)
insert into public.stock_balances (item_id, quantity, cost_per_unit)
select item.id, seed.quantity, seed.cost from public.inventory_items item join seed using (sku)
on conflict (item_id) do nothing;

do $$
declare
  v_owner_id uuid;
  v_lines jsonb;
begin
  select user_id into v_owner_id from public.profiles
  where role = 'OWNER' and is_active order by created_at limit 1;
  if v_owner_id is null then return; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_id::text, 'role', 'authenticated')::text, true);
  select jsonb_agg(jsonb_build_object(
    'line_id', sample.line_id, 'material_id', item.id, 'purchase_quantity', sample.quantity::text,
    'purchase_unit', item.unit, 'conversion_factor', '1', 'unit_price_purchase', sample.unit_price::text,
    'waste_quantity_base', '0', 'waste_reason', null
  ) order by sample.position) into v_lines
  from (values
    (1, 'DEMO-FL-ROSE-PINK', 24::numeric, 8500::numeric, 'de100000-0000-4000-8000-000000000011'::uuid),
    (2, 'DEMO-FL-LILY-WHT', 18::numeric, 14000::numeric, 'de100000-0000-4000-8000-000000000012'::uuid),
    (3, 'DEMO-GRN-EUC', 20::numeric, 4000::numeric, 'de100000-0000-4000-8000-000000000013'::uuid),
    (4, 'DEMO-PK-WRAP-KRF', 30::numeric, 3500::numeric, 'de100000-0000-4000-8000-000000000014'::uuid),
    (5, 'DEMO-ACC-RIBBON', 40::numeric, 2500::numeric, 'de100000-0000-4000-8000-000000000015'::uuid)
  ) sample(position, sku, quantity, unit_price, line_id)
  join public.inventory_items item on item.sku = sample.sku and item.kind = 'material';
  perform public.post_goods_receipt(
    'de100000-0000-4000-8000-000000000001'::uuid,
    '2026-12-01 00:00:00+07'::timestamptz,
    'Phiếu nhập mẫu cho các hàng hóa demo.', '{}', v_lines
  );
end;
$$;

commit;
