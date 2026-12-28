import { test, expect, type Page } from '@playwright/test'

const visitOn = async (page: Page, isoDate: string) => {
  await page.clock.setFixedTime(new Date(isoDate))
  await page.goto('/')
}

const visitWithSnow = async (page: Page) => {
  await page.clock.install({ time: new Date('2026-12-24T12:00:00') })
  await page.goto('/')
  const snow = page.locator('canvas.seasonal-effect[data-mode="snow"]')
  await expect(snow).toBeAttached()
  // Piles are measured asynchronously, so advance the page's clock until snow shows up
  await expect(async () => {
    await page.clock.runFor(1000)
    expect(Number(await snow.getAttribute('data-settled'))).toBeGreaterThan(0)
  }).toPass()
  return snow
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

  test('the mouse only brushes off the snow it touches', async ({ page }) => {
    const snow = await visitWithSnow(page)
    await page.clock.runFor(5000)
    const photo = (await page.locator('[data-snow="round"]').boundingBox())!
    const middle = photo.x + photo.width / 2
    const shakeAboveThePage = [100, 300, 100, 300, 100, 300].map((x) => ({ x, y: -500 }))
    const acrossThePhoto = [
      { x: middle - 20, y: -500 }, { x: middle - 20, y: photo.y }, { x: middle + 20, y: photo.y },
    ]

    // All in one task, before a new frame can add snow, and with fixed timestamps so the speed is always the same
    const settled = await snow.evaluate((canvas: HTMLElement, points) => points.map(({ x, y }, i) => {
      const event = new MouseEvent('mousemove', { clientX: x, clientY: y })
      Object.defineProperty(event, 'timeStamp', { value: 1000 + i * 100 })
      window.dispatchEvent(event)
      return Number(canvas.dataset.settled)
    }), [...shakeAboveThePage, ...acrossThePhoto])

    // The first move only tells where the mouse is
    const [, before, ...shaken] = settled.slice(0, shakeAboveThePage.length)
    expect(before).toBeGreaterThan(0)
    expect(shaken).toEqual(shaken.map(() => before))

    const brushed = settled.at(-1)
    expect(brushed).toBeLessThan(before!)
    expect(brushed).toBeGreaterThan(0)
  })

  test('snow gathers on the page and a shake drops it', async ({ page }) => {
    const snow = await visitWithSnow(page)

    const sense = (y: number) => snow.evaluate((canvas: HTMLElement, y) => {
      const accelerationIncludingGravity = { x: 0, y, z: 0 }
      window.dispatchEvent(Object.assign(new Event('devicemotion'), { accelerationIncludingGravity }))
      return Number(canvas.dataset.settled)
    }, y)

    // A phone held upright keeps the snow it had: gravity still points down
    await page.clock.runFor(5000)
    const before = await sense(9.8)
    await page.clock.runFor(1000)
    expect(await sense(9.8)).toBeGreaterThanOrEqual(before)

    // Read in the same task as the shake, before a new frame can add snow
    expect(await sense(40)).toBe(0)
  })

  test('does not block clicks', async ({ page }) => {
    await visitOn(page, '2026-12-10T12:00:00')
    await expect(page.locator('.seasonal-effect')).toHaveCSS('pointer-events', 'none')
  })
})
