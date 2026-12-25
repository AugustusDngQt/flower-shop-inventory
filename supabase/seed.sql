-- Demo data for the flower shop UI. Create the login-capable demo Auth users first
-- with `pnpm seed:demo`; Supabase Auth users must be created through its Auth API.
-- No image objects or image paths are seeded.
begin;

create temporary table demo_seed_users on commit drop as
select
  (select id from auth.users where email = 'admin@flower-demo.example.com' limit 1) as admin_id,
  (select id from auth.users where email = 'thanh.thanh@flower-demo.example.com' limit 1) as staff_id,
  (select id from auth.users where email = 'thanh.huong@flower-demo.example.com' limit 1) as staff2_id;

do $$
begin
  if (select admin_id is null or staff_id is null or staff2_id is null from demo_seed_users) then
    raise exception 'Run pnpm seed:demo to create all three Auth accounts before applying the seed';
  end if;
end;
$$;

insert into public.profiles (user_id, email, display_name, role, is_active)
select admin_id, 'admin@flower-demo.example.com', 'Admin', 'OWNER', true from demo_seed_users
union all
select staff_id, 'thanh.thanh@flower-demo.example.com', 'Thanh Thanh', 'EMPLOYEE', true from demo_seed_users
union all
select staff2_id, 'thanh.huong@flower-demo.example.com', 'Thanh Hương', 'EMPLOYEE', true from demo_seed_users
on conflict (user_id) do update set
  email = excluded.email,
  display_name = excluded.display_name,
  role = excluded.role,
  is_active = excluded.is_active,
  updated_at = now();

insert into public.inventory_items (id, kind, sku, name, category, unit, low_stock_threshold, notes, is_active, image_paths)
values
  ('10000000-0000-4000-8000-000000000001', 'material', 'FL-ROSE-RED', 'Hoa hồng đỏ Ecuador', 'Hoa hồng', 'cành', 35, 'Bông lớn, cánh dày; hàng về mỗi sáng thứ Hai và thứ Năm.', true, '{}'),
  ('10000000-0000-4000-8000-000000000002', 'material', 'FL-ROSE-PINK', 'Hoa hồng pastel', 'Hoa hồng', 'cành', 24, 'Tông hồng phấn, phù hợp bó sinh nhật.', true, '{}'),
  ('10000000-0000-4000-8000-000000000003', 'material', 'FL-TULIP-WHT', 'Tulip trắng', 'Hoa nhập khẩu', 'cành', 20, 'Bảo quản mát, cắt gốc mỗi ngày.', true, '{}'),
  ('10000000-0000-4000-8000-000000000004', 'material', 'FL-HYD-BLU', 'Cẩm tú cầu xanh', 'Hoa nhập khẩu', 'bông', 10, 'Bông lớn; kiểm tra độ ngậm nước trước khi cắm.', true, '{}'),
  ('10000000-0000-4000-8000-000000000005', 'material', 'FL-SUN-YEL', 'Hướng dương vàng', 'Hoa theo mùa', 'cành', 18, 'Thu hoạch trong ngày, cành dài.', true, '{}'),
  ('10000000-0000-4000-8000-000000000006', 'material', 'FL-CARN-PNK', 'Cẩm chướng hồng', 'Hoa theo mùa', 'cành', 25, 'Cánh bền, nhiều lớp.', true, '{}'),
  ('10000000-0000-4000-8000-000000000007', 'material', 'FL-LISI-WHT', 'Cát tường trắng', 'Hoa theo mùa', 'cành', 16, 'Hoa nở chậm, hợp bó thanh lịch.', true, '{}'),
  ('10000000-0000-4000-8000-000000000008', 'material', 'GR-EUC-GRN', 'Lá khuynh diệp', 'Lá và phụ liệu', 'cành', 16, 'Lá thơm, dùng tạo nền cho bó hoa.', true, '{}'),
  ('10000000-0000-4000-8000-000000000009', 'material', 'GR-BAB-WHT', 'Baby trắng', 'Lá và phụ liệu', 'bó nhỏ', 12, 'Hoa điểm, tách nhẹ trước khi cắm.', true, '{}'),
  ('10000000-0000-4000-8000-000000000010', 'material', 'PK-PAPER-KRF', 'Giấy gói kraft', 'Giấy gói', 'tờ', 20, 'Khổ 58 × 58 cm, màu nâu sáng.', true, '{}'),
  ('10000000-0000-4000-8000-000000000011', 'material', 'PK-RIBBON-CRM', 'Ruy băng kem', 'Phụ kiện', 'mét', 12, 'Bản 2 cm, cuộn 20 m.', true, '{}'),
  ('10000000-0000-4000-8000-000000000012', 'material', 'PK-FOAM-GRN', 'Xốp cắm hoa xanh', 'Phụ kiện', 'miếng', 10, 'Ngâm nước trước khi sử dụng.', true, '{}'),
  ('10000000-0000-4000-8000-000000000013', 'product', 'FG-MORNING', 'Bó Sớm Mai', 'Bó hoa', 'bó', 3, 'Hồng pastel, baby và lá khuynh diệp; giấy kraft.', true, '{}'),
  ('10000000-0000-4000-8000-000000000014', 'product', 'FG-SUNNY', 'Bó Nắng Dịu', 'Bó hoa', 'bó', 2, 'Hướng dương phối cẩm chướng, phong cách tươi sáng.', true, '{}'),
  ('10000000-0000-4000-8000-000000000015', 'product', 'FG-TULIP', 'Bó Mây Trắng', 'Bó hoa', 'bó', 2, 'Tulip trắng, cẩm tú cầu xanh và giấy gói kem.', true, '{}'),
  ('10000000-0000-4000-8000-000000000016', 'product', 'FG-ROSE-RED', 'Bó Thương Mến', 'Bó hoa', 'bó', 2, 'Hoa hồng đỏ Ecuador và baby trắng.', true, '{}')
on conflict (id) do update set
  kind = excluded.kind, sku = excluded.sku, name = excluded.name, category = excluded.category,
  unit = excluded.unit, low_stock_threshold = excluded.low_stock_threshold, notes = excluded.notes,
  is_active = excluded.is_active, image_paths = '{}', updated_at = now();

insert into public.materials (item_id, usage_mode) values
  ('10000000-0000-4000-8000-000000000001', 'recipe'), ('10000000-0000-4000-8000-000000000002', 'recipe'),
  ('10000000-0000-4000-8000-000000000003', 'recipe'), ('10000000-0000-4000-8000-000000000004', 'recipe'),
  ('10000000-0000-4000-8000-000000000005', 'recipe'), ('10000000-0000-4000-8000-000000000006', 'recipe'),
  ('10000000-0000-4000-8000-000000000007', 'recipe'), ('10000000-0000-4000-8000-000000000008', 'recipe'),
  ('10000000-0000-4000-8000-000000000009', 'recipe'), ('10000000-0000-4000-8000-000000000010', 'recipe'),
  ('10000000-0000-4000-8000-000000000011', 'flexible'), ('10000000-0000-4000-8000-000000000012', 'flexible')
on conflict (item_id) do update set usage_mode = excluded.usage_mode;

insert into public.products (item_id, price_per_unit, is_sellable) values
  ('10000000-0000-4000-8000-000000000013', 420000, true), ('10000000-0000-4000-8000-000000000014', 320000, true),
  ('10000000-0000-4000-8000-000000000015', 520000, true), ('10000000-0000-4000-8000-000000000016', 590000, true)
on conflict (item_id) do update set price_per_unit = excluded.price_per_unit, is_sellable = excluded.is_sellable;

insert into public.stock_balances (item_id, quantity, cost_per_unit) values
  ('10000000-0000-4000-8000-000000000001', 128, 10500), ('10000000-0000-4000-8000-000000000002', 54, 9000),
  ('10000000-0000-4000-8000-000000000003', 39, 18000), ('10000000-0000-4000-8000-000000000004', 17, 42000),
  ('10000000-0000-4000-8000-000000000005', 62, 7500), ('10000000-0000-4000-8000-000000000006', 86, 5500),
  ('10000000-0000-4000-8000-000000000007', 31, 11000), ('10000000-0000-4000-8000-000000000008', 12, 4000),
  ('10000000-0000-4000-8000-000000000009', 23, 18000), ('10000000-0000-4000-8000-000000000010', 48, 3500),
  ('10000000-0000-4000-8000-000000000011', 7, 2500), ('10000000-0000-4000-8000-000000000012', 34, 12000),
  ('10000000-0000-4000-8000-000000000013', 7, 168000), ('10000000-0000-4000-8000-000000000014', 5, 112000),
  ('10000000-0000-4000-8000-000000000015', 3, 205000), ('10000000-0000-4000-8000-000000000016', 4, 232000)
on conflict (item_id) do update set quantity = excluded.quantity, cost_per_unit = excluded.cost_per_unit, updated_at = now();

insert into public.purchase_receipts (
  id, received_at, note, status, idempotency_key, created_by, created_at, posted_at
) values
  ('20000000-0000-4000-8000-000000000001', now() - interval '1 day', 'Hoa tươi đầu tuần, đã kiểm tra cánh và cuống.', 'posted', '21000000-0000-4000-8000-000000000001', (select admin_id from demo_seed_users), now() - interval '1 day', now() - interval '1 day'),
  ('20000000-0000-4000-8000-000000000002', now() - interval '4 days', 'Đợt hoa nhập khẩu bảo quản lạnh.', 'posted', '21000000-0000-4000-8000-000000000002', (select admin_id from demo_seed_users), now() - interval '4 days', now() - interval '4 days'),
  ('20000000-0000-4000-8000-000000000003', now() - interval '9 days', 'Bổ sung hoa theo mùa và lá phụ liệu.', 'posted', '21000000-0000-4000-8000-000000000003', (select staff_id from demo_seed_users), now() - interval '9 days', now() - interval '9 days'),
  ('20000000-0000-4000-8000-000000000004', now() - interval '16 days', 'Giấy gói và phụ kiện đóng bó.', 'posted', '21000000-0000-4000-8000-000000000004', (select admin_id from demo_seed_users), now() - interval '16 days', now() - interval '16 days')
on conflict (id) do update set
  received_at = excluded.received_at,
  note = excluded.note, status = excluded.status, posted_at = excluded.posted_at;

insert into public.purchase_receipt_lines (
  id, receipt_id, material_id, product_name_snapshot, stock_unit_snapshot, line_position,
  purchase_quantity, purchase_unit, conversion_factor, received_quantity_base,
  unit_price_purchase, unit_cost_base
) values
  ('22000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Hoa hồng đỏ Ecuador', 'cành', 1, 50, 'cành', 1, 50, 10500, 10500),
  ('22000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Hoa hồng pastel', 'cành', 2, 30, 'cành', 1, 30, 9000, 9000),
  ('22000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'Hướng dương vàng', 'cành', 3, 24, 'cành', 1, 24, 7500, 7500),
  ('22000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', 'Tulip trắng', 'cành', 1, 24, 'cành', 1, 24, 18000, 18000),
  ('22000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'Cẩm tú cầu xanh', 'bông', 2, 10, 'bông', 1, 10, 42000, 42000),
  ('22000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000006', 'Cẩm chướng hồng', 'cành', 1, 40, 'cành', 1, 40, 5500, 5500),
  ('22000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000007', 'Cát tường trắng', 'cành', 2, 20, 'cành', 1, 20, 11000, 11000),
  ('22000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000010', 'Giấy gói kraft', 'tờ', 1, 30, 'tờ', 1, 30, 3500, 3500),
  ('22000000-0000-4000-8000-000000000009', '20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000011', 'Ruy băng kem', 'mét', 2, 20, 'mét', 1, 20, 2500, 2500)
on conflict (id) do update set
  receipt_id = excluded.receipt_id, material_id = excluded.material_id,
  product_name_snapshot = excluded.product_name_snapshot,
  stock_unit_snapshot = excluded.stock_unit_snapshot,
  purchase_quantity = excluded.purchase_quantity, purchase_unit = excluded.purchase_unit,
  conversion_factor = excluded.conversion_factor,
  received_quantity_base = excluded.received_quantity_base,
  line_position = excluded.line_position,
  unit_price_purchase = excluded.unit_price_purchase, unit_cost_base = excluded.unit_cost_base;

insert into public.product_recipes (id, output_product_id, output_quantity, updated_by)
values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000013', 1, (select admin_id from demo_seed_users)),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000014', 1, (select admin_id from demo_seed_users)),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000015', 1, (select admin_id from demo_seed_users)),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000016', 1, (select admin_id from demo_seed_users))
on conflict (output_product_id) do update set
  output_quantity = excluded.output_quantity,
  updated_by = excluded.updated_by,
  updated_at = now();

insert into public.product_recipe_lines (id, recipe_id, input_product_id, input_name_snapshot, input_unit_snapshot, quantity_per_output)
values
  ('31000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Hoa hồng pastel', 'cành', 8),
  ('31000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000008', 'Lá khuynh diệp', 'cành', 3),
  ('31000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000009', 'Baby trắng', 'bó nhỏ', 1),
  ('31000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000010', 'Giấy gói kraft', 'tờ', 1),
  ('31000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000005', 'Hướng dương vàng', 'cành', 5),
  ('31000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000006', 'Cẩm chướng hồng', 'cành', 5),
  ('31000000-0000-4000-8000-000000000008', '30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000008', 'Lá khuynh diệp', 'cành', 2),
  ('31000000-0000-4000-8000-000000000009', '30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000010', 'Giấy gói kraft', 'tờ', 1),
  ('31000000-0000-4000-8000-000000000010', '30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', 'Tulip trắng', 'cành', 7),
  ('31000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004', 'Cẩm tú cầu xanh', 'bông', 1),
  ('31000000-0000-4000-8000-000000000012', '30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000009', 'Baby trắng', 'bó nhỏ', 1),
  ('31000000-0000-4000-8000-000000000013', '30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000010', 'Giấy gói kraft', 'tờ', 1),
  ('31000000-0000-4000-8000-000000000014', '30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'Hoa hồng đỏ Ecuador', 'cành', 10),
  ('31000000-0000-4000-8000-000000000015', '30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000009', 'Baby trắng', 'bó nhỏ', 1),
  ('31000000-0000-4000-8000-000000000016', '30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000010', 'Giấy gói kraft', 'tờ', 1)
on conflict (recipe_id, input_product_id) do update set
  input_name_snapshot = excluded.input_name_snapshot,
  input_unit_snapshot = excluded.input_unit_snapshot,
  quantity_per_output = excluded.quantity_per_output;

insert into public.production_runs (
  id, output_product_id, output_name_snapshot, output_unit_snapshot,
  output_quantity, status, idempotency_key, note, created_by, created_at,
  posted_at, total_cost, unit_cost
) values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000013', 'Bó Sớm Mai', 'bó', 2, 'posted', '41000000-0000-4000-8000-000000000001', 'Hai bó đặt trước buổi sáng.', (select staff_id from demo_seed_users), now() - interval '5 days', now() - interval '5 days', 336000, 168000),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000014', 'Bó Nắng Dịu', 'bó', 3, 'posted', '41000000-0000-4000-8000-000000000002', 'Mẻ nhỏ cho quầy cuối tuần.', (select staff_id from demo_seed_users), now() - interval '3 days', now() - interval '3 days', 336000, 112000),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000016', 'Bó Thương Mến', 'bó', 2, 'posted', '41000000-0000-4000-8000-000000000003', 'Mẻ quà tặng theo yêu cầu.', (select admin_id from demo_seed_users), now() - interval '1 day', now() - interval '1 day', 464000, 232000),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000015', 'Bó Mây Trắng', 'bó', 1, 'posted', '41000000-0000-4000-8000-000000000004', 'Làm mới trong ngày.', (select staff_id from demo_seed_users), now() - interval '2 hours', now() - interval '2 hours', 205000, 205000)
on conflict (id) do update set
  output_product_id = excluded.output_product_id,
  output_name_snapshot = excluded.output_name_snapshot,
  output_unit_snapshot = excluded.output_unit_snapshot,
  output_quantity = excluded.output_quantity, status = excluded.status,
  note = excluded.note, created_by = excluded.created_by,
  created_at = excluded.created_at, posted_at = excluded.posted_at,
  total_cost = excluded.total_cost, unit_cost = excluded.unit_cost;

insert into public.production_run_lines (
  id, production_run_id, input_product_id, input_name_snapshot,
  input_unit_snapshot, quantity_used, unit_cost_snapshot, total_cost
) values
  ('42000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Hoa hồng pastel', 'cành', 16, 9000, 144000),
  ('42000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000008', 'Lá khuynh diệp', 'cành', 6, 4000, 24000),
  ('42000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000009', 'Baby trắng', 'bó nhỏ', 2, 18000, 36000),
  ('42000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000005', 'Hướng dương vàng', 'cành', 15, 7500, 112500),
  ('42000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000006', 'Cẩm chướng hồng', 'cành', 15, 5500, 82500),
  ('42000000-0000-4000-8000-000000000006', '40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Hoa hồng đỏ Ecuador', 'cành', 20, 10500, 210000),
  ('42000000-0000-4000-8000-000000000007', '40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000009', 'Baby trắng', 'bó nhỏ', 2, 18000, 36000),
  ('42000000-0000-4000-8000-000000000008', '40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000003', 'Tulip trắng', 'cành', 7, 18000, 126000),
  ('42000000-0000-4000-8000-000000000009', '40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', 'Cẩm tú cầu xanh', 'bông', 1, 42000, 42000)
on conflict (id) do update set
  production_run_id = excluded.production_run_id,
  input_product_id = excluded.input_product_id,
  input_name_snapshot = excluded.input_name_snapshot,
  input_unit_snapshot = excluded.input_unit_snapshot,
  quantity_used = excluded.quantity_used,
  unit_cost_snapshot = excluded.unit_cost_snapshot,
  total_cost = excluded.total_cost;

insert into public.sales (
  id, sold_at, status, idempotency_key, note, created_by, production_run_id,
  created_at, posted_at, subtotal, discount_amount, total_amount, total_cost, gross_profit
) values
  ('50000000-0000-4000-8000-000000000001', now() - interval '6 days', 'posted', '51000000-0000-4000-8000-000000000001', 'Khách ghé mua bó tặng sinh nhật.', (select staff_id from demo_seed_users), null, now() - interval '6 days', now() - interval '6 days', 420000, 20000, 400000, 168000, 232000),
  ('50000000-0000-4000-8000-000000000002', now() - interval '5 days', 'posted', '51000000-0000-4000-8000-000000000002', 'Đơn đặt trước, nhận tại tiệm.', (select admin_id from demo_seed_users), '40000000-0000-4000-8000-000000000001', now() - interval '5 days', now() - interval '5 days', 840000, 40000, 800000, 336000, 464000),
  ('50000000-0000-4000-8000-000000000003', now() - interval '4 days', 'posted', '51000000-0000-4000-8000-000000000003', 'Bó hoa chúc mừng khai trương.', (select staff_id from demo_seed_users), null, now() - interval '4 days', now() - interval '4 days', 590000, 0, 590000, 232000, 358000),
  ('50000000-0000-4000-8000-000000000004', now() - interval '3 days', 'posted', '51000000-0000-4000-8000-000000000004', 'Khách mua bó và một cành hướng dương.', (select admin_id from demo_seed_users), '40000000-0000-4000-8000-000000000002', now() - interval '3 days', now() - interval '3 days', 336000, 16000, 320000, 112000, 208000),
  ('50000000-0000-4000-8000-000000000005', now() - interval '2 days', 'posted', '51000000-0000-4000-8000-000000000005', 'Đơn quà tặng kèm thiệp.', (select staff_id from demo_seed_users), null, now() - interval '2 days', now() - interval '2 days', 520000, 20000, 500000, 205000, 295000),
  ('50000000-0000-4000-8000-000000000006', now() - interval '1 day', 'posted', '51000000-0000-4000-8000-000000000006', 'Giao nội thành buổi chiều.', (select admin_id from demo_seed_users), '40000000-0000-4000-8000-000000000003', now() - interval '1 day', now() - interval '1 day', 590000, 30000, 560000, 232000, 328000),
  ('50000000-0000-4000-8000-000000000007', now() - interval '5 hours', 'posted', '51000000-0000-4000-8000-000000000007', 'Bó hoa cảm ơn.', (select staff_id from demo_seed_users), null, now() - interval '5 hours', now() - interval '5 hours', 420000, 0, 420000, 168000, 252000),
  ('50000000-0000-4000-8000-000000000008', now() - interval '2 hours', 'posted', '51000000-0000-4000-8000-000000000008', 'Đơn trong ngày, khách nhận tại quầy.', (select admin_id from demo_seed_users), '40000000-0000-4000-8000-000000000004', now() - interval '2 hours', now() - interval '2 hours', 520000, 20000, 500000, 205000, 295000)
on conflict (id) do update set
  sold_at = excluded.sold_at, status = excluded.status, note = excluded.note,
  created_by = excluded.created_by, production_run_id = excluded.production_run_id,
  created_at = excluded.created_at, posted_at = excluded.posted_at,
  subtotal = excluded.subtotal, discount_amount = excluded.discount_amount,
  total_amount = excluded.total_amount, total_cost = excluded.total_cost,
  gross_profit = excluded.gross_profit;

insert into public.sale_lines (
  id, sale_id, product_id, product_name_snapshot, unit_snapshot,
  quantity, unit_price, subtotal, allocated_discount, revenue,
  unit_cost_snapshot, total_cost, gross_profit
) values
  ('52000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000013', 'Bó Sớm Mai', 'bó', 1, 420000, 420000, 20000, 400000, 168000, 168000, 232000),
  ('52000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000013', 'Bó Sớm Mai', 'bó', 2, 420000, 840000, 40000, 800000, 168000, 336000, 464000),
  ('52000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000016', 'Bó Thương Mến', 'bó', 1, 590000, 590000, 0, 590000, 232000, 232000, 358000),
  ('52000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000014', 'Bó Nắng Dịu', 'bó', 1, 336000, 336000, 16000, 320000, 112000, 112000, 208000),
  ('52000000-0000-4000-8000-000000000005', '50000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000015', 'Bó Mây Trắng', 'bó', 1, 520000, 520000, 20000, 500000, 205000, 205000, 295000),
  ('52000000-0000-4000-8000-000000000006', '50000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000016', 'Bó Thương Mến', 'bó', 1, 590000, 590000, 30000, 560000, 232000, 232000, 328000),
  ('52000000-0000-4000-8000-000000000007', '50000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000013', 'Bó Sớm Mai', 'bó', 1, 420000, 420000, 0, 420000, 168000, 168000, 252000),
  ('52000000-0000-4000-8000-000000000008', '50000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000015', 'Bó Mây Trắng', 'bó', 1, 520000, 520000, 20000, 500000, 205000, 205000, 295000)
on conflict (id) do update set
  sale_id = excluded.sale_id, product_id = excluded.product_id,
  product_name_snapshot = excluded.product_name_snapshot,
  unit_snapshot = excluded.unit_snapshot, quantity = excluded.quantity,
  unit_price = excluded.unit_price, subtotal = excluded.subtotal,
  allocated_discount = excluded.allocated_discount, revenue = excluded.revenue,
  unit_cost_snapshot = excluded.unit_cost_snapshot,
  total_cost = excluded.total_cost, gross_profit = excluded.gross_profit;

insert into public.operating_expenses (id, idempotency_key, expense_date, category, amount, description, created_by, created_at)
values
  ('60000000-0000-4000-8000-000000000001', '61000000-0000-4000-8000-000000000001', current_date, 'delivery', 85000, 'Giao hoa nội thành trong ngày', (select admin_id from demo_seed_users), now() - interval '3 hours'),
  ('60000000-0000-4000-8000-000000000002', '61000000-0000-4000-8000-000000000002', current_date - 1, 'utilities', 120000, 'Điện và nước bảo quản hoa', (select admin_id from demo_seed_users), now() - interval '1 day'),
  ('60000000-0000-4000-8000-000000000003', '61000000-0000-4000-8000-000000000003', current_date - 3, 'delivery', 65000, 'Phí giao đơn đặt trước', (select admin_id from demo_seed_users), now() - interval '3 days'),
  ('60000000-0000-4000-8000-000000000004', '61000000-0000-4000-8000-000000000004', current_date - 7, 'wages', 450000, 'Ca phụ gói hoa cuối tuần', (select admin_id from demo_seed_users), now() - interval '7 days'),
  ('60000000-0000-4000-8000-000000000005', '61000000-0000-4000-8000-000000000005', current_date - 14, 'rent', 6500000, 'Tiền thuê mặt bằng tháng này', (select admin_id from demo_seed_users), now() - interval '14 days'),
  ('60000000-0000-4000-8000-000000000006', '61000000-0000-4000-8000-000000000006', current_date - 20, 'fees', 48000, 'Phí thanh toán và ngân hàng', (select admin_id from demo_seed_users), now() - interval '20 days')
on conflict (id) do update set
  expense_date = excluded.expense_date, category = excluded.category,
  amount = excluded.amount, description = excluded.description,
  created_by = excluded.created_by, created_at = excluded.created_at;

-- A couple of non-sale material uses and one recorded spoilage entry make the
-- report's additional cost lines visible without inventing image records.
insert into public.manual_supply_uses (
  id, idempotency_key, product_id, product_name_snapshot, unit_snapshot,
  quantity_used, reason, unit_cost_snapshot, total_cost, created_by, created_at
) values
  ('70000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000011', 'Ruy băng kem', 'mét', 2, 'Buộc nơ trang trí quầy', 2500, 5000, (select staff_id from demo_seed_users), now() - interval '2 days'),
  ('70000000-0000-4000-8000-000000000002', '71000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000012', 'Xốp cắm hoa xanh', 'miếng', 1, 'Cắm hoa mẫu trưng bày', 12000, 12000, (select staff_id from demo_seed_users), now() - interval '6 hours')
on conflict (id) do update set
  product_id = excluded.product_id, product_name_snapshot = excluded.product_name_snapshot,
  unit_snapshot = excluded.unit_snapshot, quantity_used = excluded.quantity_used,
  reason = excluded.reason, unit_cost_snapshot = excluded.unit_cost_snapshot,
  total_cost = excluded.total_cost, created_by = excluded.created_by,
  created_at = excluded.created_at;

insert into public.inventory_movements (
  id, item_id, item_name_snapshot, unit_snapshot, movement_type,
  quantity_delta, unit_cost_snapshot, total_cost_snapshot, actor_id,
  reason, reference_type, reference_id, created_at
)
select
  ('80000000-0000-4000-8000-' || lpad((row_number() over (order by receipts.received_at))::text, 12, '0'))::uuid,
  lines.material_id, lines.product_name_snapshot, lines.stock_unit_snapshot,
  'receipt', lines.received_quantity_base, lines.unit_cost_base,
  round(lines.received_quantity_base * lines.unit_cost_base, 2), receipts.created_by,
  null, 'purchase_receipt', receipts.id, receipts.received_at
from public.purchase_receipts receipts
join public.purchase_receipt_lines lines on lines.receipt_id = receipts.id
where receipts.id between '20000000-0000-4000-8000-000000000001'::uuid and '20000000-0000-4000-8000-000000000004'::uuid
on conflict (id) do nothing;

insert into public.inventory_movements (
  id, item_id, item_name_snapshot, unit_snapshot, movement_type,
  quantity_delta, unit_cost_snapshot, total_cost_snapshot, actor_id,
  reason, reference_type, reference_id, created_at
)
select
  ('81000000-0000-4000-8000-' || lpad((row_number() over (order by runs.created_at, lines.id))::text, 12, '0'))::uuid,
  lines.input_product_id, lines.input_name_snapshot, lines.input_unit_snapshot,
  'production_input', -lines.quantity_used, lines.unit_cost_snapshot,
  lines.total_cost, runs.created_by, runs.note, 'production_run', runs.id, runs.created_at
from public.production_runs runs
join public.production_run_lines lines on lines.production_run_id = runs.id
where runs.id between '40000000-0000-4000-8000-000000000001'::uuid and '40000000-0000-4000-8000-000000000004'::uuid
on conflict (id) do nothing;

insert into public.inventory_movements (
  id, item_id, item_name_snapshot, unit_snapshot, movement_type,
  quantity_delta, unit_cost_snapshot, total_cost_snapshot, actor_id,
  reference_type, reference_id, created_at
)
select
  ('82000000-0000-4000-8000-' || lpad((row_number() over (order by created_at))::text, 12, '0'))::uuid,
  output_product_id, output_name_snapshot, output_unit_snapshot, 'production_output',
  output_quantity, unit_cost, total_cost, created_by, 'production_run', id, created_at
from public.production_runs
where id between '40000000-0000-4000-8000-000000000001'::uuid and '40000000-0000-4000-8000-000000000004'::uuid
on conflict (id) do nothing;

insert into public.inventory_movements (
  id, item_id, item_name_snapshot, unit_snapshot, movement_type,
  quantity_delta, unit_cost_snapshot, total_cost_snapshot, actor_id,
  reference_type, reference_id, created_at
)
select
  ('83000000-0000-4000-8000-' || lpad((row_number() over (order by sales.sold_at))::text, 12, '0'))::uuid,
  lines.product_id, lines.product_name_snapshot, lines.unit_snapshot, 'sale',
  -lines.quantity, lines.unit_cost_snapshot, lines.total_cost, sales.created_by,
  'sale', sales.id, sales.sold_at
from public.sales
join public.sale_lines lines on lines.sale_id = sales.id
where sales.id between '50000000-0000-4000-8000-000000000001'::uuid and '50000000-0000-4000-8000-000000000008'::uuid
on conflict (id) do nothing;

insert into public.inventory_movements (
  id, item_id, item_name_snapshot, unit_snapshot, movement_type,
  quantity_delta, unit_cost_snapshot, total_cost_snapshot, actor_id,
  reason, reference_type, reference_id, created_at
) values
  ('84000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000008', 'Lá khuynh diệp', 'cành', 'waste', -2, 4000, 8000, (select admin_id from demo_seed_users), 'Lá dập trong lúc bảo quản', 'stock_adjustment', null, now() - interval '1 day'),
  ('84000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000011', 'Ruy băng kem', 'mét', 'flexible_use', -2, 2500, 5000, (select staff_id from demo_seed_users), 'Buộc nơ trang trí quầy', 'manual_supply_use', '70000000-0000-4000-8000-000000000001', now() - interval '2 days'),
  ('84000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000012', 'Xốp cắm hoa xanh', 'miếng', 'flexible_use', -1, 12000, 12000, (select staff_id from demo_seed_users), 'Cắm hoa mẫu trưng bày', 'manual_supply_use', '70000000-0000-4000-8000-000000000002', now() - interval '6 hours')
on conflict (id) do nothing;

-- Earlier SQL-only placeholders may still own immutable audit rows, so keep
-- those Auth records for referential integrity but remove them from app access.
delete from public.profiles
where user_id in (
  '00000000-0000-4000-8000-000000000001'::uuid,
  '00000000-0000-4000-8000-000000000002'::uuid
) or email in ('owner@flower-demo.example.com', 'staff@flower-demo.example.com');

commit;
