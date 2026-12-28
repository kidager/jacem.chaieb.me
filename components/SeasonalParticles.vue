<script setup lang="ts">
// Opera Mini has no canvas animation loop: the effect then simply never starts
/* eslint-disable compat/compat */
import { ref, onMounted, onUnmounted } from 'vue'
import { useSeasonMotion } from '~/composables/useSeasonMotion'
import { useSnowPiles } from '~/composables/useSnowPiles'
import type { Grain, Point } from '~/utils/snowPile'

// intensity: 0..1 share of the full particle count
const props = defineProps<{ mode: 'snow' | 'confetti', intensity: number }>()

const CONFETTI_COLORS = ['#ff5722', '#ffc107', '#ffeb3b', '#4caf50', '#00bcd4', '#2196f3', '#9c27b0', '#e91e63']
const MARGIN = 20
// Pull on loose snow, in px/s² per g
const GRAIN_GRAVITY = 900
// Air drag per second for a grain of 1px radius, lower for bigger ones
const GRAIN_DRAG = 3.5
// Flakes are mostly air: a shake moves them much less than loose snow
const FLAKE_JOLT = 0.3

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  fallSpeed: number
  // How fast the particle catches up with gravity changes, per second
  response: number
  swayAmplitude: number
  swaySpeed: number
  phase: number
  rotation: number
  spin: number
  baseSpin: number
  opacity: number
  color: string
}

interface LooseGrain extends Grain {
  vx: number
  vy: number
  drag: number
}

const canvas = ref<HTMLCanvasElement>()
const isConfetti = props.mode === 'confetti'

const random = (min: number, max: number) => min + Math.random() * (max - min)

let particles: Particle[] = []
let grains: LooseGrain[] = []
let frameId = 0
let lastTime = 0
let frameCount = 0
let snowColor = '#fff'
let width = 0
let height = 0

// Snow knocked off the page's elements: it falls out of view without settling again
const loosen = (released: Grain[], push: Point = { x: 0, y: 0 }) => {
  for (const grain of released) {
    // Not every grain catches the push equally, so the pile breaks up instead of moving as a block
    const share = random(0.3, 1)
    grains.push({
      ...grain,
      vx: push.x * share + random(-15, 15),
      vy: push.y * share + random(-15, 15),
      // Limited for the finest grains, to stay stable at low frame rates
      drag: (GRAIN_DRAG * random(0.7, 1.3)) / Math.max(0.4, grain.radius),
    })
  }
}

const showSettled = () => {
  if (canvas.value && piles) {canvas.value.dataset.settled = piles.total().toFixed(0)}
}

const dropSnow = () => {
  if (!piles) {return}
  loosen(piles.shakeOff())
  showSettled()
}

const brushSnow = (from: Point, to: Point, push: Point, radius: number) => {
  if (!piles) {return}
  loosen(piles.swipe(from, to, radius), push)
  showSettled()
}

// Snow-globe shake: throw every piece in a random direction, gravity brings it back
const swirlConfetti = () => {
  for (const p of particles) {
    const angle = random(0, Math.PI * 2)
    const force = random(300, 700)
    p.vx += Math.cos(angle) * force
    p.vy += Math.sin(angle) * force
    p.spin *= 4
  }
}

// The mouse or finger only moves the snow it touches, the page itself is not shaken
const motion = useSeasonMotion(isConfetti
  ? { onShake: swirlConfetti, onPointerShake: swirlConfetti }
  : { onShake: dropSnow, onSwipe: brushSnow })

const piles = isConfetti
  ? null
  : useSnowPiles(() => ({ x: motion.gravityX, y: motion.gravityY }), () => props.intensity)

const createParticle = (): Particle => {
  const spin = random(-0.6, 0.6)
  return {
  x: random(0, width),
  y: random(0, height),
  vx: 0,
  vy: 0,
  size: isConfetti ? random(6, 10) : random(3, 6),
  fallSpeed: isConfetti ? random(40, 80) : random(25, 60),
  response: random(0.4, 1.2),
  swayAmplitude: random(8, 22),
  swaySpeed: random(0.5, 1.5),
  phase: random(0, Math.PI * 2),
  rotation: random(0, Math.PI * 2),
  spin,
  baseSpin: spin,
  opacity: random(0.5, 0.9),
  color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)] ?? '#ff5722',
  }
}

const resize = () => {
  if (!canvas.value) {return}
  const ratio = window.devicePixelRatio || 1
  // Not window.innerWidth: it includes the scrollbar, which would squeeze the drawing
  width = canvas.value.clientWidth
  height = canvas.value.clientHeight
  canvas.value.width = width * ratio
  canvas.value.height = height * ratio
  canvas.value.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, 0)

  const fullCount = Math.min(60, Math.max(20, (width * height) / 25000))
  const count = Math.max(5, Math.round(fullCount * props.intensity))
  while (particles.length < count) {particles.push(createParticle())}
  particles.length = count
}

// Back to the side the snow falls from
const respawn = (p: Particle) => {
  p.x = random(0, width)
  p.y = random(0, height)
  if (Math.abs(motion.gravityY) >= Math.abs(motion.gravityX)) {
    p.y = motion.gravityY > 0 ? -MARGIN : height + MARGIN
  } else {
    p.x = motion.gravityX > 0 ? -MARGIN : width + MARGIN
  }
}

const drawGrains = (ctx: CanvasRenderingContext2D, dt: number) => {
  const pullX = (motion.gravityX + motion.joltX) * GRAIN_GRAVITY
  const pullY = (motion.gravityY + motion.joltY) * GRAIN_GRAVITY
  ctx.beginPath()
  for (const g of grains) {
    // Fine grains are held back by the air more, so the snow spreads into powder as it falls
    g.vx += (pullX - g.vx * g.drag) * dt
    g.vy += (pullY - g.vy * g.drag) * dt
    g.x += g.vx * dt
    g.y += g.vy * dt
    ctx.moveTo(g.x + g.radius, g.y)
    ctx.arc(g.x, g.y, g.radius, 0, Math.PI * 2)
  }
  ctx.fill()
  grains = grains.filter((g) =>
    g.x > -MARGIN && g.x < width + MARGIN && g.y > -MARGIN && g.y < height + MARGIN)
}

const drawFlake = (ctx: CanvasRenderingContext2D, p: Particle) => {
  ctx.lineWidth = Math.max(1, p.size / 4)
  for (let arm = 0; arm < 6; arm++) {
    ctx.rotate(Math.PI / 3)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, -p.size)
    if (p.size >= 4) {
      const branch = p.size * 0.55
      ctx.moveTo(0, -branch)
      ctx.lineTo(-p.size * 0.3, -branch - p.size * 0.3)
      ctx.moveTo(0, -branch)
      ctx.lineTo(p.size * 0.3, -branch - p.size * 0.3)
    }
    ctx.stroke()
  }
}

const drawConfetti = (ctx: CanvasRenderingContext2D, p: Particle) => {
  // Flip around one axis so the piece looks like it tumbles in 3D
  ctx.scale(1, Math.cos(p.rotation * 1.7))
  ctx.fillStyle = p.color
  ctx.fillRect(-p.size / 2, -p.size * 0.225, p.size, p.size * 0.45)
}

const frame = (time: number) => {
  frameId = requestAnimationFrame(frame)
  const ctx = canvas.value?.getContext('2d')
  if (!ctx) {return}

  const dt = Math.min(0.05, (time - (lastTime || time)) / 1000)
  lastTime = time

  // Follow theme changes without reading styles every frame
  if (frameCount++ % 30 === 0 && canvas.value) {
    snowColor = getComputedStyle(canvas.value).color
    showSettled()
  }

  ctx.clearRect(0, 0, width, height)
  ctx.strokeStyle = snowColor
  ctx.lineCap = 'round'

  if (piles) {
    ctx.fillStyle = snowColor
    loosen(piles.settle(dt))
    piles.draw(ctx)
    drawGrains(ctx, dt)
  }

  for (const p of particles) {
    p.phase += p.swaySpeed * dt
    const sway = Math.sin(p.phase) * p.swayAmplitude
    // Sway runs perpendicular to gravity
    const targetX = motion.gravityX * p.fallSpeed - motion.gravityY * sway
    const targetY = motion.gravityY * p.fallSpeed + motion.gravityX * sway
    const catchUp = Math.min(1, p.response * dt)
    p.vx += (targetX - p.vx) * catchUp
    p.vy += (targetY - p.vy) * catchUp
    if (piles) {
      p.vx += motion.joltX * GRAIN_GRAVITY * FLAKE_JOLT * dt
      p.vy += motion.joltY * GRAIN_GRAVITY * FLAKE_JOLT * dt
    }
    const from = { x: p.x, y: p.y }
    p.x += p.vx * dt
    p.y += p.vy * dt
    if (piles?.land(from, p, p.size)) {respawn(p)}
    p.rotation += p.spin * dt
    p.spin += (p.baseSpin - p.spin) * catchUp

    // Wrap around in any direction, so gravity can point anywhere
    const spanX = width + MARGIN * 2
    const spanY = height + MARGIN * 2
    p.x = ((((p.x + MARGIN) % spanX) + spanX) % spanX) - MARGIN
    p.y = ((((p.y + MARGIN) % spanY) + spanY) % spanY) - MARGIN

    ctx.save()
    ctx.globalAlpha = p.opacity
    ctx.translate(p.x, p.y)
    ctx.rotate(p.rotation)
    if (isConfetti) {drawConfetti(ctx, p)} else {drawFlake(ctx, p)}
    ctx.restore()
  }
}

onMounted(() => {
  resize()
  window.addEventListener('resize', resize)
  frameId = requestAnimationFrame(frame)
})

onUnmounted(() => {
  window.removeEventListener('resize', resize)
  cancelAnimationFrame(frameId)
})
</script>

<template>
  <canvas
    ref="canvas"
    class="seasonal-effect"
    :data-mode="mode"
    :data-intensity="intensity.toFixed(2)"
    aria-hidden="true"
  />
</template>

<style lang="scss" scoped>
.seasonal-effect {
  position: fixed;
  z-index: 1000;
  inset: 0;

  width: 100%;
  height: 100%;

  // Read by the canvas as the snow colour
  color: $snow-color;

  pointer-events: none;

  .dark-theme & {
    color: $dark-snow-color;
  }

  @media (prefers-reduced-motion: reduce) {
    display: none;
  }
}
</style>
