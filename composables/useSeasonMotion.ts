import { onMounted, onUnmounted } from 'vue'

export interface SeasonMotion {
  // Sideways wind from the mouse, -1..1, zero near the centre of the screen
  wind: number
  // Unit vector of "down" in screen coordinates (x right, y down)
  gravityX: number
  gravityY: number
}

const DEAD_ZONE = 0.25
const SHAKE_THRESHOLD = 25
const SHAKE_COOLDOWN = 1000
// Below this gravity magnitude (device lying flat) the direction is too noisy to follow
const MIN_GRAVITY = 2

export function useSeasonMotion(onShake: () => void): SeasonMotion {
  const motion: SeasonMotion = { wind: 0, gravityX: 0, gravityY: 1 }

  let usingDevice = false
  let isIOS = false
  let lastShake = 0

  const handleMouseMove = (event: MouseEvent) => {
    if (usingDevice) {return}
    const offset = (event.clientX / window.innerWidth) * 2 - 1
    const strength = Math.max(0, Math.abs(offset) - DEAD_ZONE) / (1 - DEAD_ZONE)
    motion.wind = Math.sign(offset) * strength
  }

  const handleMouseLeave = () => {
    motion.wind = 0
  }

  const handleMotion = (event: DeviceMotionEvent) => {
    const g = event.accelerationIncludingGravity
    if (!g || g.x === null || g.y === null || g.z === null) {return}
    usingDevice = true
    motion.wind = 0

    if (Math.hypot(g.x, g.y) >= MIN_GRAVITY) {
      // iOS reports gravity with the opposite sign to the W3C/Android convention
      const sign = isIOS ? -1 : 1
      const angle = Math.atan2(sign * g.x, sign * g.y)
        - ((screen.orientation?.angle ?? 0) * Math.PI) / 180
      motion.gravityX = -Math.sin(angle)
      motion.gravityY = Math.cos(angle)
    }

    const now = Date.now()
    if (Math.hypot(g.x, g.y, g.z) > SHAKE_THRESHOLD && now - lastShake > SHAKE_COOLDOWN) {
      lastShake = now
      onShake()
    }
  }

  // Local preview only: press "s" to shake, stripped from production builds
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 's') {onShake()}
  }

  onMounted(() => {
    // Same iOS check as useGyroscope: only iOS gates motion events behind requestPermission
    isIOS = typeof DeviceMotionEvent !== 'undefined'
      && typeof (DeviceMotionEvent as unknown as { requestPermission?: unknown }).requestPermission === 'function'
    window.addEventListener('mousemove', handleMouseMove, { passive: true })
    document.documentElement.addEventListener('mouseleave', handleMouseLeave)
    window.addEventListener('devicemotion', handleMotion)
    if (import.meta.dev) {window.addEventListener('keydown', handleKey)}
  })

  onUnmounted(() => {
    window.removeEventListener('mousemove', handleMouseMove)
    document.documentElement.removeEventListener('mouseleave', handleMouseLeave)
    window.removeEventListener('devicemotion', handleMotion)
    if (import.meta.dev) {window.removeEventListener('keydown', handleKey)}
  })

  return motion
}
