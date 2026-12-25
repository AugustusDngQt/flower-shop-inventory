begin;

create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('90000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'l2-owner@flower-test.local', crypt('test-password', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"display_name":"L2 Owner"}', now(), now()),
  ('90000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'l2-staff@flower-test.local', crypt('test-password', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"display_name":"L2 Staff"}', now(), now()),
  ('90000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'l2-inactive@flower-test.local', crypt('test-password', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"display_name":"L2 Inactive"}', now(), now());
update public.profiles set role = 'OWNER', is_active = true where user_id = '90000000-0000-4000-8000-000000000001';
update public.profiles set role = 'EMPLOYEE', is_active = true where user_id = '90000000-0000-4000-8000-000000000002';
update public.profiles set role = 'EMPLOYEE', is_active = false where user_id = '90000000-0000-4000-8000-000000000003';

insert into public.inventory_items (id, kind, sku, name, category, unit, low_stock_threshold, is_active, image_paths) values
  ('91000000-0000-4000-8000-000000000001', 'material', 'L2-M1', 'Recipe stem', 'test', 'stem', 0, true, '{}'),
  ('91000000-0000-4000-8000-000000000002', 'material', 'L2-FLEX', 'Flexible wrap', 'test', 'meter', 0, true, '{}'),
  ('91000000-0000-4000-8000-000000000003', 'product', 'L2-P1', 'Finished bouquet', 'test', 'bouquet', 0, true, '{}'),
  ('91000000-0000-4000-8000-000000000004', 'product', 'L2-P2', 'Not sellable bouquet', 'test', 'bouquet', 0, true, '{}'),
  ('91000000-0000-4000-8000-000000000005', 'material', 'L2-M4', 'Order A stem', 'test', 'stem', 0, true, '{}'),
  ('91000000-0000-4000-8000-000000000006', 'material', 'L2-M5', 'Order B stem', 'test', 'stem', 0, true, '{}');
insert into public.materials (item_id, usage_mode) values
  ('91000000-0000-4000-8000-000000000001', 'recipe'),
  ('91000000-0000-4000-8000-000000000002', 'flexible'),
  ('91000000-0000-4000-8000-000000000005', 'recipe'),
  ('91000000-0000-4000-8000-000000000006', 'recipe');
insert into public.products (item_id, price_per_unit, is_sellable) values
  ('91000000-0000-4000-8000-000000000003', 50000, true),
  ('91000000-0000-4000-8000-000000000004', 0, false);
insert into public.stock_balances (item_id, quantity, cost_per_unit) values
  ('91000000-0000-4000-8000-000000000001', 10, 5000),
  ('91000000-0000-4000-8000-000000000002', 0, 0),
  ('91000000-0000-4000-8000-000000000003', 0, 0),
  ('91000000-0000-4000-8000-000000000004', 0, 0),
  ('91000000-0000-4000-8000-000000000005', 10, 5000),
  ('91000000-0000-4000-8000-000000000006', 10, 5000);

select set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated","email":"l2-owner@flower-test.local"}', true);
set local role authenticated;

select ok(not has_table_privilege('authenticated', 'public.stock_balances', 'UPDATE'), 'authenticated users cannot write shared balances directly');
select ok(not has_table_privilege('authenticated', 'public.inventory_items', 'INSERT'), 'authenticated users cannot write catalog rows directly');
select ok(not has_table_privilege('authenticated', 'public.inventory_movements', 'UPDATE'), 'authenticated users cannot rewrite the immutable ledger');
select lives_ok(
  $$select public.save_material(null, 'L2-SAVED', 'Saved supply', 'test', 'unit', 0.125, null, '{}', 'recipe')$$,
  'owner can create a material through the typed RPC'
);
select is((select low_stock_threshold from public.inventory_items where sku = 'L2-SAVED'), 0.13::numeric, 'typed material save applies the stock threshold scale');
select is((select kind from public.inventory_items where sku = 'L2-SAVED'), 'material', 'material save creates a material kind');
select is((select quantity from public.stock_balances where item_id = (select id from public.inventory_items where sku = 'L2-SAVED')), 0::numeric, 'new catalog items begin with zero stock');
select throws_ok(
  $$select public.save_product(null, 'L2-M1', 'Duplicate SKU', 'test', 'unit', 0, null, '{}', 10, true)$$,
  '23505', null, 'normalized SKU collisions are rejected'
);
select lives_ok(
  $$select public.save_product(null, 'L2-NEW-PRODUCT', 'New bouquet', 'test', 'bouquet', 0, null, '{}', 50000, true)$$,
  'owner can create a finished product through the typed RPC'
);
select is((select kind from public.inventory_items where sku = 'L2-NEW-PRODUCT'), 'product', 'product save creates a product kind');
select is((select is_sellable from public.products where item_id = (select id from public.inventory_items where sku = 'L2-NEW-PRODUCT')), true, 'product sellable flag is stored in its subtype');

select set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000002","role":"authenticated","email":"l2-staff@flower-test.local"}', true);
select throws_ok(
  $$select public.save_material(null, 'L2-STAFF', 'Staff edit', 'test', 'unit', 0, null, '{}', 'recipe')$$,
  '42501', 'Owner role required', 'employees cannot edit catalog metadata'
);
select lives_ok(
  $$select public.set_product_images('91000000-0000-4000-8000-000000000001', array['catalog/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg'])$$,
  'active employees can update image references'
);
select lives_ok(
  $$select public.post_goods_receipt(
    '92000000-0000-4000-8000-000000000001', '2026-12-20 10:00:00+07', 'mixed acceptance receipt', '{}',
    '[
      {"line_id":"92100000-0000-4000-8000-000000000001","material_id":"91000000-0000-4000-8000-000000000001","purchase_quantity":"2","purchase_unit":"pack","conversion_factor":"5","unit_price_purchase":"40000","waste_quantity_base":"0","waste_reason":null},
      {"line_id":"92100000-0000-4000-8000-000000000002","new_material":{"name":"Inline flexible supply","sku":"L2-M2","category":"test","unit":"unit","usage_mode":"flexible","low_stock_threshold":"0","notes":null},"purchase_quantity":"4","purchase_unit":"box","conversion_factor":"1","unit_price_purchase":"2000","waste_quantity_base":"0","waste_reason":null}
    ]'::jsonb
  )$$,
  'active staff can post a mixed receipt with inline material creation'
);
select is((select quantity from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000001'), 20::numeric, 'receipt adds gross converted quantity');
select is((select cost_per_unit from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000001'), 6500::numeric, 'receipt weighted average includes opening stock and all line value');
select is((select quantity from public.stock_balances where item_id = (select id from public.inventory_items where sku = 'L2-M2')), 4::numeric, 'inline material receives stock in the same transaction');
select is((select cost_per_unit from public.stock_balances where item_id = (select id from public.inventory_items where sku = 'L2-M2')), 2000::numeric, 'inline material receives the receipt-derived unit cost');
select is((select count(*) from public.inventory_movements where reference_type = 'purchase_receipt' and reference_id = (select id from public.purchase_receipts where idempotency_key = '92000000-0000-4000-8000-000000000001')), 2::bigint, 'mixed receipt writes one movement for each line');
select is((select count(distinct material_id) from public.purchase_receipt_lines where receipt_id = (select id from public.purchase_receipts where idempotency_key = '92000000-0000-4000-8000-000000000001')), 2::bigint, 'receipt retains a per-material line link');
select is((public.get_receipt_period_totals('2026-12-20', '2026-12-20', null) ->> 'totalSpend')::numeric, 88000::numeric, 'receipt period totals include both mixed lines');
select is((public.get_receipt_period_totals('2026-12-20', '2026-12-20', null) ->> 'receiptCount')::integer, 1, 'receipt period totals count the entire period');
select is((public.get_receipt_period_totals('2026-12-20', '2026-12-20', '91000000-0000-4000-8000-000000000001') ->> 'totalSpend')::numeric, 80000::numeric, 'material filter is applied before period totals');
select throws_ok(
  $$select public.post_goods_receipt('92000000-0000-4000-8000-000000000007', '2026-12-20 10:00:00+07', null, '{}', '[{"line_id":"92100000-0000-4000-8000-000000000007","material_id":"91000000-0000-4000-8000-000000000002","purchase_quantity":"1","purchase_unit":"unit","conversion_factor":"1","unit_price_purchase":"1","waste_quantity_base":"1","waste_reason":"damaged"}]'::jsonb)$$,
  '42501', 'Owner role required for receipt damage', 'employees cannot post material damage during receipt'
);
select lives_ok(
  $$select public.post_goods_receipt(
    '92000000-0000-4000-8000-000000000001', '2026-12-20 10:00:00+07', 'mixed acceptance receipt', '{}',
    '[
      {"line_id":"92100000-0000-4000-8000-000000000001","material_id":"91000000-0000-4000-8000-000000000001","purchase_quantity":"2","purchase_unit":"pack","conversion_factor":"5","unit_price_purchase":"40000","waste_quantity_base":"0","waste_reason":null},
      {"line_id":"92100000-0000-4000-8000-000000000002","new_material":{"name":"Inline flexible supply","sku":"L2-M2","category":"test","unit":"unit","usage_mode":"flexible","low_stock_threshold":"0","notes":null},"purchase_quantity":"4","purchase_unit":"box","conversion_factor":"1","unit_price_purchase":"2000","waste_quantity_base":"0","waste_reason":null}
    ]'::jsonb
  )$$,
  'same actor and receipt payload replay successfully'
);
select is((select quantity from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000001'), 20::numeric, 'receipt replay does not add stock twice');
select throws_ok(
  $$select public.post_goods_receipt('92000000-0000-4000-8000-000000000001', '2026-12-20 10:00:00+07', 'changed', '{}', '[{"line_id":"92100000-0000-4000-8000-000000000001","material_id":"91000000-0000-4000-8000-000000000001","purchase_quantity":"1","purchase_unit":"unit","conversion_factor":"1","unit_price_purchase":"1","waste_quantity_base":"0","waste_reason":null}]'::jsonb)$$,
  '23505', 'Idempotency key was committed with different content', 'changed payload conflicts with a committed receipt key'
);
select throws_ok(
  $$select public.post_goods_receipt('92000000-0000-4000-8000-000000000002', '2026-12-20 10:00:00+07', null, '{}', '[{"line_id":"92100000-0000-4000-8000-000000000003","material_id":"91000000-0000-4000-8000-000000000003","purchase_quantity":"1","purchase_unit":"unit","conversion_factor":"1","unit_price_purchase":"1","waste_quantity_base":"0","waste_reason":null}]'::jsonb)$$,
  '22023', 'Receipt target is a product', 'receipt rejects a product ID'
);
select throws_ok(
  $$select public.post_goods_receipt('92000000-0000-4000-8000-000000000003', '2026-12-20 10:00:00+07', null, '{}', '[{"line_id":"92100000-0000-4000-8000-000000000004","material_id":"91000000-0000-4000-8000-000000000001","purchase_quantity":"0.0001","purchase_unit":"unit","conversion_factor":"0.001","unit_price_purchase":"1","waste_quantity_base":"0","waste_reason":null}]'::jsonb)$$,
  '22023', 'Receipt quantities, conversion, price, or waste fields are invalid', 'receipt conversion rounding to zero is rejected'
);
select throws_ok(
  $$select public.post_goods_receipt('92000000-0000-4000-8000-000000000004', '2026-12-20 10:00:00+07', null, '{}', '[{"line_id":"92100000-0000-4000-8000-000000000005","new_material":{"name":"Collision","sku":"l2-m1","category":"test","unit":"unit","usage_mode":"recipe","low_stock_threshold":"0"},"purchase_quantity":"1","purchase_unit":"unit","conversion_factor":"1","unit_price_purchase":"1","waste_quantity_base":"0"}]'::jsonb)$$,
  '23505', 'SKU already exists', 'receipt rejects normalized duplicate SKU'
);

select lives_ok(
  $$select public.post_goods_receipt('92000000-0000-4000-8000-000000000005', '2026-12-21 10:00:00+07', null, '{}', '[
    {"line_id":"92100000-0000-4000-8000-000000000011","material_id":"91000000-0000-4000-8000-000000000005","purchase_quantity":"2","purchase_unit":"pack","conversion_factor":"5","unit_price_purchase":"40000","waste_quantity_base":"0"},
    {"line_id":"92100000-0000-4000-8000-000000000012","material_id":"91000000-0000-4000-8000-000000000005","purchase_quantity":"2","purchase_unit":"pack","conversion_factor":"5","unit_price_purchase":"30000","waste_quantity_base":"0"}
  ]'::jsonb)$$,
  'first repeated-material receipt posts two different prices'
);
select lives_ok(
  $$select public.post_goods_receipt('92000000-0000-4000-8000-000000000006', '2026-12-21 10:00:00+07', null, '{}', '[
    {"line_id":"92100000-0000-4000-8000-000000000021","material_id":"91000000-0000-4000-8000-000000000006","purchase_quantity":"2","purchase_unit":"pack","conversion_factor":"5","unit_price_purchase":"30000","waste_quantity_base":"0"},
    {"line_id":"92100000-0000-4000-8000-000000000022","material_id":"91000000-0000-4000-8000-000000000006","purchase_quantity":"2","purchase_unit":"pack","conversion_factor":"5","unit_price_purchase":"40000","waste_quantity_base":"0"}
  ]'::jsonb)$$,
  'reversed repeated-material receipt posts two different prices'
);
select is((select quantity from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000005'), 30::numeric, 'first order receives the same gross quantity');
select is((select quantity from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000006'), 30::numeric, 'reversed order receives the same gross quantity');
select is((select cost_per_unit from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000005'), 6333.3333::numeric, 'first line order produces the weighted average');
select is((select cost_per_unit from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000006'), 6333.3333::numeric, 'reversing receipt line order preserves weighted average');

select lives_ok(
  format(
    'select public.make_product(%L, %L, 2, %L, %L::jsonb, %L::jsonb)',
    '93000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000003', 'acceptance make',
    '[{"material_id":"91000000-0000-4000-8000-000000000001","quantity_used":4}]'::jsonb,
    jsonb_build_array(jsonb_build_object('material_id', (select id from public.inventory_items where sku = 'L2-M2'), 'quantity_used', 2, 'reason', 'production wrap'))
  ),
  'production consumes recipe and flexible materials and creates product stock'
);
select is((select quantity from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000001'), 16::numeric, 'production consumes recipe material only');
select is((select quantity from public.stock_balances where item_id = (select id from public.inventory_items where sku = 'L2-M2')), 2::numeric, 'production consumes flexible supply only');
select is((select quantity from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000003'), 2::numeric, 'production adds finished product stock');
select is((select unit_cost from public.production_runs where idempotency_key = '93000000-0000-4000-8000-000000000001'), 15000::numeric, 'production carries recipe and flexible material cost');
select lives_ok(
  $$select public.complete_sale('94000000-0000-4000-8000-000000000001', now(), 'acceptance sale', 0, '[{"product_id":"91000000-0000-4000-8000-000000000003","quantity":1,"unit_price":50000}]'::jsonb, '[]'::jsonb)$$,
  'sale accepts a sellable finished product'
);
select is((select quantity from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000003'), 1::numeric, 'sale deducts product stock');
select is((select total_amount from public.sales where idempotency_key = '94000000-0000-4000-8000-000000000001'), 50000::numeric, 'sale revenue snapshot is correct');
select is((select total_cost from public.sales where idempotency_key = '94000000-0000-4000-8000-000000000001'), 15000::numeric, 'sale cost snapshot is correct');
select is((select gross_profit from public.sales where idempotency_key = '94000000-0000-4000-8000-000000000001'), 35000::numeric, 'sale gross profit is correct');
select throws_ok(
  $$select public.complete_sale('94000000-0000-4000-8000-000000000002', now(), null, 0, '[{"product_id":"91000000-0000-4000-8000-000000000001","quantity":1,"unit_price":10}]'::jsonb, '[]'::jsonb)$$,
  '22023', 'Sale line is invalid or not sellable', 'sales reject a material ID'
);
select throws_ok(
  $$select public.complete_sale('94000000-0000-4000-8000-000000000003', now(), null, 0, '[{"product_id":"91000000-0000-4000-8000-000000000004","quantity":1,"unit_price":10}]'::jsonb, '[]'::jsonb)$$,
  '22023', 'Sale line is invalid or not sellable', 'sales reject a non-sellable product'
);
select throws_ok(
  $$select public.complete_sale('94000000-0000-4000-8000-000000000004', now(), null, 0, '[{"product_id":"91000000-0000-4000-8000-000000000003","quantity":99,"unit_price":10}]'::jsonb, '[]'::jsonb)$$,
  '23514', 'Insufficient product stock', 'sale rejects missing product stock'
);
select is((select count(*) from public.sales where idempotency_key = '94000000-0000-4000-8000-000000000004'), 0::bigint, 'failed sale rolls its sale row back');
select is((select count(*) from public.inventory_movements where reference_type = 'production_run' and reference_id = (select id from public.production_runs where idempotency_key = '93000000-0000-4000-8000-000000000001')) + (select count(*) from public.inventory_movements where reference_type = 'sale' and reference_id = (select id from public.sales where idempotency_key = '94000000-0000-4000-8000-000000000001')) + (select count(*) from public.inventory_movements where reference_type = 'purchase_receipt' and reference_id = (select id from public.purchase_receipts where idempotency_key = '92000000-0000-4000-8000-000000000001')), 6::bigint, 'acceptance lifecycle keeps six source-linked movements');

select set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated","email":"l2-owner@flower-test.local"}', true);
select throws_ok(
  format('select public.save_product_recipe(%L, 1, %L::jsonb)', '91000000-0000-4000-8000-000000000003',
    jsonb_build_array(jsonb_build_object('material_id',(select id from public.inventory_items where sku = 'L2-M2'),'quantity_per_output',1))),
  '22023', 'Recipe input must be an active recipe material', 'flexible materials cannot be saved as recipe inputs'
);
select lives_ok(
  format(
    'select public.post_goods_receipt(%L, %L, null, %L::text[], %L::jsonb)',
    '92000000-0000-4000-8000-000000000008', '2026-12-22 10:00:00+07', '{}',
    jsonb_build_array(jsonb_build_object('line_id','92100000-0000-4000-8000-000000000008',
      'material_id',(select id from public.inventory_items where sku = 'L2-M2'),
      'purchase_quantity','1','purchase_unit','unit','conversion_factor','1','unit_price_purchase','1000',
      'waste_quantity_base','1','waste_reason','damaged stock'))
  ),
  'owner can post damaged receipt lines with a required reason'
);
select is((public.get_receipt_period_totals('2026-12-22', '2026-12-22', null) ->> 'wasteReceiptCount')::integer, 1, 'waste period total counts damaged receipts');
select throws_ok(
  $$select public.post_stock_adjustment('96000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000003',-9,'too much waste',null)$$,
  '23514', 'Adjustment would make stock negative', 'stock adjustment rejects negative inventory'
);
select lives_ok(
  $$select public.post_stock_adjustment('96000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000004',2,'opening product count',10000)$$,
  'owner can post a positive count correction'
);
select is((select quantity from public.stock_balances where item_id = '91000000-0000-4000-8000-000000000004'), 2::numeric, 'count correction updates the shared balance');
select throws_ok(
  $$select public.set_inventory_item_active('91000000-0000-4000-8000-000000000003', false)$$,
  '23514', 'An item must have zero stock before archive', 'nonzero items cannot be archived'
);
select lives_ok(
  $$select public.set_inventory_item_active((select id from public.inventory_items where sku = 'L2-NEW-PRODUCT'), false)$$,
  'owner can archive a zero stock item'
);
select lives_ok(
  $$select public.set_inventory_item_active((select id from public.inventory_items where sku = 'L2-NEW-PRODUCT'), true)$$,
  'owner can restore an archived item'
);
select ok(not exists (
  select 1 from public.inventory_items item
  left join public.materials material on material.item_id = item.id
  left join public.products product on product.item_id = item.id
  left join public.stock_balances balance on balance.item_id = item.id
  group by item.id, item.kind
  having count(distinct material.item_id) + count(distinct product.item_id) <> 1 or count(distinct balance.item_id) <> 1
), 'all items have exactly one matching subtype and shared balance');

select set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000003","role":"authenticated","email":"l2-inactive@flower-test.local"}', true);
select throws_ok(
  $$select public.post_manual_supply_use('95000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002',1,'inactive access')$$,
  '42501', 'Active staff account required', 'inactive users cannot post stock use'
);

select throws_ok(
  $$update public.stock_balances set quantity = 99 where item_id = '91000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'direct balance updates remain denied'
);
select * from finish();
rollback;
