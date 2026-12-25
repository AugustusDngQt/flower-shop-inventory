import { expect, test, type Locator, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import {
  createTestMaterial,
  createTestProduct,
  getLatestSale,
  getProduct,
  getProductBySku,
  getProductMovements,
  login,
  testUsers,
} from './support/fixtures'
import { readLocalSupabaseConfig } from './support/local-supabase'

function getAdminClient() {
  const local = readLocalSupabaseConfig()
  return createClient(local.apiUrl, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function chooseSelectOption(page: Page, triggerSelector: string, value: string) {
  await page.locator(triggerSelector).click()
  const option = page.locator(`[data-slot="select-item"][data-value="${value}"]`)
  await option.scrollIntoViewIfNeeded()
  await option.click()
}

async function chooseLabeledOption(scope: Locator, label: string, value: string) {
  await scope.getByLabel(label, { exact: true }).click()
  await scope.page().getByRole('option', { name: value, exact: true }).click()
}

test('worked shared acceptance lifecycle reconciles UI, RPC, balances, movements, and profits', async ({ page }) => {
  test.setTimeout(90_000)
  const runtimeErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (!text.includes('Next.js encountered uncached data during prerendering or a navigation.')) {
      consoleErrors.push(text)
    }
  })

  const uid = crypto.randomUUID().slice(0, 8).toUpperCase()
  const m1Sku = `U3-M1-${uid}`
  const m2Sku = `U3-M2-${uid}`
  const p1Sku = `U3-P1-${uid}`

  const m1 = await createTestMaterial({
    name: `U3 Hồng Đà Lạt ${uid}`,
    sku: m1Sku,
    unit: 'cành',
    quantity: 10,
    costPerUnit: 5000,
    usageMode: 'recipe',
  })
  const p1 = await createTestProduct({
    name: `U3 Bó hoa Sớm mai ${uid}`,
    sku: p1Sku,
    unit: 'bó',
    quantity: 0,
    pricePerUnit: 50000,
    isSellable: true,
  })
  const neverReceived = await createTestMaterial({
    name: `U3 Chưa Nhập ${uid}`,
    sku: `U3-ZERO-${uid}`,
    unit: 'cuộn',
    quantity: 0,
    costPerUnit: 0,
    usageMode: 'flexible',
  })

  await login(page)

  // Goods shows never-received zero-stock materials and preselects M1 via Nhập thêm
  await page.goto('/goods')
  await expect(page.getByRole('heading', { name: neverReceived.name })).toBeVisible()
  await expect(page.getByText('Nhà cung cấp')).toHaveCount(0)

  const m1Card = page.locator('article').filter({ hasText: m1.name })
  await m1Card.getByRole('button', { name: 'Nhập thêm' }).click()
  const rxDialog = page.getByRole('dialog')
  await expect(rxDialog).toContainText(m1.name)
  await expect(rxDialog).toContainText('Tồn hiện tại: 10 cành')

  // Row 1: 2 bó x 5 cành @ 40,000
  const line1 = rxDialog.locator('fieldset').nth(0)
  await line1.getByLabel('Số lượng nhập').fill('2')
  await chooseLabeledOption(line1, 'Đơn vị mua', 'bó')
  await line1.getByLabel('Hệ số quy đổi').fill('5')
  await line1.getByLabel('Đơn giá mua (đ)').fill('40000')

  // Row 2: starts unselected, create inline M2 (4 tờ @ 2,000, flexible)
  await rxDialog.getByRole('button', { name: 'Thêm dòng' }).click()
  const line2 = rxDialog.locator('fieldset').nth(1)
  await expect(line2.locator('[data-slot="select-trigger"]').first()).toContainText('Chưa chọn hàng hóa…')
  await line2.getByRole('button', { name: 'Tạo hàng hóa mới' }).click()
  await line2.getByLabel('Tên hàng hóa mới').fill(`U3 Giấy gói ${uid}`)
  await line2.getByLabel('Mã SKU (tùy chọn)').fill(m2Sku)
  await line2.getByLabel('Số lượng nhập').fill('4')
  await chooseLabeledOption(line2, 'Đơn vị mua', 'tờ')
  await chooseLabeledOption(line2, 'Đơn vị lưu kho', 'tờ')
  await chooseLabeledOption(line2, 'Nhóm', 'E2E test')
  await chooseSelectOption(page, `#${await line2.locator('[data-slot="select-trigger"]').first().getAttribute('id')}`, 'flexible')
  await expect(line2.getByLabel('Hệ số quy đổi')).toHaveCount(0)
  await expect(line2.getByLabel('Ước tính dòng 2')).toContainText('Quy đổi: 4 tờ')
  await line2.getByLabel('Đơn giá mua (đ)').fill('2000')

  await rxDialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()
  await expect(rxDialog).toHaveCount(0)
  await expect(page.getByText(/Đã lưu phiếu nhập #/)).toBeVisible()

  expect(await getProduct(m1.id)).toEqual({ quantity: 20, costPerUnit: 6500 })
  const m2 = await getProductBySku(m2Sku)
  expect(m2.quantity).toBe(4)
  expect(m2.costPerUnit).toBe(2000)

  // Produce 2 P1 consuming 4 M1 and 2 M2
  await page.goto('/production')
  const p1Card = page.locator('article').filter({ hasText: p1.name })
  await p1Card.getByRole('button', { name: 'Thêm số lượng' }).click()
  const makeDialog = page.getByRole('dialog')
  await makeDialog.locator('#make-output-quantity').fill('2')
  const makeInMatId = await makeDialog.locator('button[id^="make-in-mat-"]').first().getAttribute('id')
  await chooseSelectOption(page, `#${makeInMatId}`, m1.id)
  await makeDialog.locator('input[id^="make-in-qty-"]').first().fill('4')
  await makeDialog.getByRole('button', { name: 'Thêm vật tư' }).click()
  const makeFlexMatId = await makeDialog.locator('button[id^="make-fl-mat-"]').first().getAttribute('id')
  await chooseSelectOption(page, `#${makeFlexMatId}`, m2.id)
  await makeDialog.locator('input[id^="make-fl-qty-"]').first().fill('2')
  await makeDialog.locator('input[id^="make-fl-reason-"]').first().fill('Bọc thành phẩm mẫu')
  await makeDialog.getByRole('button', { name: 'Thêm số lượng' }).click()

  await expect(makeDialog).toHaveCount(0)
  await expect(page.getByText(/Đã thêm sản phẩm vào kho/)).toBeVisible()
  expect(await getProduct(p1.id)).toEqual({ quantity: 2, costPerUnit: 15000 })

  // Sell 1 P1 without discount
  await page.goto('/sales?modal=create')
  const saleDialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#sale-prod-0', p1.id)
  await saleDialog.locator('#sale-qty-0').fill('1')
  await saleDialog.locator('#sale-price-0').fill('50000')
  await saleDialog.getByRole('button', { name: 'Hoàn tất bán hàng' }).click()
  await expect(saleDialog).toHaveCount(0)
  await expect(page.getByText(/Đã hoàn tất đơn bán #/)).toBeVisible()

  expect(await getProduct(m1.id)).toEqual({ quantity: 16, costPerUnit: 6500 })
  expect(await getProduct(m2.id)).toEqual({ quantity: 2, costPerUnit: 2000 })
  expect(await getProduct(p1.id)).toEqual({ quantity: 1, costPerUnit: 15000 })

  const sale = await getLatestSale()
  expect(Number(sale.total_amount)).toBe(50000)
  expect(Number(sale.total_cost)).toBe(15000)
  expect(Number(sale.gross_profit)).toBe(35000)

  // Six movements total after the opening baseline (1 opening correction on M1 + 6 workflow movements)
  const m1Movements = await getProductMovements(m1.id)
  const m2Movements = await getProductMovements(m2.id)
  const p1Movements = await getProductMovements(p1.id)
  expect(m1Movements).toEqual([
    { type: 'correction', quantityDelta: 10 },
    { type: 'receipt', quantityDelta: 10 },
    { type: 'production_input', quantityDelta: -4 },
  ])
  expect(m2Movements).toEqual([
    { type: 'receipt', quantityDelta: 4 },
    { type: 'flexible_use', quantityDelta: -2 },
  ])
  expect(p1Movements).toEqual([
    { type: 'production_output', quantityDelta: 2 },
    { type: 'sale', quantityDelta: -1 },
  ])

  // History shows readable source links and kind labels
  await page.goto('/inventory/history')
  await expect(page.getByRole('table')).toContainText(m1.name)
  await expect(page.getByRole('table')).toContainText(`U3 Giấy gói ${uid}`)
  await expect(page.getByRole('table')).toContainText(p1.name)
  await expect(page.getByRole('link', { name: /^PN-/ }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /^SX-/ }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /^ĐH-/ }).first()).toBeVisible()

  expect(runtimeErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('live duplicate SKU on second row points error to row 2, preserves full draft, writes nothing, and succeeds once fixed', async ({ page }) => {
  const uid = crypto.randomUUID().slice(0, 8).toUpperCase()
  const existingSku = `U3-EXISTING-${uid}`
  const uniqueSku = `U3-FIXED-${uid}`
  const m1 = await createTestMaterial({
    name: `U3 Live Dup Base ${uid}`,
    sku: existingSku,
    unit: 'cành',
    quantity: 5,
    costPerUnit: 10000,
  })

  await login(page)
  await page.goto('/receipts?modal=create')

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Ghi chú phiếu nhập').fill('Nháp trùng SKU dòng 2')

  // Row 1: valid existing material
  const line1 = dialog.locator('fieldset').nth(0)
  const line1TriggerId = await line1.locator('[data-slot="select-trigger"]').first().getAttribute('id')
  await chooseSelectOption(page, `#${line1TriggerId}`, m1.id)
  await line1.getByLabel('Số lượng nhập').fill('2')
  await chooseLabeledOption(line1, 'Đơn vị mua', 'bó')
  await line1.getByLabel('Hệ số quy đổi').fill('5')
  await line1.getByLabel('Đơn giá mua (đ)').fill('30000')

  // Row 2: inline new material colliding with existingSku (lowercase to verify normalized SQL check)
  await dialog.getByRole('button', { name: 'Thêm dòng' }).click()
  const line2 = dialog.locator('fieldset').nth(1)
  await line2.getByRole('button', { name: 'Tạo hàng hóa mới' }).click()
  const newItemName = `U3 Mặt hàng lỗi SKU ${uid}`
  await line2.getByLabel('Tên hàng hóa mới').fill(newItemName)
  await line2.getByLabel('Mã SKU (tùy chọn)').fill(existingSku.toLowerCase())
  await line2.getByLabel('Số lượng nhập').fill('4')
  await chooseLabeledOption(line2, 'Đơn vị mua', 'tờ')
  await chooseLabeledOption(line2, 'Đơn vị lưu kho', 'tờ')
  await expect(line2.getByLabel('Hệ số quy đổi')).toHaveCount(0)
  await line2.getByLabel('Đơn giá mua (đ)').fill('2000')

  const admin = getAdminClient()
  const { count: receiptCountBefore } = await admin
    .from('purchase_receipts')
    .select('id', { count: 'exact', head: true })

  await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()

  // Live SQL error points specifically to row 2's SKU field
  await expect(dialog.getByRole('alert')).toContainText('SKU đã tồn tại')
  await expect(line1.locator('[role="status"]')).toHaveCount(0)
  await expect(line2.locator('[role="status"]')).toContainText('SKU đã tồn tại')
  await expect(line2.getByLabel('Mã SKU (tùy chọn)')).toHaveAttribute('aria-invalid', 'true')
  await expect(line2.getByLabel('Mã SKU (tùy chọn)')).toBeFocused()

  // Full draft survives across header + row 1 + row 2
  await expect(dialog.getByLabel('Ghi chú phiếu nhập')).toHaveValue('Nháp trùng SKU dòng 2')
  await expect(line1.getByLabel('Số lượng nhập')).toHaveValue('2')
  await expect(line1.getByLabel('Đơn giá mua (đ)')).toHaveValue('30000')
  await expect(line2.getByLabel('Tên hàng hóa mới')).toHaveValue(newItemName)
  await expect(line2.getByLabel('Số lượng nhập')).toHaveValue('4')

  // No partial writes occurred
  expect(await getProduct(m1.id)).toEqual({ quantity: 5, costPerUnit: 10000 })
  const { count: receiptCountAfterFail } = await admin
    .from('purchase_receipts')
    .select('id', { count: 'exact', head: true })
  expect(receiptCountAfterFail).toBe(receiptCountBefore)
  const { data: orphanItems } = await admin
    .from('inventory_items')
    .select('id')
    .eq('name', newItemName)
  expect(orphanItems).toEqual([])

  // Fix row 2 SKU and submit once cleanly
  await line2.getByLabel('Mã SKU (tùy chọn)').fill(uniqueSku)
  await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(/Đã ghi nhận phiếu #/)).toBeVisible()

  expect(await getProduct(m1.id)).toEqual({ quantity: 15, costPerUnit: 7333.3333 })
  const created = await getProductBySku(uniqueSku)
  expect(created.quantity).toBe(4)
  expect(created.costPerUnit).toBe(2000)
})

test('repeated material at two prices in either order gives identical weighted average and damage value', async ({ page }) => {
  test.setTimeout(60_000)
  const uid = crypto.randomUUID().slice(0, 8).toUpperCase()
  const matA = await createTestMaterial({ name: `U3 Order A ${uid}`, unit: 'cành', quantity: 10, costPerUnit: 10000 })
  const matB = await createTestMaterial({ name: `U3 Order B ${uid}`, unit: 'cành', quantity: 10, costPerUnit: 10000 })

  await login(page)

  async function submitTwoPriceReceipt(materialId: string, firstPrice: string, firstWaste: string, secondPrice: string, secondWaste: string) {
    await page.goto('/receipts?modal=create')
    const dialog = page.getByRole('dialog')
    const l1 = dialog.locator('fieldset').nth(0)
    await chooseSelectOption(page, `#${await l1.locator('[data-slot="select-trigger"]').first().getAttribute('id')}`, materialId)
    await l1.getByLabel('Số lượng nhập').fill('10')
    await chooseLabeledOption(l1, 'Đơn vị mua', 'cành')
    await l1.getByLabel('Đơn giá mua (đ)').fill(firstPrice)
    if (Number(firstWaste) > 0) {
      await l1.getByLabel(/Hao hụt khi nhận/).fill(firstWaste)
      await l1.getByLabel('Lý do hao hụt').fill('Dập cành')
    }

    await dialog.getByRole('button', { name: 'Thêm dòng' }).click()
    const l2 = dialog.locator('fieldset').nth(1)
    await chooseSelectOption(page, `#${await l2.locator('[data-slot="select-trigger"]').first().getAttribute('id')}`, materialId)
    await l2.getByLabel('Số lượng nhập').fill('10')
    await chooseLabeledOption(l2, 'Đơn vị mua', 'cành')
    await l2.getByLabel('Đơn giá mua (đ)').fill(secondPrice)
    if (Number(secondWaste) > 0) {
      await l2.getByLabel(/Hao hụt khi nhận/).fill(secondWaste)
      await l2.getByLabel('Lý do hao hụt').fill('Dập cành')
    }

    await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()
    await expect(dialog).toHaveCount(0)
  }

  await submitTwoPriceReceipt(matA.id, '20000', '5', '30000', '0')
  await submitTwoPriceReceipt(matB.id, '30000', '0', '20000', '5')

  expect(await getProduct(matA.id)).toEqual({ quantity: 25, costPerUnit: 20000 })
  expect(await getProduct(matB.id)).toEqual({ quantity: 25, costPerUnit: 20000 })

  const admin = getAdminClient()
  for (const itemId of [matA.id, matB.id]) {
    const { data: moves } = await admin
      .from('inventory_movements')
      .select('id, movement_type, quantity_delta, total_cost_snapshot')
      .eq('item_id', itemId)
      .in('movement_type', ['receipt', 'waste'])
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
    const movementValues = moves?.map((m) => ({
      type: m.movement_type,
      delta: Number(m.quantity_delta),
      cost: Number(m.total_cost_snapshot),
    })).sort((a, b) => a.type.localeCompare(b.type) || a.delta - b.delta || a.cost - b.cost)
    expect(movementValues).toEqual([
      { type: 'receipt', delta: 10, cost: 200000 },
      { type: 'receipt', delta: 10, cost: 300000 },
      { type: 'waste', delta: -5, cost: 100000 },
    ].sort((a, b) => a.type.localeCompare(b.type) || a.delta - b.delta || a.cost - b.cost))
  }
})

test('made-to-order rolls back on insufficient stock and costs packaging once without creating revenue lines', async ({ page }) => {
  const uid = crypto.randomUUID().slice(0, 8).toUpperCase()
  const raw = await createTestMaterial({ name: `U3 MTO Raw ${uid}`, unit: 'cành', quantity: 1, costPerUnit: 10000 })
  const wrap = await createTestMaterial({ name: `U3 MTO Wrap ${uid}`, usageMode: 'flexible', isPackaging: true, unit: 'tờ', quantity: 5, costPerUnit: 2000 })
  const prod = await createTestProduct({ name: `U3 MTO Bouquet ${uid}`, unit: 'bó', isSellable: true, pricePerUnit: 50000 })

  await login(page)
  await page.goto('/sales?modal=made')
  const dialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#mto-output-product', prod.id)
  await dialog.locator('#mto-quantity').fill('1')
  await dialog.locator('#mto-unit-price').fill('50000')
  const inMatId = await dialog.locator('button[id^="mto-in-mat-"]').first().getAttribute('id')
  await chooseSelectOption(page, `#${inMatId}`, raw.id)
  await dialog.locator('input[id^="mto-in-qty-"]').first().fill('2')

  await dialog.getByRole('button', { name: 'Thêm vật tư' }).nth(1).click()
  const saleFlexMatId = await dialog.locator('button[id^="mto-sale-flex-mat-"]').first().getAttribute('id')
  await chooseSelectOption(page, `#${saleFlexMatId}`, wrap.id)
  await dialog.locator('input[id^="mto-sale-flex-qty-"]').first().fill('1')

  const admin = getAdminClient()
  const { count: salesBefore } = await admin.from('sales').select('id', { count: 'exact', head: true })
  const { count: runsBefore } = await admin.from('production_runs').select('id', { count: 'exact', head: true })

  await dialog.getByRole('button', { name: 'Làm và bán ngay' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Tồn kho')
  expect(await getProduct(raw.id)).toEqual({ quantity: 1, costPerUnit: 10000 })
  expect(await getProduct(wrap.id)).toEqual({ quantity: 5, costPerUnit: 2000 })
  expect((await admin.from('sales').select('id', { count: 'exact', head: true })).count).toBe(salesBefore)
  expect((await admin.from('production_runs').select('id', { count: 'exact', head: true })).count).toBe(runsBefore)

  // Fix input quantity to 1 and resubmit
  await dialog.locator('input[id^="mto-in-qty-"]').first().fill('1')
  await dialog.getByRole('button', { name: 'Làm và bán ngay' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(/Đã hoàn tất đơn làm & bán #/)).toBeVisible()

  expect(await getProduct(raw.id)).toEqual({ quantity: 0, costPerUnit: 10000 })
  expect(await getProduct(wrap.id)).toEqual({ quantity: 4, costPerUnit: 2000 })
  expect(await getProduct(prod.id)).toEqual({ quantity: 0, costPerUnit: 10000 })

  const latestSale = await getLatestSale()
  expect(Number(latestSale.total_amount)).toBe(50000)
  expect(Number(latestSale.total_cost)).toBe(12000)
  expect(Number(latestSale.gross_profit)).toBe(38000)
  expect(latestSale.sale_lines).toHaveLength(1)
})

test('wrong-kind links, missing edit target, zero-stock archive rules, employee restrictions, and >200 receipts pagination work live', async ({ page }) => {
  test.setTimeout(90_000)
  const uid = crypto.randomUUID().slice(0, 8).toUpperCase()
  const prod = await createTestProduct({ name: `U3 WrongKind Prod ${uid}`, isSellable: true, pricePerUnit: 40000 })
  const archivable = await createTestMaterial({ name: `U3 Archive Stem ${uid}`, unit: 'cành', quantity: 2, costPerUnit: 5000 })
  const recipeMaterial = await createTestMaterial({ name: `U3 Staff Recipe Stem ${uid}`, unit: 'cành', quantity: 2, costPerUnit: 1000 })
  const admin = getAdminClient()
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const ownerId = users.users.find((user) => user.email === testUsers.owner.email)?.id
  expect(ownerId).toBeTruthy()
  const { data: recipe, error: recipeError } = await admin.from('product_recipes')
    .insert({ output_product_id: prod.id, output_quantity: 1, updated_by: ownerId })
    .select('id')
    .single()
  expect(recipeError).toBeNull()
  if (!recipe) throw new Error('Could not create the owner recipe fixture.')
  const { error: recipeLineError } = await admin.from('product_recipe_lines').insert({
    recipe_id: recipe.id,
    input_product_id: recipeMaterial.id,
    input_name_snapshot: recipeMaterial.name,
    input_unit_snapshot: recipeMaterial.unit,
    quantity_per_output: 1,
  })
  expect(recipeLineError).toBeNull()

  // Employee cannot see damage controls or edit inventory items
  await login(page, testUsers.staff)
  await page.goto(`/receipts?modal=create&product=${prod.id}`)
  const wrongDialog = page.getByRole('dialog')
  await expect(wrongDialog.getByRole('alert')).toContainText('Chỉ hàng hóa nguyên liệu')
  await expect(wrongDialog.locator('[data-slot="select-trigger"]').first()).toContainText('Chưa chọn hàng hóa…')
  await expect(wrongDialog.getByLabel(/Hao hụt khi nhận/)).toHaveCount(0)
  await wrongDialog.getByRole('button', { name: 'Hủy' }).click()

  await page.goto('/inventory')
  await expect(page.getByRole('button', { name: 'Điều chỉnh' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Tạo hàng hóa' })).toHaveCount(0)

  // Employee production continues to load and use the saved recipe defaults.
  await page.goto('/production')
  const productionCard = page.locator('article').filter({ hasText: prod.name })
  await productionCard.getByRole('button', { name: 'Thêm số lượng' }).click()
  const productionDialog = page.getByRole('dialog')
  const recipeMaterialTrigger = await productionDialog.locator('button[id^="make-in-mat-"]').first().getAttribute('id')
  await chooseSelectOption(page, `#${recipeMaterialTrigger}`, recipeMaterial.id)
  await productionDialog.locator('input[id^="make-in-qty-"]').first().fill('1')
  await productionDialog.getByRole('button', { name: 'Thêm số lượng' }).click()
  await expect(productionDialog).toHaveCount(0)
  expect(await getProduct(recipeMaterial.id)).toEqual({ quantity: 1, costPerUnit: 1000 })

  // Owner checks missing edit target + nonzero archive block + zero archive/restore
  await login(page, testUsers.owner)
  await page.goto('/inventory?modal=edit&id=00000000-0000-0000-0000-000000000999')
  await expect(page.getByRole('alert').filter({ hasText: 'Không tìm thấy mặt hàng cần chỉnh sửa' })).toBeVisible()

  const targetRow = page.getByRole('row').filter({ hasText: archivable.name })
  await targetRow.getByRole('button', { name: 'Ẩn' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Tồn kho phải bằng 0' })).toBeVisible()

  await page.getByRole('button', { name: 'Điều chỉnh' }).click()
  const adjDialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#adjust-item-id', archivable.id)
  await adjDialog.locator('#adjust-delta').fill('-2')
  await adjDialog.locator('#adjust-reason').fill('Đưa về 0 để lưu trữ')
  await adjDialog.getByRole('button', { name: 'Ghi điều chỉnh' }).click()
  await expect(adjDialog).toHaveCount(0)

  await targetRow.getByRole('button', { name: 'Ẩn' }).click()
  await expect(page.getByRole('row').filter({ hasText: archivable.name })).toHaveCount(0)
  await page.getByRole('link', { name: 'Hàng đã ẩn' }).click()
  await page.getByRole('row').filter({ hasText: archivable.name }).getByRole('button', { name: 'Khôi phục' }).click()
  await expect(page.getByRole('row').filter({ hasText: archivable.name })).toHaveCount(0)

  // Seed >200 posted receipts in the current month and verify full period totals + paging
  const nowIso = new Date().toISOString()
  const bulkReceipts = Array.from({ length: 205 }, (_, i) => ({
    id: crypto.randomUUID(),
    idempotency_key: crypto.randomUUID(),
    received_at: nowIso,
    posted_at: nowIso,
    status: 'posted',
    created_by: ownerId,
    note: `U3 bulk receipt ${i + 1}`,
    image_paths: [],
  }))
  const { error: rErr } = await admin.from('purchase_receipts').insert(bulkReceipts)
  expect(rErr).toBeNull()
  const bulkLines = bulkReceipts.map((r) => ({
    id: crypto.randomUUID(),
    receipt_id: r.id,
    material_id: archivable.id,
    product_name_snapshot: archivable.name,
    stock_unit_snapshot: archivable.unit,
    purchase_quantity: 1,
    purchase_unit: archivable.unit,
    conversion_factor: 1,
    received_quantity_base: 1,
    unit_price_purchase: 1000,
    unit_cost_base: 1000,
    waste_quantity_base: 0,
    line_position: 1,
  }))
  const { error: lErr } = await admin.from('purchase_receipt_lines').insert(bulkLines)
  expect(lErr).toBeNull()

  await page.goto('/receipts')
  const kpi = page.getByRole('region', { name: 'Tổng hợp kỳ nhập hàng' })
  const receiptCountText = await kpi.locator('strong').nth(1).textContent()
  expect(Number.parseInt(receiptCountText?.replace(/\D/g, '') ?? '', 10)).toBeGreaterThan(200)
  await expect(page.getByRole('option')).toHaveCount(25)
  await page.getByRole('button', { name: 'Tải thêm phiếu nhập' }).click()
  await expect(page.getByRole('option')).toHaveCount(50)
})
