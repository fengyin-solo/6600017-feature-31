import { ref, computed, watch } from 'vue'
import { defineStore } from 'pinia'
import { STARS, CONSTELLATIONS } from '../data/stars'
import type { Star, Constellation } from '../types'

export const useSkyStore = defineStore('sky', () => {
  const viewDate = ref(new Date())
  const zoom = ref(1.0)
  const panX = ref(0)
  const panY = ref(0)
  const showLabels = ref(true)
  const showConstLines = ref(true)
  const showGrid = ref(true)
  const selectedStar = ref<Star | null>(null)
  const searchQuery = ref('')
  const latitude = ref(39.9) // Beijing default

  const highlightedConstellation = ref<Constellation | null>(null)
  const targetPanX = ref(0)
  const targetPanY = ref(0)
  const isCentering = ref(false)
  const needsCentering = ref(false)
  const lastCenteredStarName = ref<string | null>(null)

  const localSiderealTime = computed(() => {
    const d = viewDate.value
    const jd = d.getTime() / 86400000 + 2440587.5
    const T = (jd - 2451545.0) / 36525.0
    let lst = 280.46061837 + 360.98564736629 * (jd - 2451545.0) + T * T * (0.000387933 - T / 38710000)
    lst = ((lst % 360) + 360) % 360
    return lst / 15 // convert to hours
  })

  const filteredStars = computed(() => {
    if (!searchQuery.value) return []
    const q = searchQuery.value.toLowerCase()
    return STARS.filter(s => s.name.toLowerCase().includes(q)).slice(0, 5)
  })

  function projectStar(ra: number, dec: number, cx: number, cy: number, scale: number): [number, number] {
    const ha = (localSiderealTime.value - ra) * 15 * Math.PI / 180
    const decRad = dec * Math.PI / 180
    const latRad = latitude.value * Math.PI / 180

    const alt = Math.asin(Math.sin(decRad) * Math.sin(latRad) + Math.cos(decRad) * Math.cos(latRad) * Math.cos(ha))
    const az = Math.atan2(-Math.cos(decRad) * Math.sin(ha), Math.sin(decRad) * Math.cos(latRad) - Math.cos(decRad) * Math.sin(latRad) * Math.cos(ha))

    if (alt < -0.1) return [-999, -999] // below horizon

    const r = (Math.PI / 2 - alt) * scale * 0.45
    const x = cx + panX.value + r * Math.sin(az)
    const y = cy + panY.value - r * Math.cos(az)
    return [x, y]
  }

  function starRadius(mag: number): number {
    return Math.max(1, 5 - mag) * zoom.value
  }

  function spectralColor(spectral: string): string {
    const colors: Record<string, string> = {
      'O': '#9bb0ff', 'B': '#aabfff', 'A': '#cad7ff',
      'F': '#f8f7ff', 'G': '#fff4ea', 'K': '#ffd2a1', 'M': '#ffcc6f'
    }
    return colors[spectral] || '#ffffff'
  }

  function selectStar(x: number, y: number, cx: number, cy: number, scale: number) {
    let closest: Star | null = null
    let minDist = 20
    for (const star of STARS) {
      const [sx, sy] = projectStar(star.ra, star.dec, cx, cy, scale)
      const dist = Math.hypot(sx - x, sy - y)
      if (dist < minDist) { minDist = dist; closest = star }
    }
    selectedStar.value = closest
  }

  function findConstellationOfStar(star: Star | null): Constellation | null {
    if (!star) return null
    const starIdx = STARS.findIndex(s => s.name === star.name)
    if (starIdx === -1) return null
    for (const c of CONSTELLATIONS) {
      if (c.stars.includes(starIdx)) return c
    }
    return null
  }

  function computeCenterPan(star: Star, cx: number, cy: number, scale: number): [number, number] {
    const [sx, sy] = projectStar(star.ra, star.dec, cx, cy, scale)
    const dx = cx - sx
    const dy = cy - sy
    return [panX.value + dx, panY.value + dy]
  }

  function startCentering(star: Star, cx: number, cy: number, scale: number) {
    const [tx, ty] = computeCenterPan(star, cx, cy, scale)
    targetPanX.value = tx
    targetPanY.value = ty
    isCentering.value = true
    needsCentering.value = false
    lastCenteredStarName.value = star.name
  }

  function updatePanAnimation() {
    if (!isCentering.value) return
    const lerp = 0.12
    panX.value += (targetPanX.value - panX.value) * lerp
    panY.value += (targetPanY.value - panY.value) * lerp
    if (Math.abs(targetPanX.value - panX.value) < 0.5 && Math.abs(targetPanY.value - panY.value) < 0.5) {
      panX.value = targetPanX.value
      panY.value = targetPanY.value
      isCentering.value = false
    }
  }

  function isStarHighlighted(starIdx: number): boolean {
    if (!highlightedConstellation.value) return false
    return highlightedConstellation.value.stars.includes(starIdx)
  }

  function isLineHighlighted(line: [number, number]): boolean {
    if (!highlightedConstellation.value) return false
    const [i, j] = line
    return highlightedConstellation.value.stars.includes(i) && highlightedConstellation.value.stars.includes(j)
  }

  watch(selectedStar, (star) => {
    highlightedConstellation.value = findConstellationOfStar(star)
    if (star && star.name !== lastCenteredStarName.value) {
      needsCentering.value = true
    }
  })

  return {
    viewDate, zoom, panX, panY, showLabels, showConstLines, showGrid,
    selectedStar, searchQuery, latitude, localSiderealTime, filteredStars,
    highlightedConstellation, isCentering, needsCentering,
    projectStar, starRadius, spectralColor, selectStar,
    findConstellationOfStar, startCentering, updatePanAnimation,
    isStarHighlighted, isLineHighlighted,
    STARS, CONSTELLATIONS
  }
})
