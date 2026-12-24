import { test, expect } from '@playwright/test'
import {
  addFlake, createPile, crossesTop, depthAt, dust, releaseAll, releaseAlong, tilt, totalSnow, type Point,
} from '../../utils/snowPile'

const DOWN = { x: 0, y: 1 }
const OPTIONS = { maxDepth: 10, bridge: 0 }

const tilted = (degrees: number): Point => {
  const angle = (degrees * Math.PI) / 180
  return { x: Math.sin(angle), y: Math.cos(angle) }
}

const steps = (length: number) => Array.from({ length: length * 2 + 1 }, (_, i) => i / 2)

const box = (width: number, height: number, left = 0, top = 0): Point[] => [
  ...steps(width).flatMap((x) => [{ x: left + x, y: top }, { x: left + x, y: top + height }]),
  ...steps(height).flatMap((y) => [{ x: left, y: top + y }, { x: left + width, y: top + y }]),
]

const circle = (radius: number): Point[] => Array.from({ length: 2000 }, (_, i) => ({
  x: radius + radius * Math.cos((i * Math.PI) / 1000),
  y: radius + radius * Math.sin((i * Math.PI) / 1000),
}))

test.describe('Snow pile', () => {
  test('gathers on the upper side, up to a limit', () => {
    const pile = createPile(box(100, 50), DOWN, OPTIONS)
    dust(pile, 1)
    expect(totalSnow(pile)).toBeGreaterThan(0)
    dust(pile, 1000)
    expect(Math.max(...pile.depth)).toBeGreaterThan(5)
    expect(Math.max(...pile.depth)).toBeLessThanOrEqual(10)
  })

  test('does not hold on steep sides', () => {
    const pile = createPile(circle(100), DOWN, OPTIONS)
    dust(pile, 1000)
    expect(depthAt(pile, { x: 100, y: 0 })).toBeGreaterThan(5)
    expect(depthAt(pile, { x: 5, y: 0 })).toBe(0)
  })

  test('stays lower on a thin stem than on a wide top', () => {
    const letter = [...box(3, 40), ...box(40, 20, 3, 20)]
    const pile = createPile(letter, DOWN, OPTIONS)
    dust(pile, 1000)
    const stem = depthAt(pile, { x: 1.5, y: 0 })
    expect(stem).toBeGreaterThan(1)
    expect(stem).toBeLessThan(3)
    expect(depthAt(pile, { x: 25, y: 0 })).toBeGreaterThan(5)
  })

  test('leaves the gap between two letters empty, unless it is bridged', () => {
    const letters = [...box(20, 20), ...box(20, 20, 24)]
    const separate = createPile(letters, DOWN, { maxDepth: 5, bridge: 0 })
    dust(separate, 1000)
    expect(depthAt(separate, { x: 22, y: 0 })).toBe(0)

    const bridged = createPile(letters, DOWN, { maxDepth: 5, bridge: 6 })
    dust(bridged, 1000)
    expect(depthAt(bridged, { x: 22, y: 0 })).toBeGreaterThan(0)
  })

  test('catches flakes coming from above only', () => {
    const pile = createPile(box(100, 50), DOWN, OPTIONS)
    expect(crossesTop(pile, { x: 50, y: -2 }, { x: 50, y: 2 })).toBe(true)
    expect(crossesTop(pile, { x: 50, y: 2 }, { x: 50, y: -2 })).toBe(false)
    expect(crossesTop(pile, { x: 150, y: -2 }, { x: 150, y: 2 })).toBe(false)

    addFlake(pile, { x: 50, y: 0 }, 5)
    expect(depthAt(pile, { x: 50, y: 0 })).toBeGreaterThan(0)
    expect(depthAt(pile, { x: 90, y: 0 })).toBe(0)
  })

  test('keeps its snow on a small tilt', () => {
    const pile = createPile(box(100, 50), DOWN, OPTIONS)
    dust(pile, 5)
    const before = totalSnow(pile)
    expect(tilt(pile, tilted(10))).toHaveLength(0)
    expect(totalSnow(pile)).toBe(before)
  })

  for (const { degrees, top } of [
    { degrees: 90, top: { x: 0, y: 25 } },
    { degrees: 180, top: { x: 50, y: 50 } },
    { degrees: -90, top: { x: 100, y: 25 } },
  ]) {
    test(`drops its snow and gathers on the new top at ${degrees} degrees`, () => {
      const pile = createPile(box(100, 50), DOWN, OPTIONS)
      dust(pile, 5)
      expect(tilt(pile, tilted(degrees)).length).toBeGreaterThan(0)
      expect(depthAt(pile, top)).toBe(0)

      dust(pile, 5)
      const g = tilted(degrees)
      const from = { x: top.x - g.x * 10, y: top.y - g.y * 10 }
      const to = { x: top.x + g.x * 2, y: top.y + g.y * 2 }
      expect(depthAt(pile, top)).toBeGreaterThan(0)
      expect(crossesTop(pile, from, to)).toBe(true)
    })
  }

  test('keeps the snow that is still on top after a tilt', () => {
    const pile = createPile(circle(100), DOWN, OPTIONS)
    dust(pile, 5)
    const before = totalSnow(pile)
    tilt(pile, tilted(30))
    expect(totalSnow(pile)).toBeGreaterThan(before * 0.4)
    expect(totalSnow(pile)).toBeLessThan(before)
  })

  test('a shake turns exactly the snow that was there into grains', () => {
    const pile = createPile(box(100, 50), DOWN, OPTIONS)
    dust(pile, 5)
    const before = totalSnow(pile)
    const deepest = Math.max(...pile.depth)
    const grains = releaseAll(pile)

    expect(totalSnow(pile)).toBe(0)
    expect(grains.reduce((sum, { radius }) => sum + Math.PI * radius ** 2, 0)).toBeCloseTo(before)
    // Every grain starts inside the snow, resting on the top side of the box
    expect(grains.every(({ x, y }) => x >= 0 && x <= 100.5 && y <= 0 && y >= -deepest)).toBe(true)
  })

  test('a swipe only clears what it touches', () => {
    const pile = createPile(box(100, 50), DOWN, OPTIONS)
    dust(pile, 5)
    const grains = releaseAlong(pile, { x: 20, y: -30 }, { x: 20, y: 30 }, 10)
    expect(grains.length).toBeGreaterThan(0)
    expect(grains.every(({ x }) => x >= 9 && x <= 31)).toBe(true)
    expect(depthAt(pile, { x: 20, y: 0 })).toBe(0)
    expect(depthAt(pile, { x: 60, y: 0 })).toBeGreaterThan(0)
  })
})
