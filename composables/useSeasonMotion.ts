import { onMounted, onUnmounted } from 'vue'
import type { Point } from '~/utils/snowPile'

export interface SeasonMotion {
  // Sideways wind from the mouse, -1..1, zero near the centre of the screen
  wind: number
  // Unit vector of "down" in screen coordinates (x right, y down)
  gravityX: number
  gravityY: number
  // How hard the device's own movement throws loose things around, in g, on the same axes
  joltX: number
  joltY: number
}

const DEAD_ZONE = 0.25
const SHAKE_THRESHOLD = 25
const SHAKE_COOLDOWN = 1000
// Below this gravity magnitude (device lying flat) the direction is too noisy to follow
const MIN_GRAVITY = 2
const STANDARD_GRAVITY = 9.81
// Share of each sensor reading taken as gravity: slow turns count, quick shakes do not
const GRAVITY_SMOOTHING = 0.1
// Speed limit for snow pushed by a mouse or finger, in px/s
const MAX_PUSH = 600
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

// push: velocity given by the mouse or finger, in px/s. A device shake has none, its joltX/Y does the work.
export function useSeasonMotion(
  onShake: (push: Point) => void,
  onSwipe: (from: Point, to: Point, push: Point) => void,
): SeasonMotion {
  const motion: SeasonMotion = { wind: 0, gravityX: 0, gravityY: 1, joltX: 0, joltY: 0 }

  let usingDevice = false
  let isIOS = false
  let lastShake = 0
  let lastPointer = { x: 0, time: 0, direction: 0 }
  let reversals: number[] = []
  let lastTouch = { x: 0, y: 0, time: 0 }
  // Smoothed device gravity on the screen's axes, in m/s²
  let pull: Point | undefined

  const shake = (push: Point) => {
    const now = Date.now()
    if (now - lastShake < SHAKE_COOLDOWN) {return}
    lastShake = now
    onShake(push)
  }

  const detectPointerShake = (x: number, now: number) => {
    const dx = x - lastPointer.x
    const dt = now - lastPointer.time
    lastPointer = { ...lastPointer, x, time: now }
    if (Math.abs(dx) < 4 || dt <= 0 || Math.abs(dx) / dt < POINTER_SHAKE_SPEED) {return}

    const direction = Math.sign(dx)
    if (lastPointer.direction !== 0 && direction !== lastPointer.direction) {
      reversals = [...reversals.filter((time) => now - time < POINTER_SHAKE_WINDOW), now]
      if (reversals.length >= POINTER_SHAKE_REVERSALS) {
        reversals = []
        shake(pushFrom(dx, 0, dt))
      }
    }
    lastPointer.direction = direction
  }

  const handleMouseMove = (event: MouseEvent) => {
    if (usingDevice) {return}
    const offset = (event.clientX / window.innerWidth) * 2 - 1
    const strength = Math.max(0, Math.abs(offset) - DEAD_ZONE) / (1 - DEAD_ZONE)
    motion.wind = Math.sign(offset) * strength
    detectPointerShake(event.clientX, event.timeStamp)
  }

  const handleTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0]
    if (!touch) {return}
    lastTouch = { x: touch.clientX, y: touch.clientY, time: event.timeStamp }
    lastPointer = { x: touch.clientX, time: event.timeStamp, direction: 0 }
    reversals = []
  }

  const handleTouchMove = (event: TouchEvent) => {
    const touch = event.touches[0]
    if (!touch) {return}
    const position = { x: touch.clientX, y: touch.clientY, time: event.timeStamp }
    const push = pushFrom(position.x - lastTouch.x, position.y - lastTouch.y, position.time - lastTouch.time)
    onSwipe(lastTouch, position, push)
    lastTouch = position
    detectPointerShake(position.x, event.timeStamp)
  }

  const handleMouseLeave = () => {
    motion.wind = 0
  }

  const handleMotion = (event: DeviceMotionEvent) => {
    const g = event.accelerationIncludingGravity
    if (!g || g.x === null || g.y === null || g.z === null) {return}
    usingDevice = true
    motion.wind = 0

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

    if (Math.hypot(g.x, g.y, g.z) > SHAKE_THRESHOLD) {shake({ x: 0, y: 0 })}
  }

  // Local preview only: press "s" to shake, stripped from production builds
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 's') {onShake({ x: MAX_PUSH, y: 0 })}
  }

  onMounted(() => {
    // Not requestPermission: Chrome has it too. This property only exists in iOS browsers.
    isIOS = CSS.supports('-webkit-touch-callout', 'none')
    window.addEventListener('mousemove', handleMouseMove, { passive: true })
    document.documentElement.addEventListener('mouseleave', handleMouseLeave)
    window.addEventListener('touchstart', handleTouchStart, { passive: true })
    window.addEventListener('touchmove', handleTouchMove, { passive: true })
    window.addEventListener('devicemotion', handleMotion)
    if (import.meta.dev) {window.addEventListener('keydown', handleKey)}
  })

  onUnmounted(() => {
    window.removeEventListener('mousemove', handleMouseMove)
    document.documentElement.removeEventListener('mouseleave', handleMouseLeave)
    window.removeEventListener('touchstart', handleTouchStart)
    window.removeEventListener('touchmove', handleTouchMove)
    window.removeEventListener('devicemotion', handleMotion)
    if (import.meta.dev) {window.removeEventListener('keydown', handleKey)}
  })

  return motion
}
