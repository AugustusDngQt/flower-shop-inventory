import { expect, test } from '@playwright/test'

test('isolated preview shell renders all Vietnamese routes without Supabase/R2 or runtime errors', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const badResponses: string[] = []
  const externalUrls: string[] = []

  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  page.on('request', (req) => {
    const url = req.url()
    if (!url.startsWith('http://127.0.0.1:3110') && !url.startsWith('data:') && !url.startsWith('blob:')) {
      externalUrls.push(url)
    }
  })
  page.on('response', (res) => {
    if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`)
  })

  for (const [route, heading] of [
    ['/', 'Một ngày dịu dàng'],
    ['/goods', 'Hàng hóa'],
    ['/receipts', 'Phiếu nhập hàng'],
    ['/production', 'Làm sản phẩm'],
    ['/production/recipes', 'Công thức sản phẩm'],
    ['/sales', 'Bán hàng'],
    ['/inventory', 'Danh mục & tồn kho'],
    ['/inventory/history', 'Lịch sử biến động kho'],
  ]) {
    await page.goto(route)
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible()
  }

  expect(externalUrls).toEqual([])
  expect(badResponses).toEqual([])
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('preview layout stays responsive on mobile viewport without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const route of ['/', '/goods', '/receipts', '/production', '/sales', '/inventory', '/inventory/history']) {
    await page.goto(route)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const check = await page.evaluate(() => {
      const sw = document.documentElement.scrollWidth
      const iw = window.innerWidth
      if (sw <= iw + 1) return { overflow: false, offenders: [] as string[] }
      const offenders = Array.from(document.querySelectorAll('main *, header *, .wb-preview-bar *'))
        .filter((el) => el.getBoundingClientRect().right > iw + 1)
        .slice(0, 8)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className || '').slice(0, 60)}=${Math.round(el.getBoundingClientRect().right)}`)
      return { overflow: true, sw, iw, offenders }
    })
    expect(check, `Route ${route} mobile overflow: ${JSON.stringify(check)}`).toEqual(
      expect.objectContaining({ overflow: false }),
    )
  }
})
