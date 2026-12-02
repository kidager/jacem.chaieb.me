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

  test('does not block clicks', async ({ page }) => {
    await visitOn(page, '2026-12-10T12:00:00')
    await expect(page.locator('.seasonal-effect')).toHaveCSS('pointer-events', 'none')
  })
})
