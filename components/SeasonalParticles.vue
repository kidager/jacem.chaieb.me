<script setup lang="ts">
// Opera Mini has no canvas animation loop: the effect then simply never starts
/* eslint-disable compat/compat */
import { ref, onMounted, onUnmounted } from 'vue'
import { useSeasonMotion } from '~/composables/useSeasonMotion'

// intensity: 0..1 share of the full particle count
const props = defineProps<{ mode: 'snow' | 'confetti', intensity: number }>()

const CONFETTI_COLORS = ['#ff5722', '#ffc107', '#ffeb3b', '#4caf50', '#00bcd4', '#2196f3', '#9c27b0', '#e91e63']
// Max sideways wind from the mouse, in px/s: a light breeze, not a gust
const MAX_WIND = 25
const MARGIN = 20

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  fallSpeed: number
  // How fast the particle catches up with wind and gravity changes, per second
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

const canvas = ref<HTMLCanvasElement>()
const isConfetti = props.mode === 'confetti'

const random = (min: number, max: number) => min + Math.random() * (max - min)

let particles: Particle[] = []
let frameId = 0
let lastTime = 0
let frameCount = 0
let snowColor = '#fff'
let width = 0
let height = 0

const motion = useSeasonMotion(() => {
  if (!isConfetti) {return}
  // Snow-globe shake: throw every piece in a random direction, gravity brings it back
  for (const p of particles) {
    const angle = random(0, Math.PI * 2)
    const force = random(300, 700)
    p.vx += Math.cos(angle) * force
    p.vy += Math.sin(angle) * force
    p.spin *= 4
  }
})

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
  width = window.innerWidth
  height = window.innerHeight
  canvas.value.width = width * ratio
  canvas.value.height = height * ratio
  canvas.value.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, 0)

  const fullCount = Math.min(60, Math.max(20, (width * height) / 25000))
  const count = Math.max(5, Math.round(fullCount * props.intensity))
  while (particles.length < count) {particles.push(createParticle())}
  particles.length = count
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
  }

  const windX = motion.wind * MAX_WIND
  ctx.clearRect(0, 0, width, height)
  ctx.strokeStyle = snowColor
  ctx.lineCap = 'round'

  for (const p of particles) {
    p.phase += p.swaySpeed * dt
    const sway = Math.sin(p.phase) * p.swayAmplitude
    // Sway runs perpendicular to gravity, wind is always horizontal
    const targetX = motion.gravityX * p.fallSpeed - motion.gravityY * sway + windX
    const targetY = motion.gravityY * p.fallSpeed + motion.gravityX * sway
    const catchUp = Math.min(1, p.response * dt)
    p.vx += (targetX - p.vx) * catchUp
    p.vy += (targetY - p.vy) * catchUp
    p.x += p.vx * dt
    p.y += p.vy * dt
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
