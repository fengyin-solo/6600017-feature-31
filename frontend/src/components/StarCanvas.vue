<template>
  <canvas ref="canvasRef" class="w-full h-full bg-black cursor-crosshair"
    @click="onClick" @wheel.prevent="onWheel" />
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useSkyStore } from '../store/sky'

const store = useSkyStore()
const canvasRef = ref<HTMLCanvasElement | null>(null)
let animId = 0

function draw() {
  const canvas = canvasRef.value
  if (!canvas) { animId = requestAnimationFrame(draw); return }
  const ctx = canvas.getContext('2d')!
  const w = canvas.width = canvas.offsetWidth * 2
  const h = canvas.height = canvas.offsetHeight * 2
  const cx = w / 2, cy = h / 2
  const scale = Math.min(w, h) * store.zoom

  if (store.needsCentering && store.selectedStar) {
    store.startCentering(store.selectedStar, cx, cy, scale)
  }
  store.updatePanAnimation()

  // background
  ctx.fillStyle = '#000814'
  ctx.fillRect(0, 0, w, h)

  // random background stars
  const rng = (seed: number) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647 } }
  const r = rng(42)
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = `rgba(255,255,255,${r() * 0.4})`
    ctx.beginPath()
    ctx.arc(r() * w, r() * h, r() * 1.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // grid
  if (store.showGrid) {
    ctx.strokeStyle = 'rgba(100,100,200,0.15)'
    ctx.lineWidth = 1
    for (let dec = -60; dec <= 60; dec += 30) {
      ctx.beginPath()
      for (let ra = 0; ra <= 24; ra += 0.5) {
        const [x, y] = store.projectStar(ra, dec, cx, cy, scale)
        if (x < -500) continue
        ra === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    for (let ra = 0; ra < 24; ra += 2) {
      ctx.beginPath()
      for (let dec = -90; dec <= 90; dec += 5) {
        const [x, y] = store.projectStar(ra, dec, cx, cy, scale)
        if (x < -500) continue
        dec === -90 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
  }

  // constellation lines
  if (store.showConstLines) {
    for (const c of store.CONSTELLATIONS) {
      for (const [i, j] of c.lines) {
        const s1 = store.STARS[i], s2 = store.STARS[j]
        const [x1, y1] = store.projectStar(s1.ra, s1.dec, cx, cy, scale)
        const [x2, y2] = store.projectStar(s2.ra, s2.dec, cx, cy, scale)
        if (x1 < -500 || x2 < -500) continue
        const highlighted = store.isLineHighlighted([i, j])
        ctx.strokeStyle = highlighted ? 'rgba(255,200,100,0.9)' : 'rgba(100,180,255,0.25)'
        ctx.lineWidth = highlighted ? 3 : 1.5
        ctx.shadowColor = highlighted ? 'rgba(255,200,100,0.8)' : 'transparent'
        ctx.shadowBlur = highlighted ? 8 : 0
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
      }
    }
    ctx.shadowBlur = 0
  }

  // stars
  for (let idx = 0; idx < store.STARS.length; idx++) {
    const star = store.STARS[idx]
    const [x, y] = store.projectStar(star.ra, star.dec, cx, cy, scale)
    if (x < -500 || x > w + 500 || y < -500 || y > h + 500) continue

    const isSelected = store.selectedStar?.name === star.name
    const isHighlighted = store.isStarHighlighted(idx)
    const dimming = store.highlightedConstellation && !isHighlighted && !isSelected

    let radius = store.starRadius(star.mag)
    let color = store.spectralColor(star.spectral)
    let glowMultiplier = 3
    let glowOpacity = 1

    if (isSelected) {
      radius *= 1.8
      glowMultiplier = 6
      color = '#ffdd66'
      glowOpacity = 1
    } else if (isHighlighted) {
      radius *= 1.3
      glowMultiplier = 4
      glowOpacity = 0.9
    } else if (dimming) {
      glowOpacity = 0.25
    }

    // glow
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius * glowMultiplier)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, 'transparent')
    ctx.globalAlpha = glowOpacity
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(x, y, radius * glowMultiplier, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1

    // core
    ctx.fillStyle = color
    ctx.globalAlpha = dimming ? 0.35 : 1
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1

    // selection pulse ring
    if (isSelected) {
      const time = Date.now() / 500
      const pulseRadius = radius * (2 + Math.sin(time) * 0.3)
      ctx.strokeStyle = 'rgba(255,220,100,0.8)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(x, y, pulseRadius, 0, Math.PI * 2)
      ctx.stroke()
    }

    // label
    const showLabel = store.showLabels && (star.mag < 2.5 || isSelected || isHighlighted)
    if (showLabel) {
      ctx.fillStyle = isSelected ? 'rgba(255,220,100,1)' : isHighlighted ? 'rgba(255,220,150,0.85)' : 'rgba(200,200,255,0.7)'
      ctx.font = `${(isSelected ? 14 : 10) * store.zoom}px system-ui`
      ctx.fillText(star.name, x + radius + 4, y + 4)
    }
  }

  // horizon
  ctx.strokeStyle = 'rgba(0,200,100,0.3)'
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let az = 0; az <= 360; az += 5) {
    const azRad = az * Math.PI / 180
    const r = (Math.PI / 2) * scale * 0.45
    const x = cx + store.panX + r * Math.sin(azRad)
    const y = cy + store.panY - r * Math.cos(azRad)
    az === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.stroke()

  // constellation labels
  if (store.showLabels) {
    for (const c of store.CONSTELLATIONS) {
      const midStar = store.STARS[c.stars[0]]
      const [x, y] = store.projectStar(midStar.ra, midStar.dec, cx, cy, scale)
      if (x < -500) continue
      const isHighlighted = store.highlightedConstellation?.name === c.name
      const dimming = store.highlightedConstellation && !isHighlighted
      ctx.fillStyle = isHighlighted ? 'rgba(255,200,100,1)' : dimming ? 'rgba(100,180,255,0.3)' : 'rgba(100,180,255,0.8)'
      ctx.font = `bold ${(isHighlighted ? 16 : 12) * store.zoom}px system-ui`
      ctx.fillText(c.nameCn, x - 20, y - 15 * store.zoom)
    }
  }

  animId = requestAnimationFrame(draw)
}

function onClick(e: MouseEvent) {
  const canvas = canvasRef.value!
  const rect = canvas.getBoundingClientRect()
  const x = (e.clientX - rect.left) * 2
  const y = (e.clientY - rect.top) * 2
  const cx = canvas.width / 2, cy = canvas.height / 2
  const scale = Math.min(canvas.width, canvas.height) * store.zoom
  store.selectStar(x, y, cx, cy, scale)
}

function onWheel(e: WheelEvent) {
  store.zoom = Math.max(0.3, Math.min(3, store.zoom + (e.deltaY > 0 ? -0.1 : 0.1)))
}

onMounted(() => draw())
onUnmounted(() => cancelAnimationFrame(animId))
</script>
