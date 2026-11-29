import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from './ui'
import { Async, EmptyState, ErrorState, Skeleton } from './States'
import { useAsync } from '../hooks/hooks'
import { fetchCompare, fetchRetention } from '../lib/queries'
import { CHART, PALETTE, colorFor, heatColor } from '../lib/theme'
import { formatBucket, formatCompact, formatNumber, formatPct } from '../lib/format'

const axis = { stroke: CHART.axis, fontSize: 11, tickLine: false, axisLine: false }
const soles = (n) => `S/ ${formatNumber(Math.round(n))}`

function Tip({ active, payload, label, g, money }) {
  if (!active || !payload?.length) return null
  return (
    <div className="tip">
      <strong>{formatBucket(label, g)}</strong>
      {payload.map((p) => (
        <div key={p.dataKey}><i style={{ background: p.color ?? p.fill }} />{p.name}: <b>{money ? soles(p.value) : formatNumber(p.value)}</b></div>
      ))}
    </div>
  )
}

/* ───────── Costo de premios ───────── */
export function CostWidget({ title, filters, a, className }) {
  const g = filters.g
  return (
    <Card title={title} subtitle="Dinero entregado en premios (sistemas con costo)" className={className} busy={a.status === 'loading' && a.data}>
      <Async a={a} h={300}>
        {(d) => {
          const c = d.cost
          if (!c.hasData) return <EmptyState title="Sin costo registrado" hint="Ningún sistema con premios en soles tiene eventos en este periodo." />
          return (
            <>
              <div className="stats">
                <div><span>Costo total</span><b>{soles(c.total)}</b></div>
                <div><span>Premio promedio por giro</span><b>{soles(c.avgPerSpin)}</b></div>
                <div><span>Promedio diario</span><b>{soles(c.dailyAvg)}</b></div>
                <div title={`Ritmo diario del periodo × ${c.daysInMonth} días del mes`}><span>Proyección mensual</span><b>{soles(c.projection)}</b></div>
              </div>
              <div className="chart" role="img" aria-label="Costo de premios por periodo">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={c.series} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis dataKey="bucket" tickFormatter={(b) => formatBucket(b, g)} minTickGap={28} {...axis} />
                    <YAxis tickFormatter={formatCompact} width={48} {...axis} />
                    <Tooltip content={<Tip g={g} money />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                    <Bar dataKey="cost" name="Costo" fill={PALETTE[1]} radius={[4, 4, 0, 0]} animationDuration={800} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ul className="minilist">
                {c.byTenant.map((t) => (
                  <li key={t.key}>
                    <i style={{ background: colorFor(t.key) }} />
                    <span>{t.label}</span>
                    <em>{formatNumber(t.events)} giros</em>
                    <b>{soles(t.cost)}</b>
                  </li>
                ))}
              </ul>
            </>
          )
        }}
      </Async>
    </Card>
  )
}

/* ───────── Nuevos vs recurrentes ───────── */
export function NewReturningChart({ title, filters, a, className }) {
  const g = filters.g
  return (
    <Card title={title} subtitle="Usuarios activos según su primera actividad histórica" className={className} busy={a.status === 'loading' && a.data}>
      <Async a={a} h={300}>
        {(d) => {
          const nu = d.newReturning.reduce((s, r) => s + r.newUsers, 0)
          const ru = d.newReturning.reduce((s, r) => s + r.returningUsers, 0)
          return (
            <>
              <ul className="legend">
                <li><i style={{ background: PALETTE[1] }} />Nuevos</li>
                <li><i style={{ background: PALETTE[0] }} />Recurrentes</li>
                <li className="muted">{formatPct(nu + ru ? (ru / (nu + ru)) * 100 : 0)} recurrentes en el periodo</li>
              </ul>
              <div className="chart" role="img" aria-label="Usuarios nuevos y recurrentes por periodo">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={d.newReturning} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis dataKey="bucket" tickFormatter={(b) => formatBucket(b, g)} minTickGap={28} {...axis} />
                    <YAxis tickFormatter={formatCompact} width={48} {...axis} />
                    <Tooltip content={<Tip g={g} />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                    <Bar dataKey="newUsers" name="Nuevos" stackId="u" fill={PALETTE[1]} animationDuration={800} />
                    <Bar dataKey="returningUsers" name="Recurrentes" stackId="u" fill={PALETTE[0]} radius={[4, 4, 0, 0]} animationDuration={800} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )
        }}
      </Async>
    </Card>
  )
}

/* ───────── Retención por cohortes ───────── */
const OFFSETS = [1, 3, 7, 14, 30]

export function RetentionTable({ title, filters, className }) {
  const key = JSON.stringify([filters.from, filters.to, filters.tenants, filters.systems, filters.g])
  const r = useAsync(() => fetchRetention(filters), `ret|${key}`)
  const rows = r.data
  const model = useMemo(() => {
    if (!rows) return null
    const cell = (row, n) => (row[`e${n}`] ? row[`r${n}`] / row[`e${n}`] : null)
    const total = OFFSETS.map((n) => {
      const e = rows.reduce((s, x) => s + x[`e${n}`], 0)
      const rr = rows.reduce((s, x) => s + x[`r${n}`], 0)
      return e ? rr / e : null
    })
    const max = Math.max(0.01, ...rows.flatMap((row) => OFFSETS.map((n) => cell(row, n) ?? 0)))
    return { cell, total, max }
  }, [rows])

  return (
    <Card title={title} subtitle="% de cada cohorte que vuelve exactamente N días después de su primera actividad" className={className} busy={r.status === 'loading' && r.data}>
      {!r.data && r.status === 'error' ? <ErrorState error={r.error} onRetry={r.reload} />
        : !rows ? <Skeleton h={220} />
          : rows.length === 0 ? <EmptyState title="Sin cohortes" hint="No hay usuarios cuya primera actividad caiga en este rango." />
            : (
              <div className="table-wrap">
                <table className="ret">
                  <thead>
                    <tr>
                      <th><span className="th-plain">Cohorte</span></th>
                      <th className="num"><span className="th-plain">Usuarios</span></th>
                      {OFFSETS.map((n) => <th key={n} className="num"><span className="th-plain">Día {n}</span></th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.cohort}>
                        <td>{formatBucket(row.cohort, filters.g)}</td>
                        <td className="num mono">{formatNumber(row.size)}</td>
                        {OFFSETS.map((n) => {
                          const v = model.cell(row, n)
                          const t = v == null ? 0 : (v / model.max) * 0.9
                          return (
                            <td key={n} className="num">
                              {v == null ? <span className="muted">–</span> : (
                                <span className="rcell" style={{ background: heatColor(t), color: t > 0.55 ? '#1a0b06' : '#e8ecf4' }}
                                  title={`${row[`r${n}`]} de ${row[`e${n}`]} usuarios`}>{formatPct(v * 100, 0)}</span>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                    <tr className="total">
                      <td>Promedio ponderado</td><td />
                      {model.total.map((v, i) => <td key={i} className="num mono">{v == null ? '–' : formatPct(v * 100, 1)}</td>)}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
    </Card>
  )
}

/* ───────── Comparar segmentos (A/B) ───────── */
const DIMS = [
  { id: 'tenant', label: 'Cliente' },
  { id: 'system', label: 'Sistema' },
  { id: 'flag', label: 'Flag / premio' },
]

export function defaultCompareConfig() { return { dim: 'tenant', a: '', b: '' } }

export function CompareWidget({ title, filters, a, options, config, onConfig, className }) {
  const [local, setLocal] = useState(defaultCompareConfig)
  const cfg = config ?? local
  const setCfg = (patch) => (onConfig ?? setLocal)({ ...cfg, ...patch })

  const segOptions = useMemo(() => {
    if (cfg.dim === 'tenant') return (options?.tenants ?? []).map((o) => ({ value: o.value, label: o.label }))
    if (cfg.dim === 'system') return (options?.systems ?? []).map((o) => ({ value: o.value, label: o.label }))
    const flags = [...new Set((a.data?.flags ?? []).map((f) => f.flag))]
    return flags.map((f) => ({ value: f, label: f }))
  }, [cfg.dim, options, a.data])

  // Si la selección no es válida para la dimensión actual, usa los dos primeros valores.
  const valid = (v) => segOptions.some((o) => o.value === v)
  const A = valid(cfg.a) ? cfg.a : segOptions[0]?.value
  const B = valid(cfg.b) && cfg.b !== A ? cfg.b : segOptions.find((o) => o.value !== A)?.value

  // En el constructor de reportes, guarda en el reporte la selección efectiva (para exportar)
  useEffect(() => {
    if (onConfig && A && B && (cfg.a !== A || cfg.b !== B)) onConfig({ ...cfg, a: A, b: B })
  }, [A, B]) // eslint-disable-line react-hooks/exhaustive-deps

  const key = JSON.stringify([filters.from, filters.to, filters.tenants, filters.systems, cfg.dim, A, B])
  const r = useAsync(() => fetchCompare(filters, { dim: cfg.dim, a: A, b: B }), `cmp|${key}`)

  const select = (label, value, onChange, opts) => (
    <label className="sel">
      <span>{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )

  const d = r.data
  return (
    <Card title={title} subtitle="Compara dos segmentos en el rango y filtros activos" className={className} busy={r.status === 'loading' && r.data}
      actions={
        <div className="cmp-controls">
          {select('Comparar por', cfg.dim, (dim) => setCfg({ dim, a: '', b: '' }), DIMS.map((x) => ({ value: x.id, label: x.label })))}
          {select('A', A, (v) => setCfg({ a: v, b: B }), segOptions)}
          {select('B', B, (v) => setCfg({ a: A, b: v }), segOptions)}
        </div>
      }>
      {segOptions.length < 2 ? <EmptyState title="Se necesitan al menos 2 valores para comparar" hint="Cambia la dimensión o amplía el rango de fechas." />
        : !r.data && r.status === 'error' ? <ErrorState error={r.error} onRetry={r.reload} />
          : !d ? <Skeleton h={200} /> : <CompareResult d={d} />}
    </Card>
  )
}

export function CompareResult({ d }) {
  const { A, B, test } = d
  const perUser = (s) => (s.users ? s.events / s.users : 0)
  const d1 = (s) => (s.d1Eligible ? s.d1Returned / s.d1Eligible : null)
  const diff = (x, y) => (y ? `${x >= y ? '+' : ''}${(((x - y) / y) * 100).toFixed(1)}%` : '–')
  const hasCost = A.cost != null || B.cost != null
  const rows = [
    ['Usuarios únicos', formatNumber(A.users), formatNumber(B.users), diff(A.users, B.users)],
    ['Eventos', formatNumber(A.events), formatNumber(B.events), diff(A.events, B.events)],
    ['Eventos por usuario', perUser(A).toFixed(2), perUser(B).toFixed(2), diff(perUser(A), perUser(B))],
    ...(hasCost ? [['Costo de premios', soles(A.cost ?? 0), soles(B.cost ?? 0), diff(A.cost ?? 0, B.cost ?? 0)]] : []),
    ['Retención día 1', d1(A) == null ? '–' : `${formatPct(d1(A) * 100)} (${A.d1Returned}/${A.d1Eligible})`,
      d1(B) == null ? '–' : `${formatPct(d1(B) * 100)} (${B.d1Returned}/${B.d1Eligible})`, d1(A) != null && d1(B) != null ? diff(d1(A), d1(B)) : '–'],
  ]
  let verdict = 'No hay suficientes usuarios nuevos para comparar la retención a 1 día.'
  let tone = 'flat'
  if (test) {
    const p = test.p < 0.001 ? '< 0,001' : test.p.toFixed(3).replace('.', ',')
    if (test.significant) {
      const win = test.p1 > test.p2 ? A.label : B.label
      verdict = `Retención día 1: la diferencia es estadísticamente significativa (p = ${p}). Mejor: ${win}.`
      tone = 'up'
    } else {
      verdict = `Retención día 1: diferencia no concluyente (p = ${p}). No hay evidencia suficiente para preferir uno.`
    }
    if (test.small) verdict += ' Muestra pequeña (menos de 30 usuarios en algún grupo): tómalo con cautela.'
  }
  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th><span className="th-plain">Métrica</span></th><th className="num"><span className="th-plain">A · {A.label}</span></th><th className="num"><span className="th-plain">B · {B.label}</span></th><th className="num"><span className="th-plain">A vs B</span></th></tr>
          </thead>
          <tbody>
            {rows.map((r) => <tr key={r[0]}><td>{r[0]}</td><td className="num mono">{r[1]}</td><td className="num mono">{r[2]}</td><td className="num mono">{r[3]}</td></tr>)}
          </tbody>
        </table>
      </div>
      <p className={`verdict ${tone}`}>{verdict}</p>
    </>
  )
}
