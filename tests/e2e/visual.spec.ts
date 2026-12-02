import { test, expect } from '@playwright/test'

test.describe('Visual regression', () => {
  test.beforeEach(async ({ page }) => {
    // Outside December, so the seasonal effect never shows up in screenshots
    await page.clock.setFixedTime(new Date('2026-06-15T12:00:00'))
    await page.goto('/')
    await page.waitForLoadState('networkidle')
  })

  test('light mode full page', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('nuxt-color-mode', 'light')
    })
    await page.reload()
    await page.waitForLoadState('networkidle')

    await expect(page).toHaveScreenshot('full-page-light.png', {
      fullPage: true,
    })
  })

  test('dark mode full page', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('nuxt-color-mode', 'dark')
    })
    await page.reload()
    await page.waitForLoadState('networkidle')

    await expect(page).toHaveScreenshot('full-page-dark.png', {
      fullPage: true,
    })
  })
})
