// Fechas como strings 'YYYY-MM-DD' en hora de Perú (America/Lima, UTC-5 sin horario de verano).
const MS = 86400000
export const TZ = 'America/Lima'

export const todayLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
const parse = (s) => new Date(`${s}T12:00:00Z`)
const fmt = (d) => d.toISOString().slice(0, 10)

export const addDays = (s, n) => fmt(new Date(parse(s).getTime() + n * MS))
export const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / MS)

export const startOfWeek = (s) => addDays(s, -((parse(s).getUTCDay() + 6) % 7)) // lunes
export const startOfMonth = (s) => `${s.slice(0, 7)}-01`

export function bucketOf(day, g) {
  if (g === 'week') return startOfWeek(day)
  if (g === 'month') return startOfMonth(day)
  return day
}

export function nextBucket(b, g) {
  if (g === 'week') return addDays(b, 7)
  if (g === 'month') {
    const y = Number(b.slice(0, 4))
    const m = Number(b.slice(5, 7)) // 1-12 -> como mes 0-based ya es el siguiente
    return fmt(new Date(Date.UTC(y, m, 1, 12)))
  }
  return addDays(b, 1)
}

export function bucketsBetween(from, to, g) {
  const out = []
  let b = bucketOf(from, g)
  while (b <= to) {
    out.push(b)
    b = nextBucket(b, g)
  }
  return out
}

/** ¿El periodo entra entero en el rango y ya terminó? (hoy todavía está en curso) */
export function isCompleteBucket(b, g, from, to, today = todayLima()) {
  const end = addDays(nextBucket(b, g), -1)
  return b >= from && end <= to && end < today
}

export const PRESETS = [
  { id: 'today', label: 'Hoy' },
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
  { id: 'month', label: 'Mes actual' },
  { id: 'custom', label: 'Elegir días' },
]

export function resolveRange({ preset, from, to }) {
  const today = todayLima()
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case '7d':
      return { from: addDays(today, -6), to: today }
    case 'month':
      return { from: startOfMonth(today), to: today }
    case 'custom':
      if (from && to && from <= to) return { from, to }
      return { from: addDays(today, -29), to: today }
    default:
      return { from: addDays(today, -29), to: today }
  }
}

/** Periodo inmediatamente anterior, de la misma duración. */
export function previousRange({ from, to }) {
  const n = diffDays(from, to) + 1
  const pTo = addDays(from, -1)
  return { from: addDays(pTo, -(n - 1)), to: pTo }
}
