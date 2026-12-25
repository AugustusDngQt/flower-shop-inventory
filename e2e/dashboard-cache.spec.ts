import { expect, test } from '@playwright/test'
import { createTestProduct, login } from './support/fixtures'

test('dashboard catalog loads on entry and is reused between Inventory and Goods', async ({ page }) => {
  await login(page)
  const catalogReads: string[] = []
  const documentNavigations: string[] = []
  let sessionReads = 0
  let sessionCheckStarted!: () => void
  const sessionCheckStartedPromise = new Promise<void>((resolve) => { sessionCheckStarted = resolve })
  let releaseSessionCheck!: () => void
  const sessionCheckGate = new Promise<void>((resolve) => { releaseSessionCheck = resolve })
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.resourceType() === 'document') documentNavigations.push(request.url())
  })
  let releaseCatalog!: () => void
  const catalogGate = new Promise<void>((resolve) => { releaseCatalog = resolve })
  await page.route('**/api/dashboard/catalog*', async (route) => {
    await catalogGate
    await route.continue()
  })
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname === '/api/dashboard/catalog') catalogReads.push(url.search)
  })
  await page.route('**/api/dashboard/session', async (route) => {
    sessionReads += 1
    if (sessionReads === 3) {
      sessionCheckStarted()
      await sessionCheckGate
    }
    await route.continue()
  })

  await page.getByRole('link', { name: 'Hàng hóa' }).hover()
  await page.waitForTimeout(200)
  expect(catalogReads).toHaveLength(0)

  const loaderVisible = expect(page.getByText('Đang tải kho…', { exact: true })).toBeVisible()
  const navigation = page.getByRole('link', { name: 'Danh mục & tồn kho' }).click()
  await loaderVisible
  releaseCatalog()
  await navigation
  await expect(page.getByRole('heading', { name: 'Danh mục & tồn kho' })).toBeVisible()
  await expect(page.getByText('Đang tải kho…', { exact: true })).toHaveCount(0)
  await expect.poll(() => catalogReads.length).toBe(1)
  await page.evaluate(() => {
    Object.assign(window, { __dashboardCacheTable: document.querySelector('table') })
  })

  await page.getByRole('link', { name: 'Hàng hóa' }).click()
  await expect(page.getByRole('heading', { name: 'Hàng hóa' })).toBeVisible()
  await page.getByRole('link', { name: 'Danh mục & tồn kho' }).click()
  await sessionCheckStartedPromise
  await expect(page).toHaveURL(/\/inventory(?:\?|$)/)
  const sameTableNodeVisible = await page.evaluate(() => {
    const browserWindow = window as Window & { __dashboardCacheTable?: Element | null }
    return [...document.querySelectorAll('table')].some((table) => (
      table === browserWindow.__dashboardCacheTable && table.getClientRects().length > 0
    ))
  })
  releaseSessionCheck()
  await expect(page.getByRole('heading', { name: 'Danh mục & tồn kho' })).toBeVisible()
  await expect(page.getByText('Đang tải kho…', { exact: true })).toHaveCount(0)
  expect(catalogReads).toHaveLength(1)
  expect(documentNavigations).toHaveLength(0)
  expect(sameTableNodeVisible).toBe(true)
})

test('a sale invalidates the cached stock catalog on the next Inventory visit', async ({ page }) => {
  const product = await createTestProduct({
    name: `E2E cache sale ${Date.now()}`, quantity: 5, pricePerUnit: 100, isSellable: true,
  })
  await login(page)
  const catalogReads: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname === '/api/dashboard/catalog') catalogReads.push(url.search)
  })

  await page.getByRole('link', { name: 'Danh mục & tồn kho' }).click()
  await expect(page.getByRole('table').getByText(product.name, { exact: true })).toBeVisible()
  await expect.poll(() => catalogReads.length).toBe(1)

  await page.getByRole('link', { name: 'Bán hàng' }).click()
  await page.getByRole('button', { name: 'Tạo đơn bán', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('#sale-prod-0').click()
  await page.getByRole('option', { name: new RegExp(product.name) }).click()
  await dialog.locator('#sale-qty-0').fill('1')
  await dialog.locator('#sale-price-0').fill('100')
  await dialog.getByRole('button', { name: 'Hoàn tất bán hàng' }).click()
  await expect(page.getByText(/Đã hoàn tất đơn bán #/)).toBeVisible()

  await page.getByRole('link', { name: 'Danh mục & tồn kho' }).click()
  await expect.poll(() => catalogReads.length).toBe(2)
  await expect(page.getByRole('table').getByText(product.name, { exact: true })).toBeVisible()
})
