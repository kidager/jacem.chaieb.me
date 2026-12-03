<script setup lang="ts">
import { ref, onMounted } from 'vue'

type SeasonMode = 'snow' | 'confetti'

// Snow builds up to its peak one week before the end of December, then fades out
const PEAK_DAY = 24
const MIN_INTENSITY = 0.25

const mode = ref<SeasonMode | null>(null)
const intensity = ref(1)

const modeForDate = (date: Date): SeasonMode | null => {
  if (date.getMonth() !== 11) {return null}
  return date.getDate() === 5 ? 'confetti' : 'snow'
}

const snowIntensity = (date: Date): number => {
  // Days since December 1st 00:00, fractional so it changes through the day
  const day = date.getDate() - 1 + date.getHours() / 24
  const peak = PEAK_DAY - 1
  const progress = day <= peak ? day / peak : (31 - day) / (31 - peak)
  return MIN_INTENSITY + (1 - MIN_INTENSITY) * Math.min(1, Math.max(0, progress))
}

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {return}

  let date = new Date()
  let forced: SeasonMode | null | undefined

  // Local preview only, stripped from production builds:
  // ?season=snow|confetti|off forces the mode, ?day=1..31 previews a December day
  if (import.meta.dev) {
    const params = new URLSearchParams(window.location.search)
    const season = params.get('season')
    if (season === 'snow' || season === 'confetti') {forced = season}
    if (season === 'off') {forced = null}
    const day = Number(params.get('day'))
    if (day >= 1 && day <= 31) {date = new Date(date.getFullYear(), 11, day, 12)}
  }

  mode.value = forced === undefined ? modeForDate(date) : forced
  intensity.value = mode.value === 'snow' ? snowIntensity(date) : 1
})
</script>

<template>
  <SeasonalParticles
    v-if="mode"
    :mode="mode"
    :intensity="intensity"
  />
</template>
