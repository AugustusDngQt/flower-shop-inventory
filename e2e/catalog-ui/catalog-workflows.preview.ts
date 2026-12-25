import { expect, test, type Page } from '@playwright/test'

function trackRuntimeErrors(page: Page) {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  return { pageErrors, consoleErrors }
}

async function selectRadixOption(page: Page, triggerSelector: string, textSubstring: string) {
  await page.locator(triggerSelector).click()
  const option = page.locator('[data-slot="select-item"]').filter({ hasText: textSubstring }).first()
  await option.scrollIntoViewIfNeeded()
  await option.click()
}

async function selectFixtureCase(page: Page, caseName: string) {
  await page.getByLabel('Chọn bộ dữ liệu fixture').click()
  const option = page.locator('[data-slot="select-item"]').filter({ hasText: `Fixture: ${caseName}` }).first()
  await option.scrollIntoViewIfNeeded()
  await option.click()
}

test('empty stock, loading state, stale deep links, and missing inventory edit states render cleanly', async ({ page }) => {
  await page.goto('/goods')
  await selectFixtureCase(page, 'empty-stock')
  await expect(page.getByText('Chưa có hàng hóa nào trong danh mục')).toBeVisible()

  await page.getByLabel('Trạng thái đang tải (Loader)').check()
  await expect(page.getByText('Đang tải dữ liệu không gian kho…')).toBeVisible()
  await page.getByLabel('Trạng thái đang tải (Loader)').uncheck()

  // Stale/wrong-kind deep link on /receipts does not silently pick first item
  await selectFixtureCase(page, 'owner')
  await page.goto('/receipts?modal=create&product=33333333-3333-4333-8333-333333333333')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('alert')).toContainText('Chỉ hàng hóa nguyên liệu mới có thể nhập kho')
  await expect(dialog.locator('[data-slot="select-trigger"]').first()).toContainText('Chưa chọn hàng hóa…')
  await dialog.getByRole('button', { name: 'Hủy' }).click()
  await expect(dialog).toHaveCount(0)

  // Missing inventory edit target shows actionable warning instead of blank sheet
  await page.goto('/inventory?modal=edit&id=00000000-0000-0000-0000-000000000999')
  await expect(page.getByRole('alert').filter({ hasText: 'Không tìm thấy mặt hàng cần chỉnh sửa' })).toBeVisible()
})

test('packaging selector offers only marked materials', async ({ page }) => {
  await page.goto('/goods')
  await selectFixtureCase(page, 'owner')
  await page.getByRole('button', { name: 'Thêm hàng hóa' }).click()
  await expect(page.getByRole('dialog').getByLabel('Vật liệu đóng gói')).not.toBeChecked()
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click()
  await expect(page.locator('article.wb-panel.flex').filter({ hasText: 'Giấy gói kraft' })).toContainText('Vật liệu đóng gói')
  await expect(page.locator('article.wb-panel.flex').filter({ hasText: 'Hồng Đà Lạt' })).not.toContainText('Vật liệu đóng gói')
  await page.goto('/sales')
  await page.getByRole('button', { name: 'Tạo đơn bán' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Thêm vật tư gói' }).click()
  await dialog.locator('#sale-flex-mat-0').click()
  await expect(page.locator('[data-slot="select-item"]').filter({ hasText: 'Giấy gói kraft' })).toHaveCount(1)
  await expect(page.locator('[data-slot="select-item"]').filter({ hasText: 'Hồng Đà Lạt' })).toHaveCount(0)
})

test('mixed receipt preserves drafts on duplicate SKU, handles temporary retry, resets on identity change, and cancels cleanly', async ({ page }) => {
  await page.goto('/goods')
  await selectFixtureCase(page, 'owner')

  // Zero-stock material (Giấy gói kraft) appears in /goods without supplier or flower-heuristic controls
  await expect(page.getByRole('heading', { name: 'Giấy gói kraft' })).toBeVisible()
  await expect(page.getByText('Nhà cung cấp')).toHaveCount(0)
  await expect(page.getByRole('tab', { name: /Hoa tươi/ })).toHaveCount(0)

  // Cancel creates nothing
  await page.getByRole('button', { name: 'Tạo phiếu nhập', exact: true }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Tạo hàng hóa mới' }).click()
  await dialog.getByLabel('Tên hàng hóa mới').fill('Nháp bị hủy')
  await dialog.getByRole('button', { name: 'Hủy' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Nháp bị hủy' })).toHaveCount(0)

  // Material-specific "Nhập thêm" preselects only Hồng Đà Lạt and shows balance
  const roseCard = page.locator('article').filter({ hasText: 'Hồng Đà Lạt' })
  await roseCard.getByRole('button', { name: 'Nhập thêm' }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Hồng Đà Lạt')
  await expect(dialog).toContainText('Tồn hiện tại: 10 cành')

  // Attach an isolated preview photo & note so draft preservation is verified
  await dialog.getByLabel('Ghi chú phiếu nhập').fill('Kiểm thử giữ nguyên bản nháp')
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'receipt.png',
    mimeType: 'image/png',
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  })
  await expect(dialog.getByText('1 ảnh')).toBeVisible()

  // Added line starts unselected
  await dialog.getByRole('button', { name: 'Thêm dòng' }).click()
  const line2Select = dialog.locator('fieldset').nth(1).locator('[data-slot="select-trigger"]').first()
  await expect(line2Select).toContainText('Chưa chọn hàng hóa…')

  // Changing selected material resets dependent quantity/price fields
  const line2 = dialog.locator('fieldset').nth(1)
  await selectRadixOption(page, `#${await line2Select.getAttribute('id')}`, 'Giấy gói kraft')
  await line2.getByLabel('Số lượng nhập').fill('9')
  await selectRadixOption(page, `#${await line2Select.getAttribute('id')}`, 'Hồng Đà Lạt')
  await expect(line2.getByLabel('Số lượng nhập')).toHaveValue('')

  // Fill line 1 (2 bó x 5 cành at 40,000) and line 2 (new material with duplicate SKU M-ROSE)
  const line1 = dialog.locator('fieldset').nth(0)
  await line1.getByLabel('Số lượng nhập').fill('2')
  await line1.getByLabel('Đơn vị mua').fill('bó')
  await line1.getByLabel('Hệ số quy đổi').fill('5')
  await line1.getByLabel('Đơn giá mua (đ)').fill('40000')

  await line2.getByRole('button', { name: 'Tạo hàng hóa mới' }).click()
  const switchAlert = page.getByRole('alertdialog')
  await expect(switchAlert).toContainText('Bạn có chắc chắn chuyển không?')
  await expect(switchAlert).toContainText('Hủy bỏ')
  await switchAlert.getByRole('button', { name: 'Tiếp tục' }).click()
  await line2.getByLabel('Tên hàng hóa mới').fill('Ruy băng lụa')
  await line2.getByLabel('Mã SKU (tùy chọn)').fill('m-rose')
  await line2.getByLabel('Đơn vị lưu kho').fill('cuộn')
  await line2.getByLabel('Số lượng nhập').fill('4')
  await line2.getByLabel('Đơn vị mua').fill('cuộn')
  await line2.getByLabel('Đơn giá mua (đ)').fill('2000')

  await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Mã SKU "M-ROSE" đã tồn tại')
  // Line 1, note, and uploaded photo remain intact
  await expect(line1.getByLabel('Số lượng nhập')).toHaveValue('2')
  await expect(dialog.getByLabel('Ghi chú phiếu nhập')).toHaveValue('Kiểm thử giữ nguyên bản nháp')
  await expect(dialog.getByText('1 ảnh')).toBeVisible()

  // Fix SKU on line 2 and test TEMPORARY network failure + same-key retry
  await line2.getByLabel('Mã SKU (tùy chọn)').fill('M-RIBBON')
  await page.evaluate(() => {
    const w = window as unknown as { __previewControls?: { setSimulateTemporaryError: (v: boolean) => void } }
    w.__previewControls?.setSimulateTemporaryError(true)
  })
  await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Thử gửi lại với cùng mã phiếu')

  await page.evaluate(() => {
    const w = window as unknown as { __previewControls?: { setSimulateTemporaryError: (v: boolean) => void } }
    w.__previewControls?.setSimulateTemporaryError(false)
  })
  await dialog.getByRole('button', { name: 'Thử gửi lại với cùng mã phiếu' }).click()

  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(/Đã lưu phiếu nhập #/)).toBeVisible()
  await expect(roseCard).toContainText('20 cành')
  await expect(roseCard).toContainText('6.500')
  await expect(page.getByRole('heading', { name: 'Ruy băng lụa' })).toBeVisible()
})

test('employee role hides owner-only controls while allowing receipt inline creation and flexible supply use', async ({ page }) => {
  await page.goto('/goods')
  await selectFixtureCase(page, 'employee')

  await expect(page.getByRole('button', { name: 'Thêm hàng hóa' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Công thức' })).toHaveCount(0)

  await page.goto('/production')
  await expect(page.getByRole('button', { name: 'Tạo sản phẩm', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tạo sản phẩm', exact: true }).click()
  await expect(page.getByRole('dialog').getByLabel('Tên sản phẩm', { exact: true })).toBeEditable()
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click()
  await page.goto('/goods')

  await page.getByRole('button', { name: 'Tạo phiếu nhập', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel(/Hao hụt khi nhận/)).toHaveCount(0)

  // Employee can create new material inline on receipt
  await dialog.getByRole('button', { name: 'Tạo hàng hóa mới' }).click()
  await dialog.getByLabel('Tên hàng hóa mới').fill('Kẽm buộc cành')
  await dialog.getByLabel('Đơn vị lưu kho').fill('bó')
  await dialog.getByLabel('Số lượng nhập').fill('3')
  await dialog.getByLabel('Đơn vị mua').fill('bó')
  await dialog.getByLabel('Đơn giá mua (đ)').fill('15000')
  await dialog.getByRole('button', { name: 'Ghi nhận nhập kho' }).click()

  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Kẽm buộc cành' })).toBeVisible()

  await page.goto('/production/recipes')
  await expect(page.getByRole('alert').filter({ hasText: 'Chỉ chủ tiệm' })).toBeVisible()

  await page.goto('/inventory')
  await expect(page.getByRole('button', { name: 'Điều chỉnh' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ghi dùng' })).toBeVisible()
})

test('split editors, recipes, production scaling, product-only sales, and inventory history enforce catalog rules', async ({ page }) => {
  await page.goto('/goods')
  await selectFixtureCase(page, 'full-lifecycle')

  // Material editor only exposes usage_mode (no price / sellable / producible)
  const roseCard = page.locator('article').filter({ hasText: 'Hồng Đà Lạt' })
  await roseCard.getByRole('button', { name: 'Chi tiết' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sửa' }).click()
  const matDialog = page.getByRole('dialog')
  await expect(matDialog.getByLabel('Cách sử dụng')).toBeVisible()
  await expect(matDialog.getByLabel(/Giá bán/)).toHaveCount(0)
  await matDialog.getByRole('button', { name: 'Hủy' }).click()

  // Receipts view shows Mã phiếu and period totals without supplier text
  await page.goto('/receipts')
  await expect(page.getByText('Nhà cung cấp')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Tổng hợp kỳ nhập hàng' }).getByText('88.000')).toBeVisible()

  // Production scales per-unit defaults once and excludes products from input selector
  await page.goto('/production')
  const prodCard = page.locator('article').filter({ hasText: 'Bó hoa Sớm mai' })
  await prodCard.getByRole('button', { name: 'Thêm số lượng' }).click()
  const makeDialog = page.getByRole('dialog')
  await expect(makeDialog.locator('input[id^="make-in-qty-"]').first()).toHaveValue('4')
  await makeDialog.getByLabel('Số lượng sản phẩm thêm vào kho').fill('2')
  await expect(makeDialog.locator('input[id^="make-in-qty-"]').first()).toHaveValue('8')
  await makeDialog.locator('button[id^="make-in-mat-"]').first().click()
  await expect(page.locator('[data-slot="select-item"]').filter({ hasText: 'Bó hoa Sớm mai' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await makeDialog.getByRole('button', { name: 'Hủy' }).click()

  // Sales lists sellable products only and separates flexible supplies as COGS
  await page.goto('/sales')
  await page.getByRole('button', { name: 'Tạo đơn bán' }).click()
  const saleDialog = page.getByRole('dialog')
  await saleDialog.locator('#sale-prod-0').click()
  await expect(page.locator('[data-slot="select-item"]').filter({ hasText: 'Bó hoa Sớm mai' })).toHaveCount(1)
  await expect(page.locator('[data-slot="select-item"]').filter({ hasText: 'Hồng Đà Lạt' })).toHaveCount(0)
  await expect(page.locator('[data-slot="select-item"]').filter({ hasText: 'Giấy gói kraft' })).toHaveCount(0)
  await page.locator('[data-slot="select-item"]').filter({ hasText: 'Bó hoa Sớm mai' }).click()
  await saleDialog.getByRole('button', { name: 'Thêm vật tư gói' }).click()
  await expect(saleDialog).toContainText('Chỉ tính giá vốn · 0đ doanh thu')
  await saleDialog.locator('#sale-flex-mat-0').click()
  await expect(page.locator('[data-slot="select-item"]').filter({ hasText: 'Giấy gói kraft' })).toHaveCount(1)
  await expect(page.locator('[data-slot="select-item"]').filter({ hasText: 'Hồng Đà Lạt' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await saleDialog.getByRole('button', { name: 'Hủy' }).click()

  // Inventory routes to correct editor by kind and blocks nonzero archiving
  await page.goto('/inventory')
  await expect(page.getByRole('table')).toContainText('Hàng hóa · Định mức')
  await expect(page.getByRole('table')).toContainText('Sản phẩm · Mở bán')
  const roseRow = page.getByRole('row').filter({ hasText: 'Hồng Đà Lạt' })
  await roseRow.getByRole('button', { name: 'Ẩn' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Tồn kho phải bằng 0 trước khi ẩn' })).toBeVisible()

  // Recipe editor saves scaled batch -> normalized per-output rate
  await page.goto('/production/recipes?modal=edit&product=33333333-3333-4333-8333-333333333333')
  const recipeDialog = page.getByRole('dialog')
  await expect(recipeDialog).toBeVisible()
  await recipeDialog.getByLabel(/Số sản phẩm trong mẻ định mức/).fill('2')
  await recipeDialog.locator('input[id^="recipe-qty-"]').first().fill('10')
  await recipeDialog.getByRole('button', { name: 'Lưu công thức' }).click()
  await expect(recipeDialog).toHaveCount(0)
  await expect(page.getByText('5 cành')).toBeVisible()

  // Adjust flexible material to 0 -> archive + restore + inspect linked movement in history
  await page.goto('/inventory')
  await page.getByRole('button', { name: 'Điều chỉnh' }).click()
  const adjDialog = page.getByRole('dialog')
  await selectRadixOption(page, '#adjust-item-id', 'Giấy gói kraft')
  await adjDialog.getByLabel(/Thay đổi số lượng/).fill('-4')
  await adjDialog.getByLabel(/Lý do kiểm kho/).fill('Kiểm kho hết giấy cuối ngày')
  await adjDialog.getByRole('button', { name: 'Ghi điều chỉnh' }).click()
  await expect(adjDialog).toHaveCount(0)

  const kraftRow = page.getByRole('row').filter({ hasText: 'Giấy gói kraft' })
  await kraftRow.getByRole('button', { name: 'Ẩn' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Giấy gói kraft' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Hàng đã ẩn' }).click()
  await page.getByRole('row').filter({ hasText: 'Giấy gói kraft' }).getByRole('button', { name: 'Khôi phục' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Giấy gói kraft' })).toHaveCount(0)

  await page.getByRole('link', { name: 'Lịch sử kho' }).first().click()
  await expect(page.getByRole('link', { name: 'Kiểm kho' })).toBeVisible()

  // Overview links route cleanly to split pages without runtime console/page errors
  const runtime = trackRuntimeErrors(page)
  await page.getByRole('link', { name: 'Tổng quan' }).click()
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: /Làm sản phẩm/ })).toBeVisible()
  await expect(main.getByRole('link', { name: /Bán sản phẩm/ })).toBeVisible()
  await expect(main.getByRole('link', { name: /Mở kho/ })).toBeVisible()
  expect(runtime.pageErrors).toEqual([])
  expect(runtime.consoleErrors).toEqual([])
})
