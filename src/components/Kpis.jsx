import { motion } from 'framer-motion'
import { AnimatedNumber } from './ui'
import { Skeleton, ErrorState } from './States'
import { delta } from '../lib/format'
import { KPI_DEFS } from '../lib/export'

const HINTS = {
  events: 'Total de eventos registrados',
  users: 'Jugadores distintos (hash)',
  sessions: 'Usuario-día únicos (no hay columna de sesión)',
  flags: 'Combinaciones sistema + flag con actividad',
}

const SPARK = { events: '#ff7a59', users: '#5eead4', sessions: '#818cf8', flags: '#f59e0b' }

export function Delta({ cur, prev }) {
  const d = delta(cur, prev)
  if (d.kind === 'none') return <span className="delta flat">sin cambio</span>
  if (d.kind === 'new') return <span className="delta up">▲ nuevo</span>
  const up = d.pct >= 0
  return (
    <span className={`delta ${up ? 'up' : 'down'}`}>
      {up ? '▲' : '▼'} {Math.abs(d.pct).toFixed(1)}% <em>vs. anterior</em>
    </span>
  )
}

export function Sparkline({ values, color }) {
  if (!values || values.length < 2) return <div className="spark" aria-hidden="true" />
  const w = 120
  const h = 34
  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - min) / span) * (h - 6)])
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${line} L${w},${h} L0,${h} Z`
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={area} fill={color} opacity="0.14" />
      <motion.path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: 'easeOut' }} />
    </svg>
  )
}

export function KpiRow({ title, a, showTitle }) {
  return (
    <div>
      {showTitle && <h3 className="section-title">{title}</h3>}
      {!a.data && a.status === 'error' ? (
        <ErrorState error={a.error} onRetry={a.reload} />
      ) : (
        <div className="kpis">
          {KPI_DEFS.map((k, i) => (
            <motion.div
              key={k.key}
              className={`card kpi${a.status === 'loading' && a.data ? ' is-busy' : ''}`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: i * 0.06 }}
            >
              <span className="kpi-label">{k.label}</span>
              {a.data ? (
                <>
                  <strong className="kpi-value"><AnimatedNumber value={a.data.kpis.current[k.key]} /></strong>
                  <Delta cur={a.data.kpis.current[k.key]} prev={a.data.kpis.previous[k.key]} />
                </>
              ) : (
                <Skeleton h={58} />
              )}
              {a.data && <Sparkline values={a.data.series.map((s) => s[k.key])} color={SPARK[k.key]} />}
              <span className="kpi-hint">{HINTS[k.key]}</span>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  )
}
