import { TZ } from './dates'

const nf = new Intl.NumberFormat('es-PE')
const cf = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 })

export const formatNumber = (n) => nf.format(Number.isFinite(n) ? n : 0)
export const formatCompact = (n) => cf.format(Number.isFinite(n) ? n : 0)
export const formatPct = (v, digits = 1) =>
  `${new Intl.NumberFormat('es-PE', { maximumFractionDigits: digits }).format(v)}%`

export function formatBucket(b, g) {
  const d = new Date(`${b}T12:00:00Z`)
  if (g === 'month') return d.toLocaleDateString('es-PE', { month: 'short', year: '2-digit', timeZone: 'UTC' })
  const s = d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', timeZone: 'UTC' })
  return g === 'week' ? `Sem ${s}` : s
}

export const formatTs = (ts) =>
  new Date(ts).toLocaleString('es-PE', {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

export const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

/** Variación porcentual vs el periodo anterior. */
export function delta(cur, prev) {
  if (!prev) return cur ? { kind: 'new' } : { kind: 'none' }
  return { kind: 'pct', pct: ((cur - prev) / prev) * 100 }
}

export function shortId(s) {
  return s && s.length > 12 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s ?? ''
}
