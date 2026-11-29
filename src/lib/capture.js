// Captura de gráficos para el PDF: SVG de Recharts -> JPEG, y heatmap dibujado en canvas.
import { DAYS } from './format'
import { heatColor } from './theme'

const BG = '#111826'

/** Imagen de la primera gráfica SVG del widget `wid` si está en pantalla; null si no. */
export async function captureSvg(wid) {
  const svg = document.querySelector(`[data-wid="${CSS.escape(wid)}"] svg.recharts-surface`)
  if (!svg) return null
  const { width, height } = svg.getBoundingClientRect()
  if (!width || !height) return null
  const clone = svg.cloneNode(true)
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', width)
  clone.setAttribute('height', height)
  clone.style.fontFamily = 'Helvetica, Arial, sans-serif'
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  bg.setAttribute('width', '100%')
  bg.setAttribute('height', '100%')
  bg.setAttribute('fill', BG)
  clone.insertBefore(bg, clone.firstChild)
  const xml = new XMLSerializer().serializeToString(clone)
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`
  try {
    await img.decode()
  } catch {
    return null
  }
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.drawImage(img, 0, 0, width, height)
  return { url: canvas.toDataURL('image/jpeg', 0.88), w: width, h: height }
}

export function drawHeatmap(heat) {
  const cell = 26
  const gap = 3
  const left = 40
  const top = 24
  const w = left + 24 * (cell + gap)
  const h = top + 7 * (cell + gap) + 8
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = w * scale
  canvas.height = h * scale
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, w, h)
  const map = new Map(heat.map((c) => [c.dow * 24 + c.hour, c.events]))
  const max = Math.max(1, ...map.values())
  ctx.font = '11px Helvetica, Arial, sans-serif'
  ctx.fillStyle = '#8b96ab'
  ctx.textAlign = 'center'
  for (let hr = 0; hr < 24; hr += 3) ctx.fillText(String(hr), left + hr * (cell + gap) + cell / 2, 15)
  ctx.textAlign = 'left'
  DAYS.forEach((d, r) => {
    ctx.fillStyle = '#8b96ab'
    ctx.fillText(d, 4, top + r * (cell + gap) + cell / 2 + 4)
    for (let hr = 0; hr < 24; hr++) {
      const v = map.get(r * 24 + hr) ?? 0
      ctx.fillStyle = v ? heatColor(v / max) : '#131a2a'
      ctx.beginPath()
      ctx.roundRect(left + hr * (cell + gap), top + r * (cell + gap), cell, cell, 4)
      ctx.fill()
    }
  })
  return { url: canvas.toDataURL('image/jpeg', 0.88), w, h }
}
