// Opera Mini has no canvas animation loop: the effect then simply never starts
/* eslint-disable compat/compat */
import { onMounted, onUnmounted } from 'vue'
import { findSolidShapes, type SolidShape } from '~/utils/snowOutline'
import {
  addFlake, createPile, crossesTop, drawPile, dust, releaseAll, releaseAlong, tilt, totalSnow,
  type Grain, type Pile, type Point,
} from '~/utils/snowPile'

interface PlacedPile { shape: SolidShape, pile: Pile }

// px of snow per second at full intensity: visible within half a minute
const DUST_RATE = 0.12
const SWIPE_RADIUS = 16
// Most flakes drift past in front, otherwise the photo would shelter everything below it
const LANDING_CHANCE = 0.35

const maxDepthFor = (height: number, intensity: number) =>
  Math.min(14, Math.max(3, height * 0.2)) * (0.4 + 0.6 * intensity)

// Snow resting on the page's solid elements. All points taken and returned are in viewport px.
export function useSnowPiles(gravity: () => Point, intensity: () => number) {
  let placed: PlacedPile[] = []
  let measurement = 0
  let mounted = false
  let observer: ResizeObserver | undefined

  const offset = ({ shape }: PlacedPile) => ({ x: shape.x - window.scrollX, y: shape.y - window.scrollY })
  const toLocal = (p: Point, o: Point) => ({ x: p.x - o.x, y: p.y - o.y })

  const collect = (release: (pile: Pile, o: Point) => Grain[]) => placed.flatMap((item) => {
    const o = offset(item)
    return release(item.pile, o).map((grain) => ({ ...grain, x: grain.x + o.x, y: grain.y + o.y }))
  })

  const measure = async () => {
    const current = ++measurement
    const next = await Promise.all(findSolidShapes().map(async (shape): Promise<PlacedPile | null> => {
      // Same size means it only moved: keep its snow
      const existing = placed.find(({ shape: old }) => old.key === shape.key
        && Math.abs(old.width - shape.width) < 0.5 && Math.abs(old.height - shape.height) < 0.5)
      if (existing) {return { shape, pile: existing.pile }}

      const outline = await shape.outline()
      if (outline.length === 0) {return null}
      const options = { maxDepth: maxDepthFor(shape.height, intensity()), bridge: shape.bridge }
      return { shape, pile: createPile(outline, gravity(), options) }
    }))
    // A newer measurement started, or the component is gone
    if (current !== measurement || !mounted) {return}
    placed = next.filter((item) => item !== null)
  }

  onMounted(async () => {
    mounted = true
    await document.fonts.ready
    if (!mounted) {return}
    observer = new ResizeObserver(() => {void measure()})
    observer.observe(document.body)
  })

  onUnmounted(() => {
    mounted = false
    observer?.disconnect()
  })

  return {
    // Grows the piles and returns the snow that slid off because gravity turned
    settle: (dt: number) => {
      const g = gravity()
      const grains = collect((pile) => tilt(pile, g))
      for (const { pile } of placed) {dust(pile, DUST_RATE * intensity() * dt)}
      return grains
    },
    land: (from: Point, to: Point, size: number) => placed.some((item) => {
      const o = offset(item)
      const at = toLocal(to, o)
      if (!crossesTop(item.pile, toLocal(from, o), at) || Math.random() > LANDING_CHANCE) {return false}
      addFlake(item.pile, at, size)
      return true
    }),
    shakeOff: () => collect(releaseAll),
    swipe: (from: Point, to: Point) =>
      collect((pile, o) => releaseAlong(pile, toLocal(from, o), toLocal(to, o), SWIPE_RADIUS)),
    draw: (ctx: CanvasRenderingContext2D) => {
      for (const item of placed) {
        const { x, y } = offset(item)
        ctx.save()
        ctx.translate(x, y)
        drawPile(ctx, item.pile)
        ctx.restore()
      }
    },
    total: () => placed.reduce((sum, { pile }) => sum + totalSnow(pile), 0),
  }
}
