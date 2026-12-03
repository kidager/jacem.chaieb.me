import { test, expect, type Page } from '@playwright/test'

const visitOn = async (page: Page, isoDate: string) => {
  await page.clock.setFixedTime(new Date(isoDate))
  await page.goto('/')
}

test.describe('Seasonal effect', () => {
  test('snows in December', async ({ page }) => {
    await visitOn(page, '2026-12-10T12:00:00')
    await expect(page.locator('canvas.seasonal-effect[data-mode="snow"]')).toBeAttached()
  })

  test('confetti on December 5th', async ({ page }) => {
    await visitOn(page, '2026-12-05T12:00:00')
    await expect(page.locator('canvas.seasonal-effect[data-mode="confetti"]')).toBeAttached()
  })

  test('nothing outside December', async ({ page }) => {
    await visitOn(page, '2026-06-15T12:00:00')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.seasonal-effect')).toHaveCount(0)
  })

  test('nothing with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await visitOn(page, '2026-12-10T12:00:00')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.seasonal-effect')).toHaveCount(0)
  })

  test('snow builds up to December 24th, then fades out', async ({ page }) => {
    const snow = page.locator('canvas.seasonal-effect[data-mode="snow"]')

    await visitOn(page, '2026-12-01T00:00:00')
    await expect(snow).toHaveAttribute('data-intensity', '0.25')

    await visitOn(page, '2026-12-24T00:00:00')
    await expect(snow).toHaveAttribute('data-intensity', '1.00')

    await visitOn(page, '2026-12-31T23:00:00')
    await expect(snow).toHaveAttribute('data-intensity', '0.25')
  })

  test('confetti stays at full intensity', async ({ page }) => {
    await visitOn(page, '2026-12-05T12:00:00')
    await expect(page.locator('canvas.seasonal-effect[data-mode="confetti"]')).toHaveAttribute('data-intensity', '1.00')
  })

  test('survives a mouse shake', async ({ page }) => {
    await visitOn(page, '2026-12-05T12:00:00')
    const confetti = page.locator('canvas.seasonal-effect[data-mode="confetti"]')
    await expect(confetti).toBeAttached()
    for (const x of [200, 600, 200, 600, 200]) {
      await page.mouse.move(x, 300, { steps: 2 })
    }
    await expect(confetti).toBeAttached()
  })

  test('does not block clicks', async ({ page }) => {
    await visitOn(page, '2026-12-10T12:00:00')
    await expect(page.locator('.seasonal-effect')).toHaveCSS('pointer-events', 'none')
  })
})
