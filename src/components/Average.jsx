// Líneas de promedio para los gráficos de actividad en el tiempo. El promedio es total ÷ periodos
// (día, semana o mes) COMPLETOS: no cuentan el que está en curso ni los cortados por el rango o por
// el primer día con datos (`row.complete`, ver queries.js). Los completos sin actividad valen cero.
// Al pasar el cursor sobre una línea sale una caja con el promedio de todas las series del gráfico.
import { useState } from 'react'
import { ReferenceLine } from 'recharts'

const UNIT = {
  day: ['día', 'día completo', 'días completos'],
  week: ['semana', 'semana completa', 'semanas completas'],
  month: ['mes', 'mes completo', 'meses completos'],
}
const fmt = (n) => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format(n)

/**
 * `series` = [{ key, name, color, additive }]. `additive: false` para conteos de únicos, donde sumar
 * los periodos repetiría jugadores y por eso no se muestra total.
 * `lines(rows)` va como hijo directo del gráfico de recharts y `tip(rows)` dentro del `.chart`.
 */
export function useAverage(series, g) {
  const [at, setAt] = useState(null)

  const complete = (rows) => rows.filter((r) => r.complete)
  const stats = (rows) => {
    const full = complete(rows)
    return series.map((s) => {
      const total = full.reduce((sum, r) => sum + (r[s.key] ?? 0), 0)
      return { ...s, total, avg: full.length ? total / full.length : 0 }
    })
  }
  // Con un solo punto en el gráfico, o ningún periodo completo, no hay promedio que mostrar
  const available = (rows) => rows.length > 1 && complete(rows).length > 0

  const move = (e) => {
    const box = e.currentTarget.closest('.chart').getBoundingClientRect()
    setAt({ x: e.clientX - box.left, y: e.clientY - box.top, flip: e.clientX - box.left > box.width / 2 })
  }
  const leave = () => setAt(null)

  // Una línea en cero se confundiría con el eje
  const lines = (rows) => (!available(rows) ? [] : stats(rows).filter((s) => s.avg > 0).map((s) => (
    <ReferenceLine
      key={`avg-${s.key}`} y={s.avg}
      shape={({ x1, y1, x2, y2 }) => (
        <g className="avg-line" onMouseEnter={move} onMouseMove={move} onMouseLeave={leave}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={s.color} strokeWidth={1.5} strokeDasharray="2 4" />
          {/* franja invisible más ancha para que sea fácil acertar con el cursor */}
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={12} />
        </g>
      )}
    />
  )))

  const tip = (rows) => at && (
    <div className="tip avg-tip" style={{ left: at.x, top: at.y, transform: `translate(${at.flip ? 'calc(-100% - 12px)' : '12px'}, -50%)` }}>
      <strong>Promedio por {UNIT[g][0]} · {complete(rows).length} {UNIT[g][complete(rows).length === 1 ? 1 : 2]}</strong>
      {stats(rows).map((s) => (
        <div key={s.key}>
          <i style={{ background: s.color }} />{s.name}: <b>{fmt(s.avg)}</b>
          {s.additive !== false && <em> (total {fmt(s.total)})</em>}
        </div>
      ))}
    </div>
  )

  /** Para ocultar el tooltip normal del gráfico mientras se mira el promedio. */
  return { available, lines, tip, hideTooltip: at ? { display: 'none' } : undefined }
}
