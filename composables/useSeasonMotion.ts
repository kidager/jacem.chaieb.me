import { onMounted, onUnmounted } from 'vue'
import type { Point } from '~/utils/snowPile'

export interface SeasonMotion {
  // Unit vector of "down" in screen coordinates (x right, y down)
  gravityX: number
  gravityY: number
  // How hard the device's own movement throws loose things around, in g, on the same axes
  joltX: number
  joltY: number
}

interface SeasonMotionHandlers {
  onShake: () => void
  // Quick left/right movement of the mouse or finger
  onPointerShake?: () => void
  // The mouse or finger moved: push is its velocity in px/s, radius its size in px
  onSwipe?: (from: Point, to: Point, push: Point, radius: number) => void
}

const SHAKE_THRESHOLD = 25
const SHAKE_COOLDOWN = 1000
// Below this gravity magnitude (device lying flat) the direction is too noisy to follow
const MIN_GRAVITY = 2
const STANDARD_GRAVITY = 9.81
// Share of each sensor reading taken as gravity: slow turns count, quick shakes do not
const GRAVITY_SMOOTHING = 0.1
// Speed limit for snow pushed by a mouse or finger, in px/s: a nudge, then gravity takes over
const MAX_PUSH = 200
const MOUSE_RADIUS = 6
const FINGER_RADIUS = 16
// Mouse or finger shake: this many quick left/right reversals within the window
const POINTER_SHAKE_REVERSALS = 3
const POINTER_SHAKE_WINDOW = 600
// px per ms: slower movement is normal pointing, not shaking
const POINTER_SHAKE_SPEED = 0.5

const pushFrom = (dx: number, dy: number, milliseconds: number): Point => {
  const speed = (Math.hypot(dx, dy) / Math.max(1, milliseconds)) * 1000
  const scale = speed === 0 ? 0 : Math.min(speed, MAX_PUSH) / Math.hypot(dx, dy)
  return { x: dx * scale, y: dy * scale }
}

export function useSeasonMotion({ onShake, onPointerShake, onSwipe }: SeasonMotionHandlers): SeasonMotion {
  const motion: SeasonMotion = { gravityX: 0, gravityY: 1, joltX: 0, joltY: 0 }

  let isIOS = false
  let lastShake = 0
  // Mouse or finger, unknown until it moves over the page
  let pointer: Point & { time: number } | undefined
  let direction = 0
  let reversals: number[] = []
  // Smoothed device gravity on the screen's axes, in m/s²
  let pull: Point | undefined

  const shake = (onDetected: () => void) => {
    const now = Date.now()
    if (now - lastShake < SHAKE_COOLDOWN) {return}
    lastShake = now
    onDetected()
  }

  const detectPointerShake = (dx: number, dt: number, now: number) => {
    if (!onPointerShake || Math.abs(dx) < 4 || dt <= 0 || Math.abs(dx) / dt < POINTER_SHAKE_SPEED) {return}

    const previous = direction
    direction = Math.sign(dx)
    if (previous === 0 || direction === previous) {return}
    reversals = [...reversals.filter((time) => now - time < POINTER_SHAKE_WINDOW), now]
    if (reversals.length >= POINTER_SHAKE_REVERSALS) {
      reversals = []
      shake(onPointerShake)
    }
  }

  const movePointer = ({ clientX, clientY }: MouseEvent | Touch, time: number, radius: number) => {
    const from = pointer
    const to = pointer = { x: clientX, y: clientY, time }
    if (!from) {return}
    onSwipe?.(from, to, pushFrom(to.x - from.x, to.y - from.y, time - from.time), radius)
    detectPointerShake(to.x - from.x, time - from.time, time)
  }

  // It may come back anywhere: nothing in between was touched
  const forgetPointer = () => {
    pointer = undefined
    direction = 0
    reversals = []
  }

  const handleMouseMove = (event: MouseEvent) => {
    movePointer(event, event.timeStamp, MOUSE_RADIUS)
  }

  const handleTouchMove = (event: TouchEvent) => {
    const touch = event.touches[0]
    if (touch) {movePointer(touch, event.timeStamp, FINGER_RADIUS)}
  }

  const handleTouchStart = (event: TouchEvent) => {
    forgetPointer()
    handleTouchMove(event)
  }

  const handleMotion = (event: DeviceMotionEvent) => {
    const g = event.accelerationIncludingGravity
    if (!g || g.x === null || g.y === null || g.z === null) {return}

    // iOS reports gravity with the opposite sign to the W3C/Android convention
    const sign = isIOS ? -1 : 1
    const angle = Math.atan2(sign * g.x, sign * g.y)
      - ((screen.orientation?.angle ?? 0) * Math.PI) / 180
    const strength = Math.hypot(g.x, g.y)
    // What a loose object on the screen feels right now: gravity plus the device's movement
    const felt = { x: -Math.sin(angle) * strength, y: Math.cos(angle) * strength }
    pull ??= felt
    pull = {
      x: pull.x + (felt.x - pull.x) * GRAVITY_SMOOTHING,
      y: pull.y + (felt.y - pull.y) * GRAVITY_SMOOTHING,
    }

    const size = Math.hypot(pull.x, pull.y)
    if (size >= MIN_GRAVITY) {
      motion.gravityX = pull.x / size
      motion.gravityY = pull.y / size
    }
    motion.joltX = (felt.x - pull.x) / STANDARD_GRAVITY
    motion.joltY = (felt.y - pull.y) / STANDARD_GRAVITY

    if (Math.hypot(g.x, g.y, g.z) > SHAKE_THRESHOLD) {shake(onShake)}
  }

  // Local preview only: press "s" to shake, stripped from production builds
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 's') {onShake()}
  }

  onMounted(() => {
    // Not requestPermission: Chrome has it too. This property only exists in iOS browsers.
    isIOS = CSS.supports('-webkit-touch-callout', 'none')
    window.addEventListener('mousemove', handleMouseMove, { passive: true })
    document.documentElement.addEventListener('mouseleave', forgetPointer)
    window.addEventListener('touchstart', handleTouchStart, { passive: true })
    window.addEventListener('touchmove', handleTouchMove, { passive: true })
    window.addEventListener('touchend', forgetPointer)
    window.addEventListener('devicemotion', handleMotion)
    if (import.meta.dev) {window.addEventListener('keydown', handleKey)}
  })

  onUnmounted(() => {
    window.removeEventListener('mousemove', handleMouseMove)
    document.documentElement.removeEventListener('mouseleave', forgetPointer)
    window.removeEventListener('touchstart', handleTouchStart)
    window.removeEventListener('touchmove', handleTouchMove)
    window.removeEventListener('touchend', forgetPointer)
    window.removeEventListener('devicemotion', handleMotion)
    if (import.meta.dev) {window.removeEventListener('keydown', handleKey)}
  })

  return motion
}
