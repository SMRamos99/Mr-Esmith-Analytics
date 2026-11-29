// Paleta categórica (contraste AA sobre el fondo oscuro) usada igual en todos los gráficos.
export const PALETTE = ['#5eead4', '#f59e0b', '#818cf8', '#f472b6', '#a3e635', '#38bdf8', '#fb7185', '#c4b5fd']
export const ACCENT = '#ff7a59'
export const CHART = { grid: '#222b3d', axis: '#8b96ab', text: '#e8ecf4' }

const assigned = new Map()
/** Color estable por clave (sistema, cliente...): el mismo color en todos los gráficos. */
export function colorFor(key) {
  if (!assigned.has(key)) assigned.set(key, PALETTE[assigned.size % PALETTE.length])
  return assigned.get(key)
}
export const registerKeys = (keys) => keys.forEach(colorFor)

// Escala secuencial para el heatmap: oscuro -> azul -> coral -> ámbar
const STOPS = [
  [0, [23, 32, 51]],
  [0.35, [59, 74, 143]],
  [0.7, [255, 122, 89]],
  [1, [255, 209, 102]],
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
