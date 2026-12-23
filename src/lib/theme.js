// Paleta categórica derivada de la marca, validada para daltonismo sobre la superficie #1b0f2e.
// Ojo: con deuteranopia ACCENT (lima) se confunde con PALETTE[1] (naranja), así que no van juntos en un gráfico.
// El 7.º y 8.º color también se parecen; ahí la leyenda es la que distingue.
export const PALETTE = ['#9d5ce8', '#e06c1f', '#0f9fb5', '#b8900a', '#dd4f9a', '#3f86e0', '#e5575c', '#5fae00']
export const ACCENT = '#5fae00' // lima de marca, un paso más oscuro para que se lea en gráficos
export const CHART = { grid: '#33214f', axis: '#ab9cc9', text: '#fefae1' }

const assigned = new Map()
/** Color estable por clave (sistema, cliente...): el mismo color en todos los gráficos. */
export function colorFor(key) {
  if (!assigned.has(key)) assigned.set(key, PALETTE[assigned.size % PALETTE.length])
  return overrides[key] ?? assigned.get(key)
}
export const baseColorFor = (key) => { colorFor(key); return assigned.get(key) }
// Colores elegidos en Configuración
let overrides = {}
export const setColorOverrides = (next) => { overrides = next }
export const registerKeys = (keys) => keys.forEach(colorFor)

// Escala secuencial para el heatmap: un solo tono, del morado oscuro al lila claro
const STOPS = [
  [0, [38, 21, 65]],
  [0.4, [106, 42, 176]],
  [0.72, [163, 94, 232]],
  [1, [228, 204, 255]],
]
export function heatColor(t) {
  const x = Math.max(0, Math.min(1, t))
  for (let i = 1; i < STOPS.length; i++) {
    if (x <= STOPS[i][0]) {
      const [a, ca] = STOPS[i - 1]
      const [b, cb] = STOPS[i]
      const k = (x - a) / (b - a)
      return `rgb(${ca.map((c, j) => Math.round(c + (cb[j] - c) * k)).join(',')})`
    }
  }
  return `rgb(${STOPS[3][1].join(',')})`
}
