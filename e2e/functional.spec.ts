import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  createProductRecipe,
  createTestMaterial,
  createTestProduct,
  getCurrentReportExpenseTotal,
  getLatestSale,
  getProduct,
  getProductBySku,
  getProductMovements,
  getProductRecipe,
  login,
  testUsers,
} from './support/fixtures'

async function chooseSelectOption(page: Page, trigger: string | Locator, value: string) {
  await (typeof trigger === 'string' ? page.locator(trigger) : trigger).click()
  const option = page.locator(`[data-slot="select-item"][data-value="${value}"]`)
  await option.scrollIntoViewIfNeeded()
  await option.click()
}

async function chooseLabeledOption(scope: Locator, label: string, value: string) {
  await scope.getByLabel(label, { exact: true }).click()
  await scope.page().getByRole('option', { name: value, exact: true }).click()
}

test('requires an active staff login and renders every dashboard module', async ({ page }) => {
  await page.goto('/inventory')
  await expect(page).toHaveURL(/\/sign-in/)

  await login(page)
  for (const [path, heading] of [
    ['/', 'Một ngày dịu dàng'],
    ['/goods', 'Hàng hóa'],
    ['/inventory', 'Danh mục & tồn kho'],
    ['/inventory/history', 'Lịch sử biến động kho'],
    ['/receipts', 'Phiếu nhập hàng'],
    ['/production', 'Làm sản phẩm'],
    ['/production/recipes', 'Công thức sản phẩm'],
    ['/sales', 'Bán hàng'],
    ['/expenses', 'Chi phí cửa hàng'],
    ['/reports', 'Kết quả kinh doanh'],
    ['/settings/users', 'Nhân viên'],
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible()
  }
})

test('first receipt flow opens and saves without a full document reload', async ({ page }) => {
  const raw = await createTestMaterial({ name: 'E2E First Receipt Stem' })
  await login(page)
  await page.addInitScript(() => {
    const key = 'e2e-document-load-count'
    const nextCount = Number(localStorage.getItem(key) ?? '0') + 1
    localStorage.setItem(key, String(nextCount))
  })
  await page.goto('/receipts')
  let receiptRscRequests = 0
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname === '/receipts' && url.searchParams.has('_rsc')) receiptRscRequests += 1
  })
  const initialReceiptRscRequests = receiptRscRequests
  const loadCount = () => page.evaluate(() => Number(localStorage.getItem('e2e-document-load-count')))
  const initialLoadCount = await loadCount()

  const firstReceiptButton = page.getByRole('button', { name: 'Tạo phiếu nhập đầu tiên' })
  if (await firstReceiptButton.count()) {
    await firstReceiptButton.click()
  } else {
    await page.getByRole('button', { name: 'Tạo phiếu nhập', exact: true }).click()
  }
  await expect(page.getByRole('heading', { name: 'Tạo phiếu nhập' })).toBeVisible()
  expect(await loadCount()).toBe(initialLoadCount)
  expect(receiptRscRequests).toBe(initialReceiptRscRequests)

  const dialog = page.getByRole('dialog')
  const materialPicker = dialog.locator('fieldset').first().locator('[data-slot="select-trigger"]').first()
  await chooseSelectOption(page, materialPicker, raw.id)
  await dialog.getByLabel('Số lượng nhập').fill('2')
  await dialog.getByLabel('Đơn vị mua', { exact: true }).click()
  await expect(page.getByRole('option', { name: 'g', exact: true })).toHaveCount(0)
  await page.getByRole('option', { name: 'bó', exact: true }).click()
  await expect(dialog.getByText('1 bó =')).toBeVisible()
  await expect(dialog.getByLabel('Hệ số quy đổi')).toBeEmpty()
  await dialog.getByLabel('Hệ số quy đổi').fill('3')
  await dialog.getByLabel('Đơn giá mua (đ)').fill('180')
  await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()

  await expect(page.getByText(/Đã ghi nhận phiếu #/)).toBeVisible()
  expect(await getProduct(raw.id)).toEqual({ quantity: 6, costPerUnit: 60 })
  expect(await loadCount()).toBe(initialLoadCount)
})

test('receipt creates a new catalog material and receives its stock in one submit', async ({ page }) => {
  const sku = `E2E-RECEIPT-${crypto.randomUUID()}`.toUpperCase()
  const itemName = `E2E New Receipt Item ${sku}`
  await login(page, testUsers.staff)
  const renderingErrors: string[] = []
  let hmrConnections = 0
  page.on('pageerror', (error) => renderingErrors.push(error.message))
  page.on('console', (message) => {
    if (message.text().includes('[HMR] connected')) hmrConnections += 1
    if (message.type() === 'error' && message.text().includes('Route "/receipts"')) {
      renderingErrors.push(message.text())
    }
  })
  await page.locator('a[href="/receipts"]').first().click()
  await expect(page.getByRole('heading', { name: 'Phiếu nhập hàng', exact: true })).toBeVisible()
  const receiptCount = page.getByRole('region', { name: 'Tổng hợp kỳ nhập hàng' }).getByText(/^\d+ phiếu$/)
  const initialReceiptCount = Number.parseInt(await receiptCount.innerText(), 10)
  const documentTimeOrigin = await page.evaluate(() => performance.timeOrigin)
  await page.getByRole('button', { name: 'Tạo phiếu nhập', exact: true }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Tạo hàng hóa mới' }).click()
  await dialog.getByLabel('Tên hàng hóa mới').fill(itemName)
  await dialog.getByLabel('Mã SKU (tùy chọn)').fill(sku)
  await expect(dialog.getByLabel('Đơn vị lưu kho')).toBeDisabled()
  await dialog.getByLabel('Số lượng nhập').fill('3')
  await chooseLabeledOption(dialog, 'Đơn vị mua', 'bó')
  await chooseLabeledOption(dialog, 'Nhóm', '+ Tạo nhóm mới')
  await dialog.getByLabel('Nhóm').fill('Hoa giả')
  await dialog.getByLabel('Đơn vị lưu kho').click()
  await expect(page.getByRole('option', { name: 'thùng', exact: true })).toHaveCount(0)
  await page.getByRole('option', { name: 'cành', exact: true }).click()
  await dialog.getByLabel('Hệ số quy đổi').fill('10')
  await dialog.getByLabel('Đơn giá mua (đ)').fill('500')
  await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()

  await expect(page.getByText(/Đã ghi nhận phiếu #/)).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(receiptCount).toHaveText(`${initialReceiptCount + 1} phiếu`)
  const material = await getProductBySku(sku)
  expect(material.category).toBe('Hoa giả')
  expect(material.quantity).toBe(30)
  expect(material.costPerUnit).toBe(50)
  expect(await getProductMovements(material.id)).toEqual([{ type: 'receipt', quantityDelta: 30 }])

  await page.getByRole('button', { name: 'Tạo phiếu nhập', exact: true }).click()
  const materialPicker = dialog.locator('fieldset').first().locator('[data-slot="select-trigger"]').first()
  await materialPicker.click()
  await expect(page.getByRole('option').filter({ hasText: itemName })).toBeVisible()
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentTimeOrigin)
  expect(renderingErrors).toEqual([])
  expect(hmrConnections).toBeLessThanOrEqual(1)
})

test('owner can record a converted receipt and stock is updated with weighted cost', async ({ page }) => {
  const raw = await createTestMaterial({ name: 'E2E Receipt Stem', quantity: 5, costPerUnit: 20 })
  await login(page)
  await page.goto('/receipts?modal=create')

  const dialog = page.getByRole('dialog')
  const materialPicker = dialog.locator('fieldset').first().locator('[data-slot="select-trigger"]').first()
  await chooseSelectOption(page, materialPicker, raw.id)
  await dialog.getByLabel('Số lượng nhập').fill('2')
  await chooseLabeledOption(dialog, 'Đơn vị mua', 'bó')
  await dialog.getByLabel('Hệ số quy đổi').fill('5')
  await dialog.getByLabel('Đơn giá mua (đ)').fill('250')
  await dialog.getByLabel(/Hao hụt khi nhận/).fill('1')
  await dialog.getByLabel('Lý do hao hụt').fill('Cành dập trong kiện')
  const invalidFields = await dialog.locator('form').evaluate((form) =>
    Array.from(form.querySelectorAll(':invalid')).map((field) => ({
      name: (field as HTMLInputElement).name,
      id: (field as HTMLInputElement).id,
      value: (field as HTMLInputElement).value,
      validity: (field as HTMLInputElement).validationMessage,
    })),
  )
  expect(invalidFields).toEqual([])
  await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()

  await expect(page.getByText(/Đã ghi nhận phiếu #/)).toBeVisible()
  const saved = await getProduct(raw.id)
  expect(saved.quantity).toBe(14)
  expect(saved.costPerUnit).toBe(40)
})

test('production deducts fractional raw and flexible inputs and adds finished stock', async ({ page }) => {
  const raw = await createTestMaterial({ name: 'E2E Production Stem', quantity: 20, costPerUnit: 100 })
  const wrap = await createTestMaterial({ name: 'E2E Production Wrap', usageMode: 'flexible', quantity: 10, costPerUnit: 2 })
  const output = await createTestProduct({ name: 'E2E Production Bouquet', pricePerUnit: 0 })

  await login(page)
  await page.goto(`/production?modal=add&product=${output.id}`)
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Sản phẩm làm thêm')).toHaveValue(output.name)
  const inputSelectId = await dialog.locator('button[id^="make-in-mat-"]').first().getAttribute('id')
  expect(inputSelectId).toBeTruthy()
  await chooseSelectOption(page, `#${inputSelectId}`, raw.id)
  await dialog.locator('#make-output-quantity').fill('2')
  await dialog.locator('input[id^="make-in-qty-"]').first().fill('1.234')
  await dialog.getByRole('button', { name: 'Thêm vật tư' }).click()
  const flexSelectId = await dialog.locator('button[id^="make-fl-mat-"]').first().getAttribute('id')
  expect(flexSelectId).toBeTruthy()
  await chooseSelectOption(page, `#${flexSelectId}`, wrap.id)
  await dialog.locator('input[id^="make-fl-qty-"]').first().fill('0.5')
  await dialog.locator('input[id^="make-fl-reason-"]').first().fill('E2E wrap use')
  await dialog.getByRole('button', { name: 'Thêm số lượng' }).click()

  await expect(page.getByText(/Đã thêm sản phẩm vào kho/)).toBeVisible()
  expect((await getProduct(raw.id)).quantity).toBe(18.766)
  expect((await getProduct(wrap.id)).quantity).toBe(9.5)
  expect((await getProduct(output.id)).quantity).toBe(2)
  expect((await getProduct(output.id)).costPerUnit).toBe(62.2)
})

test('owner can save a fractional recipe through the recipe manager', async ({ page }) => {
  const raw = await createTestMaterial({ name: 'E2E Recipe Stem', quantity: 20, costPerUnit: 10 })
  const output = await createTestProduct({ name: 'E2E Recipe Bouquet', pricePerUnit: 0 })

  await login(page)
  await page.goto('/production/recipes?modal=create')
  const dialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#recipe-output-product', output.id)
  const recipeMatId = await dialog.locator('button[id^="recipe-mat-"]').first().getAttribute('id')
  expect(recipeMatId).toBeTruthy()
  await chooseSelectOption(page, `#${recipeMatId}`, raw.id)
  await dialog.locator('#recipe-output-qty').fill('2')
  await dialog.locator('input[id^="recipe-qty-"]').first().fill('1.234')
  await dialog.getByRole('button', { name: 'Lưu công thức' }).click()

  await expect(page.getByText('Đã lưu công thức định mức.')).toBeVisible()
  const recipe = await getProductRecipe(output.id)
  expect(recipe.outputQuantity).toBe(2)
  expect(recipe.inputQuantitiesPerOutput).toEqual([0.617])
})

test('inventory data flows from receipt through recipe production and sale', async ({ page }) => {
  test.setTimeout(60_000)
  const runtimeErrors: string[] = []
  const consoleErrors: string[] = []
  const nextDevDiagnostics: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    // Next 16 dev reports request-bound auth reads through its instant-navigation
    // validator. Track that framework diagnostic separately from browser JS errors.
    if (text.includes('Next.js encountered uncached data during prerendering or a navigation.')) {
      nextDevDiagnostics.push(text)
    } else {
      consoleErrors.push(text)
    }
  })

  const raw = await createTestMaterial({ name: 'E2E Flow Stem', quantity: 2, costPerUnit: 10 })
  const wrap = await createTestMaterial({ name: 'E2E Flow Wrap', usageMode: 'flexible', quantity: 5, costPerUnit: 2 })
  const output = await createTestProduct({
    name: 'E2E Flow Bouquet', isSellable: true, pricePerUnit: 300,
  })

  await login(page)
  await page.goto('/receipts?modal=create')
  let dialog = page.getByRole('dialog')
  const rxMatId = await dialog.locator('fieldset').first().locator('[data-slot="select-trigger"]').first().getAttribute('id')
  await chooseSelectOption(page, `#${rxMatId}`, raw.id)
  await dialog.getByLabel('Số lượng nhập').fill('2')
  await chooseLabeledOption(dialog, 'Đơn vị mua', 'bó')
  await dialog.getByLabel('Hệ số quy đổi').fill('3')
  await dialog.getByLabel('Đơn giá mua (đ)').fill('180')
  await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()
  await expect(page.getByText(/Đã ghi nhận phiếu #/)).toBeVisible()
  expect(await getProduct(raw.id)).toEqual({ quantity: 8, costPerUnit: 47.5 })

  await page.goto('/production/recipes?modal=create')
  dialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#recipe-output-product', output.id)
  const recipeMatId = await dialog.locator('button[id^="recipe-mat-"]').first().getAttribute('id')
  await chooseSelectOption(page, `#${recipeMatId}`, raw.id)
  await dialog.locator('#recipe-output-qty').fill('2')
  await dialog.locator('input[id^="recipe-qty-"]').first().fill('2.468')
  await dialog.getByRole('button', { name: 'Lưu công thức' }).click()
  await expect(page.getByText('Đã lưu công thức định mức.')).toBeVisible()
  expect(await getProductRecipe(output.id)).toEqual({ outputQuantity: 2, inputQuantitiesPerOutput: [1.234] })

  await page.goto(`/production?modal=add&product=${output.id}`)
  dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Sản phẩm làm thêm')).toHaveValue(output.name)
  await dialog.locator('#make-output-quantity').fill('2')
  await expect(dialog.locator('input[id^="make-in-qty-"]').first()).toHaveValue('2.468')
  await dialog.getByRole('button', { name: 'Thêm vật tư' }).click()
  const flexMatId = await dialog.locator('button[id^="make-fl-mat-"]').first().getAttribute('id')
  await chooseSelectOption(page, `#${flexMatId}`, wrap.id)
  await dialog.locator('input[id^="make-fl-qty-"]').first().fill('0.25')
  await dialog.locator('input[id^="make-fl-reason-"]').first().fill('Packaging for integrated flow')
  await dialog.getByRole('button', { name: 'Thêm số lượng' }).click()
  await expect(page.getByText(/Đã thêm sản phẩm vào kho/)).toBeVisible()
  expect(await getProduct(raw.id)).toEqual({ quantity: 5.532, costPerUnit: 47.5 })
  expect(await getProduct(wrap.id)).toEqual({ quantity: 4.75, costPerUnit: 2 })
  expect(await getProduct(output.id)).toEqual({ quantity: 2, costPerUnit: 58.865 })

  await page.goto('/sales?modal=create')
  dialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#sale-prod-0', output.id)
  await dialog.locator('#sale-qty-0').fill('1.5')
  await dialog.locator('#sale-price-0').fill('300')
  await dialog.locator('#sale-discount').fill('25')
  await dialog.getByRole('button', { name: 'Hoàn tất bán hàng' }).click()
  await expect(page.getByText(/Đã hoàn tất đơn bán #/)).toBeVisible()
  expect(await getProduct(output.id)).toEqual({ quantity: 0.5, costPerUnit: 58.865 })

  const sale = await getLatestSale()
  expect(Number(sale.total_amount)).toBe(425)
  expect(Number(sale.total_cost)).toBe(88.3)
  expect(Number(sale.gross_profit)).toBe(336.7)
  expect(Number(sale.sale_lines[0].subtotal)).toBe(450)
  expect(Number(sale.sale_lines[0].allocated_discount)).toBe(25)
  expect(Number(sale.sale_lines[0].revenue)).toBe(425)

  expect(await getProductMovements(raw.id)).toEqual([
    { type: 'correction', quantityDelta: 2 },
    { type: 'receipt', quantityDelta: 6 },
    { type: 'production_input', quantityDelta: -2.468 },
  ])
  expect(await getProductMovements(wrap.id)).toEqual([
    { type: 'correction', quantityDelta: 5 },
    { type: 'flexible_use', quantityDelta: -0.25 },
  ])
  expect(await getProductMovements(output.id)).toEqual([
    { type: 'production_output', quantityDelta: 2 },
    { type: 'sale', quantityDelta: -1.5 },
  ])
  expect(runtimeErrors).toEqual([])
  expect(consoleErrors).toEqual([])
  expect(nextDevDiagnostics.every((message) => message.includes('getCurrentStaff'))).toBe(true)
})

test('owner can record flexible use and stock adjustment and review the inventory history', async ({ page }) => {
  test.setTimeout(60_000)
  const flexible = await createTestMaterial({ name: 'E2E Manual Wrap', usageMode: 'flexible', quantity: 5, costPerUnit: 2 })
  const item = await createTestMaterial({ name: 'E2E Manual Count', quantity: 10, costPerUnit: 20 })

  await login(page)
  await page.goto('/inventory?modal=use')
  let dialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#use-material-id', flexible.id)
  await dialog.locator('#use-quantity').fill('0.125')
  await dialog.locator('#use-reason').fill('E2E manual packaging use')
  await dialog.getByRole('button', { name: 'Ghi trừ kho' }).click()

  await expect(page.getByText('Đã ghi trừ kho vật tư linh hoạt.')).toBeVisible()
  expect((await getProduct(flexible.id)).quantity).toBe(4.875)

  await page.goto('/inventory?modal=adjust')
  dialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#adjust-item-id', item.id)
  await dialog.locator('#adjust-delta').fill('-0.125')
  await dialog.locator('#adjust-reason').fill('E2E manual stock count')
  await dialog.getByRole('button', { name: 'Ghi điều chỉnh' }).click()

  await expect(page.getByText('Đã ghi điều chỉnh tồn kho.')).toBeVisible()
  expect((await getProduct(item.id)).quantity).toBe(9.875)

  await page.goto('/inventory/history')
  await expect(page.getByRole('heading', { name: 'Lịch sử biến động kho' })).toBeVisible()
  await expect(page.getByRole('table')).toContainText('E2E Manual Wrap')
  await expect(page.getByRole('table')).toContainText('E2E Manual Count')
  await expect(page.getByRole('table')).toContainText('Hàng hóa')
})

test('sale deducts fractional finished stock and records cent-exact revenue and cost', async ({ page }) => {
  const product = await createTestProduct({
    name: 'E2E Sale Bouquet', quantity: 10, costPerUnit: 40.072, pricePerUnit: 500, isSellable: true,
  })

  await login(page)
  await page.goto('/sales?modal=create')
  const dialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#sale-prod-0', product.id)
  await dialog.locator('#sale-qty-0').fill('1.5')
  await dialog.locator('#sale-price-0').fill('500')
  await dialog.locator('#sale-discount').fill('101')
  await dialog.getByRole('button', { name: 'Hoàn tất bán hàng' }).click()

  await expect(page.getByText(/Đã hoàn tất đơn bán #/)).toBeVisible()
  expect((await getProduct(product.id)).quantity).toBe(8.5)
  const sale = await getLatestSale()
  expect(Number(sale.total_amount)).toBe(649)
  expect(Number(sale.total_cost)).toBe(60.11)
  expect(Number(sale.gross_profit)).toBe(588.89)
  expect(Number(sale.sale_lines[0].subtotal)).toBe(750)
  expect(Number(sale.sale_lines[0].allocated_discount)).toBe(101)
  expect(Number(sale.sale_lines[0].revenue)).toBe(649)
})

test('made-to-order is atomic across production and sale', async ({ page }) => {
  const raw = await createTestMaterial({ name: 'E2E Made Raw', quantity: 20, costPerUnit: 10 })
  const output = await createTestProduct({
    name: 'E2E Made Bouquet', isSellable: true, pricePerUnit: 300,
  })
  await createProductRecipe(output.id, raw.id, 0.5)

  await login(page)
  await page.goto('/sales?modal=made')
  const dialog = page.getByRole('dialog')
  await chooseSelectOption(page, '#mto-output-product', output.id)
  await dialog.locator('#mto-quantity').fill('2')
  await expect(dialog.locator('input[id^="mto-in-qty-"]').first()).toHaveValue('1')
  await dialog.locator('#mto-unit-price').fill('300')
  await dialog.getByRole('button', { name: 'Làm và bán ngay' }).click()

  await expect(page.getByText(/Đã hoàn tất đơn làm & bán #/)).toBeVisible()
  expect((await getProduct(raw.id)).quantity).toBe(19)
  expect((await getProduct(output.id)).quantity).toBe(0)
  const sale = await getLatestSale()
  expect(Number(sale.total_amount)).toBe(600)
  expect(sale.status).toBe('posted')
})

test('owner can save an operating expense and it appears in reports', async ({ page }) => {
  const previousExpenseTotal = await getCurrentReportExpenseTotal()
  await login(page)
  await page.goto('/expenses?modal=create')
  await chooseSelectOption(page, '#expense-category', 'delivery')
  await page.locator('#expense-amount').fill('12345')
  await page.locator('#expense-description').fill('E2E flower delivery')
  await page.getByRole('button', { name: 'Lưu khoản chi' }).click()

  await expect(page.getByText('Đã ghi chi phí.')).toBeVisible()
  await page.goto('/reports')
  await expect(page.locator('.profit-panel')).toContainText((previousExpenseTotal + 12345).toLocaleString('vi-VN'))
})

test('employee sees operational routes but cannot open owner expense or recipe controls', async ({ page }) => {
  await login(page, testUsers.staff)
  await page.goto('/production')
  await page.getByRole('button', { name: 'Tạo sản phẩm', exact: true }).click()
  await expect(page.getByRole('dialog').getByLabel('Tên sản phẩm', { exact: true })).toBeEditable()
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click()
  await page.goto('/expenses')
  await expect(page.getByRole('heading', { name: 'Chi phí cửa hàng' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ghi khoản chi' })).toHaveCount(0)
  await page.goto('/production/recipes')
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/settings/users')
  await expect(page).toHaveURL(/\/$/)
})

test('owner can lock and restore an employee account', async ({ page }) => {
  await login(page)
  await page.goto('/settings/users')
  const staffRow = page.getByRole('article').filter({ hasText: testUsers.staff.email })
  await expect(staffRow).toContainText('Đang hoạt động')

  await staffRow.getByRole('button', { name: 'Khóa' }).click()
  await expect(page.getByText('Đã cập nhật quyền truy cập.')).toBeVisible()
  await expect(staffRow).toContainText('Đã khóa')

  await staffRow.getByRole('button', { name: 'Mở lại' }).click()
  await expect(page.getByText('Đã cập nhật quyền truy cập.')).toBeVisible()
  await expect(staffRow).toContainText('Đang hoạt động')
})

test('all recreated sheet trigger buttons open sheets cleanly without dialog overlays', async ({ page }) => {
  test.setTimeout(90_000)
  const uid = crypto.randomUUID().slice(0, 8)
  const stem = await createTestMaterial({ name: `E2E Sheet Stem ${uid}` })
  const prod = await createTestProduct({ name: `E2E Sheet Product ${uid}`, isSellable: true, pricePerUnit: 120 })
  await login(page)

  const expectSingleSheetOpen = async (heading: string) => {
    const sheets = page.locator('[data-slot="sheet-content"]')
    await expect(sheets).toHaveCount(1)
    await expect(sheets.first()).toBeVisible()
    await expect(sheets.getByRole('heading', { name: heading })).toBeVisible()
    await expect(page.locator('[data-slot="dialog-content"]')).toHaveCount(0)
  }

  const closeActiveSheet = async () => {
    await page.locator('[data-slot="sheet-content"] [data-slot="sheet-close"]').click()
    await expect(page.locator('[data-slot="sheet-content"]')).toHaveCount(0)
  }

  // Dashboard workflow triggers
  await page.goto('/')
  await page.getByRole('button', { name: /Bán sản phẩm/ }).click()
  await expectSingleSheetOpen('Tạo đơn bán')
  await closeActiveSheet()

  await page.goto('/')
  await page.locator('.workflow-card.receive-card').click()
  await expectSingleSheetOpen('Tạo phiếu nhập')
  await closeActiveSheet()

  // Receipts
  await page.goto('/receipts')
  await page.getByRole('button', { name: 'Tạo phiếu nhập', exact: true }).click()
  await expectSingleSheetOpen('Tạo phiếu nhập')
  await closeActiveSheet()

  // Goods (always assert material card exists rather than skipping)
  await page.goto('/goods')
  await page.getByRole('button', { name: 'Tạo phiếu nhập', exact: true }).click()
  await expectSingleSheetOpen('Tạo phiếu nhập')
  await closeActiveSheet()

  await page.getByRole('button', { name: 'Thêm hàng hóa', exact: true }).click()
  await expectSingleSheetOpen('Thêm hàng hóa')
  await closeActiveSheet()

  const goodsCard = page.getByRole('button', { name: `Xem chi tiết ${stem.name}` })
  await expect(goodsCard).toBeVisible()
  await goodsCard.click()
  await expect(page.locator('[data-slot="sheet-content"]')).toHaveCount(1)
  await page.locator('[data-slot="sheet-content"]').getByRole('button', { name: 'Sửa', exact: true }).click()
  await expectSingleSheetOpen('Sửa hàng hóa')
  await closeActiveSheet()

  // Inventory (split editors + image + use + adjust)
  await page.goto('/inventory')
  for (const [buttonName, sheetHeading] of [
    ['Tạo hàng hóa', 'Tạo hàng hóa'],
    ['Tạo sản phẩm', 'Tạo sản phẩm'],
    ['Ghi dùng', 'Ghi lượng đã dùng'],
    ['Điều chỉnh', 'Hao hụt và điều chỉnh'],
  ]) {
    await page.getByRole('button', { name: buttonName, exact: true }).first().click()
    await expectSingleSheetOpen(sheetHeading)
    await closeActiveSheet()
  }

  const materialRow = page.getByRole('row').filter({ hasText: stem.name })
  await materialRow.getByRole('button', { name: 'Sửa hàng hóa' }).click()
  await expectSingleSheetOpen('Sửa hàng hóa')
  await closeActiveSheet()

  await materialRow.getByRole('button', { name: 'Ảnh' }).click()
  await expectSingleSheetOpen('Ảnh mặt hàng')
  await closeActiveSheet()

  const productRow = page.getByRole('row').filter({ hasText: prod.name })
  await productRow.getByRole('button', { name: 'Sửa sản phẩm' }).click()
  await expectSingleSheetOpen('Sửa sản phẩm')
  await closeActiveSheet()

  // Production & Recipes
  await page.goto('/production')
  await page.getByRole('button', { name: 'Tạo sản phẩm', exact: true }).click()
  await expectSingleSheetOpen('Tạo sản phẩm')
  await closeActiveSheet()
  await page.locator('article').filter({ hasText: prod.name }).getByRole('button', { name: 'Thêm số lượng' }).click()
  await expectSingleSheetOpen('Thêm số lượng')
  await closeActiveSheet()

  await page.goto('/production/recipes')
  await page.getByRole('button', { name: 'Tạo công thức', exact: true }).click()
  await expectSingleSheetOpen('Tạo công thức')
  await closeActiveSheet()

  // Sales
  await page.goto('/sales')
  for (const [buttonName, sheetHeading] of [
    ['Làm theo đơn', 'Làm và bán theo đơn'],
    ['Tạo đơn bán', 'Tạo đơn bán'],
  ]) {
    await page.getByRole('button', { name: buttonName, exact: true }).first().click()
    await expectSingleSheetOpen(sheetHeading)
    await closeActiveSheet()
  }

  // Expenses
  await page.goto('/expenses')
  await page.getByRole('button', { name: 'Ghi khoản chi', exact: true }).click()
  await expectSingleSheetOpen('Ghi nhận khoản chi')
  await closeActiveSheet()

  // Users
  await page.goto('/settings/users')
  await page.getByRole('button', { name: 'Mời nhân viên', exact: true }).click()
  await expectSingleSheetOpen('Mời nhân viên')
  await closeActiveSheet()
})
