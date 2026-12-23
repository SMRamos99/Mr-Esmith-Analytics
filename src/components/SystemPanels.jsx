// Paneles propios de cada sistema. Se muestran cuando el filtro "Sistemas" tiene UN solo sistema
// con `profile` en src/config/systems.js. Los datos vienen de analytics_panel_<perfil> (sql/06).
import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { motion } from 'framer-motion'
import { AnimatedNumber, Card } from './ui'
import { EmptyState, ErrorState, Skeleton } from './States'
import { Delta, Sparkline } from './Kpis'
import { useAverage } from './Average'
import { diffDays } from '../lib/dates'
import { ACCENT, CHART, PALETTE } from '../lib/theme'
import { formatBucket, formatCompact, formatNumber, formatPct } from '../lib/format'

const axis = { stroke: CHART.axis, fontSize: 11, tickLine: false, axisLine: false }
const soles = (n) => `S/ ${formatNumber(Math.round(n))}`
const ratio = (n) => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format(n)
const pct = (part, whole) => (whole ? (part / whole) * 100 : 0)
const sumBy = (rows, key) => rows.reduce((s, r) => s + r[key], 0)
/** 156 -> "2 min 36 s" · 42 -> "42 s" */
export const dur = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s` : `${Math.round(s)} s`)

/* ───────── Definición de cada perfil: KPIs y distribución del panel ───────── */
const KPI_COLORS = ['#5fae00', '#9d5ce8', '#0f9fb5', '#e06c1f']

export const SYSTEM_PROFILES = {
  ruleta: {
    description: 'Giros, premios entregados y comportamiento de los jugadores en la ruleta',
    mainKey: 'spins',
    unit: 'giro',
    kpis: [
      { label: 'Giros', value: (k) => k.spins, spark: 'spins', hint: 'Giros en el periodo' },
      { label: 'Jugadores únicos', value: (k) => k.players, spark: 'players', hint: 'Jugadores distintos (hash)' },
      { label: 'Costo total', fmt: 'money', value: (k) => k.cost, spark: 'cost', hint: 'Premios entregados en soles' },
      { label: 'Premio promedio', fmt: 'money', value: (k) => (k.paid ? k.cost / k.paid : 0), hint: 'Costo ÷ giros con premio' },
      { label: 'Premio mayor', fmt: 'money', value: (k) => k.max_prize, hint: 'El premio más alto entregado' },
      { label: 'Premios grandes', value: (k) => k.big_wins, hint: 'Premios de S/ 2,000 o más' },
    ],
    items: [
      { type: 'series', cls: 'span-7' }, { type: 'prizes', cls: 'span-5' },
      { type: 'newreturning', cls: 'span-6', generic: true }, { type: 'cost', cls: 'span-6' },
      { type: 'perplayer', cls: 'span-5' }, { type: 'heatmap', cls: 'span-7', generic: true },
      { type: 'retention', cls: 'span-12', generic: true }, { type: 'table', cls: 'span-12', generic: true },
    ],
  },
  racha: {
    description: 'Reclamos diarios, avance por los 7 días de la racha y autos entregados',
    mainKey: 'players',
    unit: 'reclamo',
    kpis: [
      { label: 'Reclamos', value: (k) => k.claims, spark: 'claims', hint: 'Premios diarios reclamados' },
      { label: 'Jugadores únicos', value: (k) => k.players, spark: 'players', hint: 'Jugadores que reclamaron o recibieron auto' },
      { label: 'Completaron la racha', value: (k) => k.completed, hint: 'Reclamaron el día 7' },
      { label: 'Autos entregados', value: (k) => k.cars, spark: 'cars', hint: 'Premio final de la racha' },
      { label: 'Costo en premios', fmt: 'money', value: (k) => k.cost, spark: 'cost', hint: 'Soles entregados en reclamos' },
      { label: 'Premio por reclamo', fmt: 'money', value: (k) => (k.paid ? k.cost / k.paid : 0), hint: 'Costo ÷ reclamos con premio' },
    ],
    items: [
      { type: 'series', cls: 'span-7' }, { type: 'funnel', cls: 'span-5' },
      { type: 'newreturning', cls: 'span-6', generic: true }, { type: 'cost', cls: 'span-6' },
      { type: 'retention', cls: 'span-12', generic: true }, { type: 'heatmap', cls: 'span-12', generic: true },
      { type: 'table', cls: 'span-12', generic: true },
    ],
  },
  trabajo: {
    description: 'Turnos de técnico, reparaciones de antenas, fallas y tiempos de trabajo',
    mainKey: 'technicians',
    unit: 'reparación pagada',
    kpis: [
      { label: 'Técnicos únicos', value: (k) => k.technicians, spark: 'players', hint: 'Jugadores que trabajaron de técnico' },
      { label: 'Turnos', value: (k) => k.shifts, spark: 'shifts', hint: (k) => `${formatNumber(k.open_shifts)} sin salida registrada (en curso o perdidos)` },
      { label: 'Reparaciones pagadas', value: (k) => k.repairs, spark: 'repairs', hint: 'Antenas reparadas con premio' },
      { label: 'Reparaciones sin pago', value: (k) => k.unpaid, hint: 'Reparadas sin recibir premio' },
      { label: 'Reparaciones por turno', fmt: 'ratio', value: (k) => (k.shifts ? (k.repairs + k.unpaid) / k.shifts : 0), hint: 'Promedio entre todos los turnos' },
      { label: 'Tiempo de reparación', fmt: 'dur', value: (k) => k.avg_repair_s, hint: 'Promedio por antena reparada' },
      { label: 'Duración del turno', fmt: 'dur', value: (k) => k.avg_shift_s, hint: 'Promedio de turnos con salida registrada' },
      { label: 'Costo en premios', fmt: 'money', value: (k) => k.cost, spark: 'cost', hint: 'Soles pagados por reparaciones' },
    ],
    items: [
      { type: 'series', cls: 'span-8' }, { type: 'exits', cls: 'span-4' },
      { type: 'faults', cls: 'span-4' }, { type: 'antennas', cls: 'span-4' }, { type: 'repshift', cls: 'span-4' },
      { type: 'repairdur', cls: 'span-6' }, { type: 'shiftdur', cls: 'span-6' },
      { type: 'newreturning', cls: 'span-6', generic: true }, { type: 'cost', cls: 'span-6' },
      { type: 'heatmap', cls: 'span-12', generic: true }, { type: 'retention', cls: 'span-12', generic: true },
      { type: 'table', cls: 'span-12', generic: true },
    ],
  },
  popeyes_trabajo: {
    description: 'Cocineros y repartidores: turnos, pedidos entregados, combos, rutas y premios',
    mainKey: 'workers',
    unit: 'pedido',
    kpis: [
      { label: 'Trabajadores únicos', value: (k) => k.workers, spark: 'players', hint: (k) => `${formatNumber(k.cooks)} cocineros · ${formatNumber(k.couriers)} repartidores (un jugador puede ser ambos)` },
      { label: 'Turnos', value: (k) => k.shifts, spark: 'shifts', hint: (k) => `${formatNumber(k.open_shifts)} sin terminar (en curso o cortados)` },
      { label: 'Pedidos cocinados', value: (k) => k.cook_orders, spark: 'cook_orders', hint: 'Pedidos entregados por cocineros' },
      { label: 'Entregas de reparto', value: (k) => k.deliveries, spark: 'deliveries', hint: 'Pedidos entregados por repartidores' },
      { label: 'Rutas completadas', value: (k) => k.routes_done, hint: 'Entregas que cerraron la ruta del repartidor' },
      { label: 'Pedidos por turno', fmt: 'ratio', value: (k) => (k.shifts ? k.orders / k.shifts : 0), hint: 'Pedidos entregados ÷ turnos' },
      { label: 'Duración del turno', fmt: 'dur', value: (k) => k.avg_shift_s, hint: 'Promedio de turnos terminados' },
      { label: 'Costo en premios', fmt: 'money', value: (k) => k.cost, spark: 'cost', hint: 'Soles entregados por pedido' },
    ],
    items: [
      { type: 'series', cls: 'span-8' }, { type: 'roles', cls: 'span-4' },
      { type: 'combos', cls: 'span-4' }, { type: 'stores', cls: 'span-4' }, { type: 'destinations', cls: 'span-4' },
      { type: 'routes', cls: 'span-4' }, { type: 'ordshift', cls: 'span-4' }, { type: 'shiftdur', cls: 'span-4' },
      { type: 'cost', cls: 'span-6' }, { type: 'newreturning', cls: 'span-6', generic: true },
      { type: 'heatmap', cls: 'span-12', generic: true }, { type: 'retention', cls: 'span-12', generic: true },
      { type: 'table', cls: 'span-12', generic: true },
    ],
  },
  popeyes_codigos: {
    description: 'Códigos WEB y SALÓN entregados y cuántos jugadores del minijuego los consiguen',
    mainKey: 'codes',
    unit: 'código',
    kpis: [
      { label: 'Códigos entregados', value: (k) => k.codes, spark: 'codes', hint: 'Un código por jugador' },
      { label: 'Códigos WEB', value: (k) => k.web, spark: 'web', hint: 'Para canjear en la web' },
      { label: 'Códigos SALÓN', value: (k) => k.salon, spark: 'salon', hint: 'Para canjear en el local' },
      { label: 'Mix SALÓN', fmt: 'pct', value: (k) => (k.codes ? (k.salon / k.codes) * 100 : 0), hint: 'Parte de los códigos que son de salón' },
      { label: 'Jugaron el minijuego', value: (k) => k.played, hint: 'Jugadores que iniciaron al menos un turno' },
      { label: 'Conversión a código', fmt: 'pct', value: (k) => (k.played ? (k.converted / k.played) * 100 : 0), hint: 'Jugadores del periodo que recibieron su código' },
    ],
    items: [
      { type: 'series', cls: 'span-8' }, { type: 'codetype', cls: 'span-4' },
      { type: 'conversion', cls: 'span-6' }, { type: 'heatmap', cls: 'span-6', generic: true },
      { type: 'table', cls: 'span-12', generic: true },
    ],
  },
}

/* ───────── Piezas comunes ───────── */
function Tip({ active, payload, label, g, fmt = formatNumber }) {
  if (!active || !payload?.length) return null
  return (
    <div className="tip">
      <strong>{g ? formatBucket(label, g) : label}</strong>
      {payload.map((p) => (
        <div key={p.dataKey}><i style={{ background: p.color ?? p.fill }} />{p.name}: <b>{fmt(p.value)}</b></div>
      ))}
    </div>
  )
}

/** Tarjeta de un panel de sistema: resuelve carga, error y vacío. */
function PanelCard({ title, subtitle, p, profile, className, h = 240, always = false, children }) {
  const empty = !always && p.data && p.data.current.kpis[SYSTEM_PROFILES[profile].mainKey] === 0
  return (
    <Card title={title} subtitle={subtitle} className={className} busy={p.status === 'loading' && p.data}>
      {!p.data && p.status === 'error' ? <ErrorState error={p.error} onRetry={p.reload} />
        : !p.data ? <Skeleton h={h} />
          : empty ? <EmptyState title="Sin eventos en este periodo" hint="Prueba ampliando el rango de fechas." />
            : (
              <>
                {p.status === 'error' && <ErrorState error={p.error} onRetry={p.reload} />}
                {children(p.data.current, p.data)}
              </>
            )}
    </Card>
  )
}

/** Barras de una lista con etiqueta, valor y barra proporcional (mismo estilo que el ranking de flags). */
function BarList({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ol className="rank">
      {rows.map((r, i) => (
        <li key={r.key}>
          <div className="rank-body">
            <div className="rank-top">
              <span><b>{r.label}</b> {r.meta && <em>{r.meta}</em>}</span>
              <span>{r.right}</span>
            </div>
            <div className="rank-track">
              <motion.div
                className="rank-fill" style={{ background: r.color ?? ACCENT }}
                initial={{ width: 0 }} animate={{ width: `${(r.value / max) * 100}%` }}
                transition={{ duration: 0.7, delay: i * 0.04, ease: 'easeOut' }}
              />
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Histograma de columnas: `rows` = [{ label, value }]. */
function Columns({ rows, name, color = PALETTE[0], height = 200, fmt }) {
  return (
    <div className="chart" role="img" aria-label={name}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="label" interval={0} {...axis} />
          <YAxis allowDecimals={false} tickFormatter={formatCompact} width={40} {...axis} />
          <Tooltip content={<Tip fmt={fmt} />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
          <Bar dataKey="value" name={name} fill={color} radius={[4, 4, 0, 0]} animationDuration={800} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export const fillBuckets = (rows, labels, valueKey = 'n', bucketKey = 'bucket') =>
  labels.map((label, i) => ({ label, value: rows.find((r) => r[bucketKey] === i + 1)?.[valueKey] ?? 0 }))

/* ───────── KPIs ───────── */
export function SystemKpis({ profile, p }) {
  const def = SYSTEM_PROFILES[profile]
  if (!p.data && p.status === 'error') return <ErrorState error={p.error} onRetry={p.reload} />
  const cur = p.data?.current
  const prev = p.data?.previous
  return (
    <div className={`kpis${def.kpis.length % 4 ? ' n3' : ''}`}>
      {def.kpis.map((k, i) => {
        const v = cur ? k.value(cur.kpis) : 0
        const fmt = { money: soles, dur, ratio, pct: (n) => formatPct(n, 1) }[k.fmt] ?? formatNumber
        return (
          <motion.div
            key={k.label}
            className={`card kpi${p.status === 'loading' && p.data ? ' is-busy' : ''}`}
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: i * 0.05 }}
          >
            <span className="kpi-label">{k.label}</span>
            {cur ? (
              <>
                <strong className="kpi-value">
                  {k.fmt === 'ratio' || k.fmt === 'dur' || k.fmt === 'pct' ? <span>{fmt(v)}</span> : <AnimatedNumber value={v} format={fmt} />}
                </strong>
                <Delta cur={v} prev={k.value(prev.kpis)} />
              </>
            ) : <Skeleton h={58} />}
            {cur && k.spark ? <Sparkline values={cur.series.map((s) => s[k.spark])} color={KPI_COLORS[i % KPI_COLORS.length]} /> : <div className="spark" aria-hidden="true" />}
            <span className="kpi-hint">{typeof k.hint === 'function' ? (cur ? k.hint(cur.kpis) : '') : k.hint}</span>
          </motion.div>
        )
      })}
    </div>
  )
}

/* ───────── Actividad en el tiempo (propia de cada sistema) ───────── */
export const SERIES = {
  ruleta: {
    title: 'Giros en el tiempo', subtitle: 'Giros y jugadores únicos por periodo',
    area: { key: 'spins', name: 'Giros' }, line: { key: 'players', name: 'Jugadores únicos' },
  },
  racha: {
    title: 'Reclamos en el tiempo', subtitle: 'Reclamos de racha y autos entregados por periodo',
    area: { key: 'claims', name: 'Reclamos' }, line: { key: 'cars', name: 'Autos entregados' },
  },
  trabajo: {
    title: 'Turnos y reparaciones', subtitle: 'Turnos iniciados y antenas reparadas por periodo',
    area: { key: 'shifts', name: 'Turnos' }, line: { key: 'repairs', name: 'Reparaciones' },
  },
  popeyes_trabajo: {
    title: 'Pedidos en el tiempo', subtitle: 'Pedidos cocinados y entregas de reparto por periodo',
    area: { key: 'cook_orders', name: 'Pedidos cocinados' }, line: { key: 'deliveries', name: 'Entregas de reparto' },
  },
  popeyes_codigos: {
    title: 'Códigos en el tiempo', subtitle: 'Códigos WEB y SALÓN entregados por periodo',
    area: { key: 'web', name: 'Códigos WEB' }, line: { key: 'salon', name: 'Códigos SALÓN' },
  },
}

function SeriesCard({ profile, p, filters, className }) {
  const cfg = SERIES[profile]
  const g = filters.g
  // La serie de jugadores cuenta únicos por periodo: sumarla no daría el total de jugadores
  const average = useAverage([
    { ...cfg.area, color: ACCENT },
    { ...cfg.line, color: PALETTE[0], additive: cfg.line.key !== 'players' },
  ], g)
  return (
    <PanelCard title={cfg.title} subtitle={cfg.subtitle} p={p} profile={profile} className={className} h={280}>
      {(d) => (
        <>
          <ul className="legend">
            <li><i style={{ background: ACCENT }} />{cfg.area.name}</li>
            <li><i style={{ background: PALETTE[0] }} />{cfg.line.name}</li>
            {average.available(d.series) && <li title="Pasa el cursor sobre la línea para ver el valor"><i className="avg" />Promedio</li>}
          </ul>
          <div className="chart" role="img" aria-label={cfg.title}>
            <ResponsiveContainer width="100%" height={280}>
              <ComposedChart data={d.series} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id={`gSys-${profile}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={ACCENT} stopOpacity={0.45} />
                    <stop offset="100%" stopColor={ACCENT} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="bucket" tickFormatter={(b) => formatBucket(b, g)} minTickGap={28} {...axis} />
                <YAxis allowDecimals={false} tickFormatter={formatCompact} width={48} {...axis} />
                <Tooltip content={<Tip g={g} />} cursor={{ stroke: CHART.axis, strokeDasharray: '3 3' }} wrapperStyle={average.hideTooltip} />
                <Area type="monotone" dataKey={cfg.area.key} name={cfg.area.name} stroke={ACCENT} strokeWidth={2} fill={`url(#gSys-${profile})`} animationDuration={900} />
                <Line type="monotone" dataKey={cfg.line.key} name={cfg.line.name} stroke={PALETTE[0]} strokeWidth={2} dot={d.series.length < 3} animationDuration={900} />
                {average.lines(d.series)}
              </ComposedChart>
            </ResponsiveContainer>
            {average.tip(d.series)}
          </div>
        </>
      )}
    </PanelCard>
  )
}

/* ───────── Costo de premios (a partir del panel del sistema) ───────── */
function CostCard({ profile, p, filters, className }) {
  const g = filters.g
  const unit = SYSTEM_PROFILES[profile].unit
  return (
    <PanelCard title="Costo de premios" subtitle="Soles entregados en premios por este sistema" p={p} profile={profile} className={className} h={300}>
      {(d) => {
        const k = d.kpis
        const days = diffDays(d.chartFrom, filters.to) + 1
        const [y, m] = filters.to.split('-').map(Number)
        const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
        const daily = k.cost / days
        return (
          <>
            <div className="stats">
              <div><span>Costo total</span><b>{soles(k.cost)}</b></div>
              <div><span>Premio promedio por {unit}</span><b>{soles(k.paid ? k.cost / k.paid : 0)}</b></div>
              <div><span>Promedio diario</span><b>{soles(daily)}</b></div>
              <div title={`Ritmo diario del periodo × ${daysInMonth} días del mes`}><span>Proyección mensual</span><b>{soles(daily * daysInMonth)}</b></div>
            </div>
            <div className="chart" role="img" aria-label="Costo de premios por periodo">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={d.series} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <XAxis dataKey="bucket" tickFormatter={(b) => formatBucket(b, g)} minTickGap={28} {...axis} />
                  <YAxis tickFormatter={formatCompact} width={48} {...axis} />
                  <Tooltip content={<Tip g={g} fmt={soles} />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                  <Bar dataKey="cost" name="Costo" fill={PALETTE[1]} radius={[4, 4, 0, 0]} animationDuration={800} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )
      }}
    </PanelCard>
  )
}

/* ───────── Ruleta ───────── */
const RULETA_TIERS = [200, 400, 800, 2000, 4500, 10000]

function PrizesCard({ p, className }) {
  return (
    <PanelCard title="Premios entregados" subtitle="Giros y dinero por cada premio de la ruleta" p={p} profile="ruleta" className={className}>
      {(d) => {
        const tiers = [...new Set([...RULETA_TIERS, ...d.prizes.map((r) => r.prize)])].sort((a, b) => a - b)
        const rows = tiers.map((t) => d.prizes.find((r) => r.prize === t) ?? { prize: t, spins: 0, cost: 0 })
        const spins = sumBy(rows, 'spins')
        const cost = sumBy(rows, 'cost')
        const big = rows.filter((r) => r.prize >= 2000)
        return (
          <>
            <div className="tier-head"><span>Premio</span><span>Giros</span><span>Costo</span></div>
            <ol className="tiers">
              {rows.map((r, i) => (
                <li key={r.prize}>
                  <b>{soles(r.prize)}</b>
                  <div className="tier-bar">
                    <motion.div
                      className="rank-fill" style={{ background: ACCENT }}
                      initial={{ width: 0 }} animate={{ width: `${pct(r.spins, Math.max(1, ...rows.map((x) => x.spins)))}%` }}
                      transition={{ duration: 0.7, delay: i * 0.05, ease: 'easeOut' }}
                    />
                    <span>{formatNumber(r.spins)} <em>({formatPct(pct(r.spins, spins), 0)})</em></span>
                  </div>
                  <span className="tier-cost">{soles(r.cost)} <em>({formatPct(pct(r.cost, cost), 0)})</em></span>
                </li>
              ))}
            </ol>
            <p className="insight">
              Los premios de S/ 2,000 o más son el <b>{formatPct(pct(sumBy(big, 'spins'), spins), 0)}</b> de los giros
              y el <b>{formatPct(pct(sumBy(big, 'cost'), cost), 0)}</b> del costo.
            </p>
          </>
        )
      }}
    </PanelCard>
  )
}

function PerPlayerCard({ p, className }) {
  return (
    <PanelCard title="Giros por jugador" subtitle="Cuántas veces giró cada jugador en el periodo" p={p} profile="ruleta" className={className}>
      {(d) => {
        const rows = [1, 2, 3, 4].map((n) => ({
          label: n === 4 ? '4 o más' : n === 1 ? '1 giro' : `${n} giros`,
          value: d.per_player.find((r) => r.spins === n)?.players ?? 0,
        }))
        const total = sumBy(rows, 'value')
        return (
          <>
            <Columns rows={rows} name="Jugadores" color={PALETTE[2]} />
            <p className="insight"><b>{formatPct(pct(total - rows[0].value, total), 0)}</b> de los jugadores giró más de una vez.</p>
          </>
        )
      }}
    </PanelCard>
  )
}

/* ───────── Racha ───────── */
function FunnelCard({ p, className }) {
  return (
    <PanelCard title="Embudo de la racha" subtitle="Jugadores que reclamaron cada día de la racha" p={p} profile="racha" className={className}>
      {(d) => {
        const base = d.days[0].players || Math.max(1, ...d.days.map((x) => x.players))
        const max = Math.max(1, ...d.days.map((x) => x.players))
        return (
          <>
            <div className="tier-head funnel"><span>Día</span><span>Jugadores (% del día 1)</span><span>Premio</span></div>
            <ol className="tiers funnel">
              {d.days.map((r, i) => (
                <li key={r.day}>
                  <b>Día {r.day}</b>
                  <div className="tier-bar">
                    <motion.div
                      className="rank-fill" style={{ background: r.day === 7 ? PALETTE[0] : ACCENT }}
                      initial={{ width: 0 }} animate={{ width: `${pct(r.players, max)}%` }}
                      transition={{ duration: 0.7, delay: i * 0.05, ease: 'easeOut' }}
                    />
                    <span>{formatNumber(r.players)} <em>({formatPct(pct(r.players, base), 0)})</em></span>
                  </div>
                  <span className="tier-cost">{r.claims ? soles(r.cost / r.claims) : '—'}{r.cars > 0 && <em> · {formatNumber(r.cars)} auto{r.cars === 1 ? '' : 's'}</em>}</span>
                </li>
              ))}
            </ol>
            <p className="insight">Cada jugador cuenta una vez por día de racha. La barra del día 7 (en verde) es el que entrega el auto.</p>
          </>
        )
      }}
    </PanelCard>
  )
}

/* ───────── Trabajo ───────── */
export const FAULT_LABEL = { Electrical: 'Eléctrica', Panels: 'Paneles' }
const FAULT_COLOR = { Electrical: PALETTE[1], Panels: PALETTE[2] }
export const EXIT_LABEL = { desconexion: 'Desconexión', cambio_rol: 'Cambio de rol' }
export const REPAIR_LABELS = ['≤30 s', '31-60 s', '1-2 min', '2-3 min', '3-5 min', '>5 min']
export const SHIFT_LABELS = ['≤1 min', '1-3 min', '3-5 min', '5-10 min', '10-30 min', '>30 min']

function FaultsCard({ p, className }) {
  return (
    <PanelCard title="Reparaciones por falla" subtitle="Tipo de falla de las antenas reparadas" p={p} profile="trabajo" className={className}>
      {(d) => {
        const total = sumBy(d.faults, 'repairs')
        return d.faults.length === 0
          ? <EmptyState title="Sin reparaciones" hint="Aún no hay antenas reparadas en este periodo." />
          : (
            <BarList rows={d.faults.map((f) => ({
              key: f.falla, label: FAULT_LABEL[f.falla] ?? f.falla, color: FAULT_COLOR[f.falla] ?? PALETTE[3], value: f.repairs,
              meta: `${formatPct(pct(f.repairs, total), 0)} · promedio ${dur(f.avg_s)}`, right: formatNumber(f.repairs),
            }))}
            />
          )
      }}
    </PanelCard>
  )
}

export const antennaName = (a) => a.replace(/^Model5GAntena_/, 'Antena ')

function AntennasCard({ p, className }) {
  return (
    <PanelCard title="Antenas más reparadas" subtitle="Reparaciones por antena, según el tipo de falla" p={p} profile="trabajo" className={className}>
      {(d) => d.antennas.length === 0
        ? <EmptyState title="Sin reparaciones" hint="Aún no hay antenas reparadas en este periodo." />
        : (
          <>
            <ul className="legend">
              <li><i style={{ background: FAULT_COLOR.Electrical }} />Eléctrica</li>
              <li><i style={{ background: FAULT_COLOR.Panels }} />Paneles</li>
            </ul>
            <div className="chart" role="img" aria-label="Reparaciones por antena">
              <ResponsiveContainer width="100%" height={Math.max(150, d.antennas.length * 34 + 20)}>
                <BarChart data={d.antennas.map((a) => ({ ...a, label: antennaName(a.antena) }))} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={CHART.grid} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} {...axis} />
                  <YAxis type="category" dataKey="label" width={72} {...axis} />
                  <Tooltip content={<Tip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                  <Bar dataKey="electrical" name="Eléctrica" stackId="a" fill={FAULT_COLOR.Electrical} barSize={16} animationDuration={800} />
                  <Bar dataKey="panels" name="Paneles" stackId="a" fill={FAULT_COLOR.Panels} radius={[0, 4, 4, 0]} barSize={16} animationDuration={800} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
    </PanelCard>
  )
}

function RepShiftCard({ p, className }) {
  return (
    <PanelCard title="Reparaciones por turno" subtitle="Cuántas antenas repara un técnico en cada turno" p={p} profile="trabajo" className={className}>
      {(d) => {
        const rows = [0, 1, 2, 3].map((n) => ({
          label: n === 3 ? '3 o más' : n === 0 ? 'Ninguna' : `${n}`,
          value: d.rep_per_shift.find((r) => r.reps === n)?.shifts ?? 0,
        }))
        const total = sumBy(rows, 'value')
        return (
          <>
            <Columns rows={rows} name="Turnos" color={PALETTE[0]} />
            <p className="insight"><b>{formatPct(pct(total - rows[0].value, total), 0)}</b> de los turnos hizo al menos una reparación.</p>
          </>
        )
      }}
    </PanelCard>
  )
}

function RepairDurCard({ p, className }) {
  return (
    <PanelCard title="Tiempo de reparación" subtitle="Cuánto tarda el técnico en reparar una antena" p={p} profile="trabajo" className={className}>
      {(d) => (
        <>
          <Columns rows={fillBuckets(d.repair_dur, REPAIR_LABELS)} name="Reparaciones" color={PALETTE[1]} />
          <p className="insight">Promedio: <b>{dur(d.kpis.avg_repair_s)}</b> por antena.</p>
        </>
      )}
    </PanelCard>
  )
}

function ShiftDurCard({ profile = 'trabajo', p, className }) {
  const pop = profile === 'popeyes_trabajo'
  return (
    <PanelCard
      title="Duración de los turnos" p={p} profile={profile} className={className}
      subtitle={pop ? 'Tiempo que dura cada turno terminado' : 'Tiempo entre el inicio y la salida del técnico'}
    >
      {(d) => (
        <>
          <Columns rows={fillBuckets(d.shift_dur, SHIFT_LABELS)} name="Turnos" color={PALETTE[2]} />
          <p className="insight">Promedio: <b>{dur(d.kpis.avg_shift_s)}</b> por turno {pop ? 'terminado' : 'con salida registrada'}.</p>
        </>
      )}
    </PanelCard>
  )
}

function ExitsCard({ p, className }) {
  return (
    <PanelCard title="Cómo terminan los turnos" subtitle="Motivo de salida del técnico" p={p} profile="trabajo" className={className}>
      {(d) => {
        const total = sumBy(d.exits, 'shifts')
        return (
          <>
            {d.exits.length === 0 ? <EmptyState title="Sin salidas" hint="Ningún turno registró su salida en este periodo." /> : (
              <div className="donut">
                <div className="chart" role="img" aria-label="Motivo de salida de los turnos">
                  <ResponsiveContainer width="100%" height={170}>
                    <PieChart>
                      <Tooltip content={<Tip />} />
                      <Pie data={d.exits.map((x) => ({ ...x, label: EXIT_LABEL[x.motivo] ?? x.motivo }))} dataKey="shifts" nameKey="label" innerRadius={48} outerRadius={74} paddingAngle={2} stroke="none" animationDuration={800}>
                        {d.exits.map((x, i) => <Cell key={x.motivo} fill={PALETTE[i % PALETTE.length]} />)}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="legend col">
                  {d.exits.map((x, i) => (
                    <li key={x.motivo}>
                      <i style={{ background: PALETTE[i % PALETTE.length] }} />
                      <span>{EXIT_LABEL[x.motivo] ?? x.motivo}</span>
                      <b>{formatPct(pct(x.shifts, total), 0)}</b>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="insight"><b>{formatNumber(d.kpis.open_shifts)}</b> turno{d.kpis.open_shifts === 1 ? '' : 's'} sin salida registrada (en curso o con el evento perdido).</p>
          </>
        )
      }}
    </PanelCard>
  )
}

/* ───────── Popeyes ───────── */
export const ROLE_LABEL = { cocinero: 'Cocinero', repartidor: 'Repartidor' }
const ROLE_COLOR = { cocinero: ACCENT, repartidor: PALETTE[0] }
export const ORDER_LABELS = ['Ninguno', '1', '2', '3', '4', '5 o más']

/** Dona con leyenda: `rows` = [{ key, label, value, color }]. */
function DonutList({ rows, name }) {
  const total = sumBy(rows, 'value')
  return (
    <div className="donut">
      <div className="chart" role="img" aria-label={name}>
        <ResponsiveContainer width="100%" height={170}>
          <PieChart>
            <Tooltip content={<Tip />} />
            <Pie data={rows} dataKey="value" nameKey="label" innerRadius={48} outerRadius={74} paddingAngle={2} stroke="none" animationDuration={800}>
              {rows.map((x) => <Cell key={x.key} fill={x.color} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="legend col">
        {rows.map((x) => (
          <li key={x.key}>
            <i style={{ background: x.color }} />
            <span>{x.label}</span>
            <b>{formatPct(pct(x.value, total), 0)}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

function RolesCard({ p, className }) {
  return (
    <PanelCard title="Cocinero y repartidor" subtitle="Cómo le va a cada rol en el periodo" p={p} profile="popeyes_trabajo" className={className}>
      {(d) => (
        <>
          {d.roles.map((r) => (
            <div key={r.rol} className="role-block">
              <h4><i style={{ background: ROLE_COLOR[r.rol] }} />{ROLE_LABEL[r.rol] ?? r.rol}</h4>
              <div className="stats">
                <div><span>Trabajadores</span><b>{formatNumber(r.workers)}</b></div>
                <div><span>Turnos</span><b>{formatNumber(r.shifts)}</b></div>
                <div><span>{r.rol === 'repartidor' ? 'Entregas' : 'Pedidos'}</span><b>{formatNumber(r.orders)}</b></div>
                <div title="Promedio de turnos terminados"><span>Duración del turno</span><b>{r.finished ? dur(r.avg_shift_s) : '—'}</b></div>
              </div>
              <p className="insight">Premios: <b>{soles(r.cost)}</b>{r.paid ? <> · <b>{soles(r.cost / r.paid)}</b> por pedido</> : null}</p>
            </div>
          ))}
        </>
      )}
    </PanelCard>
  )
}

function CombosCard({ p, className }) {
  return (
    <PanelCard title="Combos más pedidos" subtitle="Pedidos entregados por los cocineros, por combo" p={p} profile="popeyes_trabajo" className={className}>
      {(d) => d.combos.length === 0
        ? <EmptyState title="Sin pedidos de cocina" hint="Aún no hay pedidos entregados por cocineros en este periodo." />
        : (
          <BarList rows={d.combos.map((c) => ({
            key: c.combo, label: c.combo, color: ROLE_COLOR.cocinero,
            value: c.orders, meta: soles(c.cost), right: formatNumber(c.orders),
          }))}
          />
        )}
    </PanelCard>
  )
}

function StoresCard({ p, className }) {
  return (
    <PanelCard title="Pedidos por tienda" subtitle="Dónde se entregan los pedidos" p={p} profile="popeyes_trabajo" className={className}>
      {(d) => d.stores.length === 0
        ? <EmptyState title="Sin tiendas" hint="Los pedidos de este periodo no traen tienda." />
        : (
          <BarList rows={d.stores.map((t) => ({
            key: t.tienda, label: t.tienda, color: PALETTE[2], value: t.cook_orders + t.deliveries,
            meta: `${formatNumber(t.cook_orders)} cocina · ${formatNumber(t.deliveries)} reparto`, right: formatNumber(t.cook_orders + t.deliveries),
          }))}
          />
        )}
    </PanelCard>
  )
}

export const destinationName = (d) => d.replace(/^Door_/, 'Puerta ')

function DestinationsCard({ p, className }) {
  return (
    <PanelCard title="Destinos del reparto" subtitle="Entregas por destino del repartidor" p={p} profile="popeyes_trabajo" className={className}>
      {(d) => d.destinations.length === 0
        ? <EmptyState title="Sin entregas" hint="Aún no hay entregas de reparto en este periodo." />
        : (
          <BarList rows={d.destinations.map((x) => ({
            key: x.destino, label: destinationName(x.destino), color: ROLE_COLOR.repartidor, value: x.deliveries, right: formatNumber(x.deliveries),
          }))}
          />
        )}
    </PanelCard>
  )
}

function RoutesCard({ p, className }) {
  return (
    <PanelCard title="Rutas del repartidor" subtitle="Turnos de reparto que llegaron al final de la ruta" p={p} profile="popeyes_trabajo" className={className}>
      {(d) => {
        const get = (s) => d.route_status.find((x) => x.status === s)?.shifts ?? 0
        const rows = [
          { key: 'completed', label: 'Ruta completada', value: get('completed'), color: PALETTE[0] },
          { key: 'incomplete', label: 'Ruta sin completar', value: get('incomplete'), color: PALETTE[1] },
        ]
        return (
          <>
            {sumBy(rows, 'value') === 0
              ? <EmptyState title="Sin rutas" hint="Ningún repartidor hizo entregas en este periodo." />
              : <DonutList rows={rows} name="Rutas completadas y sin completar" />}
            <p className="insight"><b>{formatNumber(d.kpis.routes_done)}</b> ruta{d.kpis.routes_done === 1 ? '' : 's'} completada{d.kpis.routes_done === 1 ? '' : 's'} en el periodo.</p>
          </>
        )
      }}
    </PanelCard>
  )
}

function OrdersShiftCard({ p, className }) {
  return (
    <PanelCard title="Pedidos por turno" subtitle="Cuántos pedidos entrega un trabajador en cada turno" p={p} profile="popeyes_trabajo" className={className}>
      {(d) => {
        const rows = ORDER_LABELS.map((label, n) => ({ label, value: d.orders_per_shift.find((r) => r.orders === n)?.shifts ?? 0 }))
        const total = sumBy(rows, 'value')
        return (
          <>
            <Columns rows={rows} name="Turnos" color={PALETTE[0]} />
            <p className="insight"><b>{formatPct(pct(total - rows[0].value, total), 0)}</b> de los turnos entregó al menos un pedido.</p>
          </>
        )
      }}
    </PanelCard>
  )
}

export const CODE_LABEL = { web: 'WEB', salon: 'SALÓN' }

function CodeTypeCard({ p, className }) {
  return (
    <PanelCard title="WEB o SALÓN" subtitle="Tipo de código entregado" p={p} profile="popeyes_codigos" className={className}>
      {(d) => {
        const rows = [
          { key: 'web', label: CODE_LABEL.web, value: d.kpis.web, color: PALETTE[0] },
          { key: 'salon', label: CODE_LABEL.salon, value: d.kpis.salon, color: PALETTE[1] },
        ]
        return (
          <>
            <DonutList rows={rows} name="Códigos WEB y SALÓN" />
            <p className="insight"><b>{formatNumber(d.kpis.codes)}</b> código{d.kpis.codes === 1 ? '' : 's'} entregado{d.kpis.codes === 1 ? '' : 's'} en el periodo.</p>
          </>
        )
      }}
    </PanelCard>
  )
}

function ConversionCard({ p, className }) {
  return (
    <PanelCard title="Del minijuego al código" subtitle="Jugadores del periodo y los que recibieron su código" p={p} profile="popeyes_codigos" className={className} always>
      {(d) => {
        const { played, converted } = d.kpis
        const rows = [
          { key: 'played', label: 'Jugaron', value: played, color: ACCENT, share: 100 },
          { key: 'converted', label: 'Con código', value: converted, color: PALETTE[0], share: pct(converted, played) },
        ]
        return (
          <>
            <div className="tier-head funnel"><span>Paso</span><span>Jugadores (% de los que jugaron)</span><span /></div>
            <ol className="tiers funnel">
              {rows.map((r, i) => (
                <li key={r.key}>
                  <b>{r.label}</b>
                  <div className="tier-bar">
                    <motion.div
                      className="rank-fill" style={{ background: r.color }}
                      initial={{ width: 0 }} animate={{ width: `${pct(r.value, Math.max(1, played))}%` }}
                      transition={{ duration: 0.7, delay: i * 0.05, ease: 'easeOut' }}
                    />
                    <span>{formatNumber(r.value)} <em>({formatPct(r.share, 0)})</em></span>
                  </div>
                  <span className="tier-cost" />
                </li>
              ))}
            </ol>
            <p className="insight">Solo cuentan los jugadores que iniciaron un turno en el periodo y recibieron su código dentro del mismo rango de fechas.</p>
          </>
        )
      }}
    </PanelCard>
  )
}

const CARDS = {
  series: SeriesCard, cost: CostCard, prizes: PrizesCard, perplayer: PerPlayerCard, funnel: FunnelCard,
  faults: FaultsCard, antennas: AntennasCard, repshift: RepShiftCard, repairdur: RepairDurCard,
  shiftdur: ShiftDurCard, exits: ExitsCard,
  roles: RolesCard, combos: CombosCard, stores: StoresCard, destinations: DestinationsCard, routes: RoutesCard,
  ordshift: OrdersShiftCard, codetype: CodeTypeCard, conversion: ConversionCard,
}

/** Widget propio de un sistema (los genéricos del perfil, como retención, usan WidgetView). */
export function SystemWidget({ type, profile, p, filters, className }) {
  const C = CARDS[type]
  return C ? <div className={`widget ${className}`}><C profile={profile} p={p} filters={filters} /></div> : null
}
