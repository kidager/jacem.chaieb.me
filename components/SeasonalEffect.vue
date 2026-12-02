<script setup lang="ts">
import { ref, onMounted } from 'vue'

type SeasonMode = 'snow' | 'confetti'

const mode = ref<SeasonMode | null>(null)

const modeForDate = (date: Date): SeasonMode | null => {
  if (date.getMonth() !== 11) {return null}
  return date.getDate() === 5 ? 'confetti' : 'snow'
}

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {return}

  // Local preview only: ?season=snow|confetti|off, stripped from production builds
  if (import.meta.dev) {
    const season = new URLSearchParams(window.location.search).get('season')
    if (season === 'snow' || season === 'confetti') {
      mode.value = season
      return
    }
    if (season === 'off') {return}
  }

  mode.value = modeForDate(new Date())
})
</script>

<template>
  <SeasonalParticles
    v-if="mode"
    :mode="mode"
  />
</template>
