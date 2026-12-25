begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('94000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'first-batch-owner@flower-test.local', '{}', '{}', now(), now()),
       ('94000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'first-batch-staff@flower-test.local', '{}', '{}', now(), now());
update public.profiles set role = 'OWNER', is_active = true where user_id = '94000000-0000-4000-8000-000000000001';
update public.profiles set role = 'EMPLOYEE', is_active = true where user_id = '94000000-0000-4000-8000-000000000002';
insert into public.inventory_items (id, kind, name, category, unit)
values ('94000000-0000-4000-8000-000000000003', 'material', 'First batch stem', 'test', 'stem'),
       ('94000000-0000-4000-8000-000000000004', 'material', 'First batch wrap', 'test', 'sheet');
insert into public.materials (item_id, usage_mode) values
('94000000-0000-4000-8000-000000000003', 'recipe'), ('94000000-0000-4000-8000-000000000004', 'flexible');
insert into public.stock_balances (item_id, quantity, cost_per_unit) values
('94000000-0000-4000-8000-000000000003', 20, 5000), ('94000000-0000-4000-8000-000000000004', 10, 2000);

select set_config('request.jwt.claim.sub', '94000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select lives_ok($$select public.create_and_make_product(
  '94100000-0000-4000-8000-000000000001', 'First batch bouquet', 'bó', 50000, '{}', 2, null,
  '[{"material_id":"94000000-0000-4000-8000-000000000003","quantity_used":4}]',
  '[{"material_id":"94000000-0000-4000-8000-000000000004","quantity_used":1,"reason":"Gói bó hoa"}]')$$,
  'create product and first batch together');
select is((select count(*) from public.inventory_items where name = 'First batch bouquet'), 1::bigint, 'one catalog product created');
select is((select b.quantity from public.stock_balances b join public.inventory_items i on i.id = b.item_id where i.name = 'First batch bouquet'), 2::numeric, 'first batch increases product stock');
select is((select quantity from public.stock_balances where item_id = '94000000-0000-4000-8000-000000000003'), 16::numeric, 'recipe stock deducted');
select is((select quantity from public.stock_balances where item_id = '94000000-0000-4000-8000-000000000004'), 9::numeric, 'flexible stock deducted');
select is((select quantity_per_output from public.get_latest_product_materials() where output_product_id = (select id from public.inventory_items where name = 'First batch bouquet') and usage_mode = 'recipe'), 2::numeric, 'recipe normalized per product for next batch');
select is((select quantity_per_output from public.get_latest_product_materials() where output_product_id = (select id from public.inventory_items where name = 'First batch bouquet') and usage_mode = 'flexible'), 0.5::numeric, 'flexible use normalized per product');
select lives_ok($$select public.create_and_make_product(
  '94100000-0000-4000-8000-000000000001', 'First batch bouquet', 'bó', 50000, '{}', 2, null,
  '[{"material_id":"94000000-0000-4000-8000-000000000003","quantity_used":4}]',
  '[{"material_id":"94000000-0000-4000-8000-000000000004","quantity_used":1,"reason":"Gói bó hoa"}]')$$,
  'same request replays safely');
select is((select count(*) from public.inventory_items where name = 'First batch bouquet'), 1::bigint, 'replay creates no duplicate product');
select is((select quantity from public.stock_balances where item_id = '94000000-0000-4000-8000-000000000003'), 16::numeric, 'replay does not deduct materials twice');
select throws_ok($$select public.create_and_make_product(
  '94100000-0000-4000-8000-000000000001', 'Changed bouquet', 'bó', 50000, '{}', 2, null,
  '[{"material_id":"94000000-0000-4000-8000-000000000003","quantity_used":4}]', '[]')$$,
  '22023', 'Idempotency key has a different payload', 'changed request is rejected');
select throws_ok($$select public.create_and_make_product(
  '94100000-0000-4000-8000-000000000002', 'Failed first batch', 'bó', 50000, '{}', 2, null,
  '[{"material_id":"94000000-0000-4000-8000-000000000003","quantity_used":4}]',
  '[{"material_id":"94000000-0000-4000-8000-000000000004","quantity_used":100,"reason":"Not enough wrap"}]')$$,
  '23514', 'Insufficient flexible-material stock', 'insufficient later input rolls back whole operation');
select is((select count(*) from public.inventory_items where name = 'Failed first batch'), 0::bigint, 'failed batch leaves no empty product');
select is((select quantity from public.stock_balances where item_id = '94000000-0000-4000-8000-000000000003'), 16::numeric, 'earlier material deduction rolled back');
select is((select count(*) from public.production_runs where idempotency_key = '94100000-0000-4000-8000-000000000002'), 0::bigint, 'failed production leaves no run');
select set_config('request.jwt.claim.sub', '94000000-0000-4000-8000-000000000002', true);
select lives_ok($$select public.create_and_make_product(
  '94100000-0000-4000-8000-000000000003', 'Staff bouquet', 'bó', 50000, '{}', 1, null,
  '[{"material_id":"94000000-0000-4000-8000-000000000003","quantity_used":2}]', '[]')$$,
  'active employee can create a product and its first batch');
select is((select quantity from public.stock_balances where item_id = (
  select id from public.inventory_items where name = 'Staff bouquet')), 1::numeric,
  'employee-created product has its first batch in stock');
select is((select quantity from public.stock_balances where item_id = '94000000-0000-4000-8000-000000000003'), 14::numeric,
  'employee creation consumes recipe stock');
select * from finish();
rollback;
