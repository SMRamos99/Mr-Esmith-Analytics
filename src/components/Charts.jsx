import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart,
  ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { motion } from 'framer-motion'
import { Card } from './ui'
import { Async } from './States'
import { AnnotateButton, NoteList } from './Annotations'
import { useAverage } from './Average'
import { useNotes } from '../hooks/hooks'
import { visibleNotes } from '../lib/annotations'
import { bucketOf } from '../lib/dates'
import { ACCENT, CHART, PALETTE, colorFor, heatColor } from '../lib/theme'
import { DAYS, formatBucket, formatCompact, formatNumber, formatPct } from '../lib/format'

function ChartTooltip({ active, payload, label, g }) {
  if (!active || !payload?.length) return null
  return (
    <div className="tip">
      <strong>{g ? formatBucket(label, g) : label}</strong>
      {payload.map((p) => (
        <div key={p.dataKey}><i style={{ background: p.color ?? p.fill }} />{p.name}: <b>{formatNumber(p.value)}</b></div>
      ))}
    </div>
  )
}

const axis = { stroke: CHART.axis, fontSize: 11, tickLine: false, axisLine: false }

export function TimeChart({ title, filters, a, className, update }) {
  const g = filters.g
  const average = useAverage([
    { key: 'events', name: 'Eventos', color: ACCENT },
    { key: 'users', name: 'Usuarios únicos', color: PALETTE[0], additive: false },
  ], g)
  const notes = visibleNotes(useNotes(), filters.from, filters.to)
  // varias notas pueden caer en el mismo periodo: una sola línea con todos sus números
  const marks = new Map()
  for (const n of notes) {
    const b = bucketOf(n.date, g)
    marks.set(b, [...(marks.get(b) ?? []), n.n])
  }
  return (
    <Card title={title} subtitle="Eventos y usuarios únicos por periodo" className={className} busy={a.status === 'loading' && a.data}
      actions={update && <AnnotateButton defaultDate={filters.to} />}>
      <Async a={a}>
        {(d) => (
          <>
            <ul className="legend">
              <li><i style={{ background: ACCENT }} />Eventos</li>
              <li><i style={{ background: PALETTE[0] }} />Usuarios únicos</li>
              <li><i className="dash" />Eventos del periodo anterior</li>
              {average.available(d.series) && <li title="Pasa el cursor sobre la línea para ver el valor"><i className="avg" />Promedio</li>}
              {notes.length > 0 && <li><i className="mark" />Anotaciones</li>}
            </ul>
            <div className="chart" role="img" aria-label="Gráfico de eventos y usuarios únicos en el tiempo">
              <ResponsiveContainer width="100%" height={280}>
                <ComposedChart data={d.series} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gEv" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={ACCENT} stopOpacity={0.45} />
                      <stop offset="100%" stopColor={ACCENT} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <XAxis dataKey="bucket" tickFormatter={(b) => formatBucket(b, g)} minTickGap={28} {...axis} />
                  <YAxis tickFormatter={formatCompact} width={48} {...axis} />
                  <Tooltip content={<ChartTooltip g={g} />} cursor={{ stroke: CHART.axis, strokeDasharray: '3 3' }} wrapperStyle={average.hideTooltip} />
                  {[...marks].map(([b, nums]) => (
                    <ReferenceLine key={b} x={b} stroke="#ffd166" strokeDasharray="3 3" strokeOpacity={0.85}
                      label={{ value: nums.join(','), position: 'top', fill: '#ffd166', fontSize: 11, fontWeight: 700 }} />
                  ))}
                  <Area type="monotone" dataKey="events" name="Eventos" stroke={ACCENT} strokeWidth={2} fill="url(#gEv)" animationDuration={900} />
                  <Line type="monotone" dataKey="users" name="Usuarios únicos" stroke={PALETTE[0]} strokeWidth={2} dot={false} animationDuration={900} />
                  <Line type="monotone" dataKey="prevEvents" name="Periodo anterior" stroke="#c9d2e3" strokeOpacity={0.75} strokeWidth={1.5} strokeDasharray="5 4" dot={false} connectNulls animationDuration={900} />
                  {average.lines(d.series)}
                </ComposedChart>
              </ResponsiveContainer>
              {average.tip(d.series)}
            </div>
            <NoteList notes={notes} editable={!!update} />
          </>
        )}
      </Async>
    </Card>
  )
}

const pick = (cur, key) => (cur.length === 1 && cur[0] === key ? [] : [key])
const keyOf = (d) => d?.payload?.key ?? d?.key

export function SystemBars({ title, a, className, filters, update }) {
  return (
    <Card title={title} subtitle={update ? 'Eventos por sistema · clic en una barra para filtrar' : 'Eventos por sistema'} className={className} busy={a.status === 'loading' && a.data}>
      <Async a={a} h={220}>
        {(d) => (
          <div className="chart" role="img" aria-label="Eventos por sistema">
            <ResponsiveContainer width="100%" height={Math.max(160, d.bySystem.length * 56)}>
              <BarChart data={d.bySystem} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} horizontal={false} />
                <XAxis type="number" tickFormatter={formatCompact} {...axis} />
                <YAxis type="category" dataKey="label" width={130} {...axis} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                <Bar dataKey="events" name="Eventos" radius={[0, 6, 6, 0]} barSize={22} animationDuration={800}
                  className={update ? 'clickable' : ''}
                  onClick={(d) => update && update({ systems: pick(filters.systems, keyOf(d)) })}>
                  {d.bySystem.map((r) => <Cell key={r.key} fill={colorFor(r.key)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Async>
    </Card>
  )
}

export function TenantDonut({ title, a, className, filters, update }) {
  return (
    <Card title={title} subtitle={update ? 'Participación · clic para filtrar' : 'Participación en eventos'} className={className} busy={a.status === 'loading' && a.data}>
      <Async a={a} h={240}>
        {(d) => {
          const total = d.byTenant.reduce((s, r) => s + r.events, 0)
          return (
            <div className="donut">
              <div className="chart" role="img" aria-label="Distribución de eventos por cliente">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Tooltip content={<ChartTooltip />} />
                    <Pie data={d.byTenant} dataKey="events" nameKey="label" innerRadius={58} outerRadius={88} paddingAngle={2} stroke="none" animationDuration={800}
                      className={update ? 'clickable' : ''}
                      onClick={(d) => update && update({ tenants: pick(filters.tenants, keyOf(d)) })}>
                      {d.byTenant.map((r) => <Cell key={r.key} fill={colorFor(r.key)} />)}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="legend col">
                {d.byTenant.map((r) => (
                  <li key={r.key} className={update ? 'clickable' : ''} onClick={() => update && update({ tenants: pick(filters.tenants, r.key) })}>
                    <i style={{ background: colorFor(r.key) }} />
                    <span>{r.label}</span>
                    <b>{formatPct((r.events / total) * 100)}</b>
                  </li>
                ))}
              </ul>
            </div>
          )
        }}
      </Async>
    </Card>
  )
}

export function FlagRanking({ title, a, className }) {
  return (
    <Card title={title} subtitle="Flags con más eventos en el periodo" className={className} busy={a.status === 'loading' && a.data}>
      <Async a={a} h={240}>
        {(d) => {
          const max = Math.max(1, ...d.flags.map((f) => f.events))
          const total = d.kpis.current.events
          return (
            <ol className="rank">
              {d.flags.map((f, i) => (
                <li key={`${f.system}|${f.flag}`}>
                  <span className="rank-n">{i + 1}</span>
                  <div className="rank-body">
                    <div className="rank-top">
                      <span><b>{f.flag}</b> <em>{f.systemLabel}</em></span>
                      <span>{formatNumber(f.events)} <em>({formatPct((f.events / total) * 100)})</em></span>
                    </div>
                    <div className="rank-track">
                      <motion.div
                        className="rank-fill"
                        style={{ background: colorFor(f.system) }}
                        initial={{ width: 0 }}
                        animate={{ width: `${(f.events / max) * 100}%` }}
                        transition={{ duration: 0.7, delay: i * 0.04, ease: 'easeOut' }}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )
        }}
      </Async>
    </Card>
  )
}

export function Heatmap({ title, a, className }) {
  return (
    <Card title={title} subtitle="Día de la semana × hora (hora de Perú)" className={className} busy={a.status === 'loading' && a.data}>
      <Async a={a} h={230}>
        {(d) => {
          const cells = new Map(d.heatmap.map((c) => [c.dow * 24 + c.hour, c.events]))
          const max = Math.max(1, ...cells.values())
          return (
            <div className="heat-wrap">
              <div className="heat" role="img" aria-label="Mapa de calor de eventos por día y hora">
                <span />
                {Array.from({ length: 24 }, (_, h) => <span key={h} className="heat-h">{h % 3 === 0 ? h : ''}</span>)}
                {DAYS.map((day, r) => [
                  <span key={`l${r}`} className="heat-d">{day}</span>,
                  ...Array.from({ length: 24 }, (_, h) => {
                    const v = cells.get(r * 24 + h) ?? 0
                    return (
                      <motion.span
                        key={`${r}-${h}`}
                        className="heat-c"
                        style={{ background: v ? heatColor(v / max) : '#131a2a' }}
                        title={`${day} ${String(h).padStart(2, '0')}:00 · ${formatNumber(v)} eventos`}
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.3, delay: (r * 24 + h) * 0.002 }}
                      />
                    )
                  }),
                ])}
              </div>
              <div className="heat-scale" aria-hidden="true"><span>0</span><i /><span>{formatNumber(max)}</span></div>
            </div>
          )
        }}
      </Async>
    </Card>
  )
}
