import { expect, test } from '@playwright/test'

test('production form works without crypto.randomUUID on HTTP', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true })
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/production')
  await expect(page.getByRole('button', { name: 'Thêm số lượng', exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Tạo sản phẩm', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Số lượng sản phẩm thêm vào kho')).toHaveValue('1')
  await expect(dialog.getByLabel('Tên sản phẩm', { exact: true })).toBeEditable()
  await expect(dialog.locator('#make-output-product')).toHaveCount(0)
  const key = await dialog.locator('input[name="idempotency_key"]').inputValue()
  expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)

  const rows = dialog.locator('input[id^="make-in-qty-"]')
  const initialCount = await rows.count()
  await dialog.getByRole('button', { name: 'Thêm nguyên liệu', exact: true }).click()
  await expect(rows).toHaveCount(initialCount + 1)
  await dialog.getByRole('button', { name: 'Thêm vật tư', exact: true }).click()
  await expect(dialog.locator('input[id^="make-fl-qty-"]')).toHaveCount(1)
  await dialog.getByLabel('Số lượng sản phẩm thêm vào kho').fill('2')
  await expect(dialog.locator('input[name="idempotency_key"]')).toHaveValue(key)
  await dialog.getByRole('button', { name: 'Hủy' }).click()
  await page.goto('/production?modal=add')
  await expect(page.getByRole('dialog').getByLabel('Tên sản phẩm', { exact: true })).toBeEditable()
  await expect(page.getByRole('dialog').locator('#make-output-product')).toHaveCount(0)
  expect(errors).toEqual([])
})
