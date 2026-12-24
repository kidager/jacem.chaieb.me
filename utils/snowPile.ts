// Snow resting on one solid shape, as a height profile along the side facing up.
// Everything is in the shape's own coordinates, in px: v runs along gravity, u across it.

export interface Point { x: number, y: number }
export interface Grain extends Point { radius: number }

export interface PileOptions {
  maxDepth: number
  // Gaps and dips up to this wide are bridged
  bridge: number
}

export interface Pile extends PileOptions {
  outline: Point[]
  gravity: Point
  // Index of the first bin, counted from u = 0
  start: number
  // v of the shape's upper side per bin, Infinity where there is nothing to land on
  surface: Float64Array
  capacity: Float64Array
  depth: Float64Array
}

// Width of a bin in px, half a pixel to follow the shape of small letters
const BIN = 0.5
// Smaller tilts keep the snow in place, so sensor jitter does not shed it
const TILT_THRESHOLD = Math.cos((20 * Math.PI) / 180)
// Snow holds fully up to the first slope, not at all from the second
const FULL_SLOPE = 0.6
const BARE_SLOPE = 1.6
const SLOPE_REACH = 6
// A bigger step between two bins separates two ledges
const MAX_STEP = 1.5
// Nothing holds on a narrower ledge
const MIN_LEDGE = 1
// Snow on a thin stem stays low instead of growing into a tower
const DEPTH_PER_WIDTH = 0.8
const GRAIN_SIZE = 2.5

const toFrame = (p: Point, g: Point) => ({ u: p.x * g.y - p.y * g.x, v: p.x * g.x + p.y * g.y })
const fromFrame = (u: number, v: number, g: Point): Point => ({ x: u * g.y + v * g.x, y: v * g.y - u * g.x })
const binAt = (pile: Pick<Pile, 'start'>, u: number) => Math.floor(u / BIN) - pile.start
const middleOf = (pile: Pile, bin: number) => (pile.start + bin + 0.5) * BIN

const unevenness = (px: number) => 0.85 + 0.1 * Math.sin(px * 0.05) + 0.05 * Math.sin(px * 0.17 + 1)

const slidingExtreme = (values: Float64Array, radius: number, pick: (...values: number[]) => number) =>
  values.map((_, i) => pick(...values.subarray(Math.max(0, i - radius), i + radius + 1)))

const buildSurface = (outline: Point[], gravity: Point, bridge: number) => {
  const projected = outline.map((p) => toFrame(p, gravity))
  let min = Infinity
  let max = -Infinity
  for (const { u } of projected) {
    min = Math.min(min, u)
    max = Math.max(max, u)
  }
  const radius = Math.max(1, Math.ceil(bridge / 2 / BIN))
  const padding = radius * 2
  const start = Math.floor(min / BIN) - padding
  const raw = new Float64Array(Math.floor(max / BIN) - start + padding + 1).fill(Infinity)
  for (const { u, v } of projected) {
    const bin = binAt({ start }, u)
    raw[bin] = Math.min(raw[bin]!, v)
  }

  // Morphological closing: fills narrow gaps and dips, leaves the rest as is
  const closed = slidingExtreme(slidingExtreme(raw, radius, Math.min), radius, Math.max)

  // Soften the pixel steps of the outline, but not real edges
  const surface = closed.map((v, i) => {
    if (v === Infinity) {return v}
    const near = closed.subarray(Math.max(0, i - 1), i + 2).filter((other) => Math.abs(other - v) <= 1)
    return near.reduce((sum, other) => sum + other, 0) / near.length
  })
  return { start, surface }
}

const sameLedge = (surface: Float64Array, a: number, b: number) =>
  Math.abs((surface[a] ?? Infinity) - (surface[b] ?? Infinity)) <= MAX_STEP

const buildCapacity = (surface: Float64Array, start: number, maxDepth: number) => {
  // Bins to the end of the ledge on each side
  const fromLeft = new Float64Array(surface.length)
  const fromRight = new Float64Array(surface.length)
  for (let i = 0; i < surface.length; i++) {
    fromLeft[i] = sameLedge(surface, i - 1, i) ? fromLeft[i - 1]! + 1 : 0
  }
  for (let i = surface.length - 1; i >= 0; i--) {
    fromRight[i] = sameLedge(surface, i + 1, i) ? fromRight[i + 1]! + 1 : 0
  }

  return surface.map((v, i) => {
    const left = fromLeft[i]!
    const right = fromRight[i]!
    const ledge = (left + right + 1) * BIN
    if (v === Infinity || ledge < MIN_LEDGE) {return 0}
    const before = i - Math.min(SLOPE_REACH / BIN, left)
    const after = i + Math.min(SLOPE_REACH / BIN, right)
    const slope = Math.abs(surface[after]! - surface[before]!) / ((after - before) * BIN)
    const grip = Math.min(1, Math.max(0, (BARE_SLOPE - slope) / (BARE_SLOPE - FULL_SLOPE)))
    const limit = Math.min(maxDepth, ledge * DEPTH_PER_WIDTH)
    const edge = Math.sqrt(Math.min(1, ((Math.min(left, right) + 0.5) * BIN) / Math.min(limit, ledge / 2)))
    return limit * grip * edge * unevenness((start + i) * BIN)
  })
}

export const createPile = (outline: Point[], gravity: Point, options: PileOptions): Pile => {
  const { start, surface } = buildSurface(outline, gravity, options.bridge)
  return {
    ...options,
    outline,
    gravity: { ...gravity },
    start,
    surface,
    capacity: buildCapacity(surface, start, options.maxDepth),
    depth: new Float64Array(surface.length),
  }
}

// In px²
export const totalSnow = (pile: Pile) => pile.depth.reduce((sum, depth) => sum + depth, 0) * BIN

// Depth of the snow right above or below a point of the shape
export const depthAt = (pile: Pile, at: Point) => pile.depth[binAt(pile, toFrame(at, pile.gravity).u)] ?? 0

const fill = (pile: Pile, bin: number, amount: number) => {
  pile.depth[bin] = Math.min(pile.capacity[bin]!, pile.depth[bin]! + amount)
}

// Fine snow, too small to be drawn as flakes, settling evenly on the whole upper side
export const dust = (pile: Pile, amount: number) => {
  for (let i = 0; i < pile.depth.length; i++) {fill(pile, i, amount * unevenness(i * BIN * 3))}
}

// True when moving from one point to the other goes down through the top of the snow
export const crossesTop = (pile: Pile, from: Point, to: Point) => {
  const before = toFrame(from, pile.gravity)
  const after = toFrame(to, pile.gravity)
  const bin = binAt(pile, after.u)
  const surface = pile.surface[bin] ?? Infinity
  if (surface === Infinity) {return false}
  const top = surface - pile.depth[bin]!
  return before.v < top && after.v >= top
}

export const addFlake = (pile: Pile, at: Point, size: number) => {
  const centre = binAt(pile, toFrame(at, pile.gravity).u)
  const reach = Math.ceil((size * 3) / BIN)
  for (let i = Math.max(0, centre - reach); i <= Math.min(pile.depth.length - 1, centre + reach); i++) {
    fill(pile, i, size * 0.3 * Math.exp(-((((i - centre) * BIN) / size) ** 2) / 2))
  }
}

// Clears the matching bins and returns their snow as grains, each one where that snow was.
// The grains add up to the same area as the snow they replace.
const release = (pile: Pile, matches: (point: Point, bin: number) => boolean): Grain[] => {
  const grains: Grain[] = []
  let count = 0
  let depths = 0
  let surfaces = 0

  const breakUp = (end: number) => {
    if (count === 0) {return}
    const depth = depths / count
    const layers = Math.max(1, Math.round(depth / GRAIN_SIZE))
    const radius = Math.sqrt((count * BIN * depth) / layers / Math.PI)
    const u = (pile.start + end - count / 2) * BIN
    for (let layer = 0; layer < layers; layer++) {
      const v = surfaces / count - ((layer + 0.5) / layers) * depth
      grains.push({ ...fromFrame(u, v, pile.gravity), radius })
    }
    count = depths = surfaces = 0
  }

  for (let i = 0; i < pile.depth.length; i++) {
    const depth = pile.depth[i]!
    const point = fromFrame(middleOf(pile, i), pile.surface[i]! - depth / 2, pile.gravity)
    if (depth === 0 || !matches(point, i)) {
      breakUp(i)
      continue
    }
    if (count * BIN >= GRAIN_SIZE || !sameLedge(pile.surface, i - 1, i)) {breakUp(i)}
    count++
    depths += depth
    surfaces += pile.surface[i]!
    pile.depth[i] = 0
  }
  breakUp(pile.depth.length)
  return grains
}

export const releaseAll = (pile: Pile) => release(pile, () => true)

export const releaseAlong = (pile: Pile, from: Point, to: Point, radius: number) => {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const lengthSquared = dx * dx + dy * dy
  return release(pile, (p) => {
    const along = lengthSquared === 0 ? 0 : ((p.x - from.x) * dx + (p.y - from.y) * dy) / lengthSquared
    const t = Math.min(1, Math.max(0, along))
    return Math.hypot(p.x - from.x - t * dx, p.y - from.y - t * dy) <= radius
  })
}

// Follows a change of gravity: snow still on the upper side stays, the rest comes loose
export const tilt = (pile: Pile, gravity: Point): Grain[] => {
  if (pile.gravity.x * gravity.x + pile.gravity.y * gravity.y >= TILT_THRESHOLD) {return []}

  const next = createPile(pile.outline, gravity, pile)
  const grains = release(pile, (_, i) => {
    const contact = fromFrame(middleOf(pile, i), pile.surface[i]!, pile.gravity)
    const { u, v } = toFrame(contact, gravity)
    const bin = binAt(next, u)
    if (Math.abs((next.surface[bin] ?? Infinity) - v) > MAX_STEP) {return true}
    // Neighbours too, as bins do not map one to one between two angles
    for (const j of [bin - 1, bin, bin + 1]) {
      next.depth[j] = Math.min(next.capacity[j] ?? 0, Math.max(next.depth[j] ?? 0, pile.depth[i]!))
    }
    return false
  })
  Object.assign(pile, next)
  return grains
}

export const drawPile = (ctx: CanvasRenderingContext2D, pile: Pile) => {
  const lineTo = (bin: number, v: number) => {
    const p = fromFrame(middleOf(pile, bin), v, pile.gravity)
    ctx.lineTo(p.x, p.y)
  }
  const covered = (bin: number) => (pile.depth[bin] ?? 0) > 0.1

  ctx.beginPath()
  for (let first = 0; first < pile.depth.length; first++) {
    if (!covered(first)) {continue}
    let last = first
    while (covered(last + 1) && sameLedge(pile.surface, last, last + 1)) {last++}
    const start = fromFrame(middleOf(pile, first), pile.surface[first]!, pile.gravity)
    ctx.moveTo(start.x, start.y)
    for (let i = first; i <= last; i++) {lineTo(i, pile.surface[i]! - pile.depth[i]!)}
    // Overlap the shape a little so no gap shows between it and the snow
    for (let i = last; i >= first; i--) {lineTo(i, pile.surface[i]! + 0.25)}
    ctx.closePath()
    first = last
  }
  ctx.fill()
}
