// Capa de consultas. Misma interfaz para Supabase (RPC) y para el modo demo.
import { supabase, isDemo } from './supabase'
import { demoBackend } from './demo'
import { addDays, bucketOf, bucketsBetween, isCompleteBucket, previousRange, todayLima, diffDays } from './dates'
import { registerKeys } from './theme'
import { SYSTEMS, TENANT_LABELS, systemLabel, tenantLabel } from '../config/systems'
import { sortByOrder } from './settings'
import { ALERTS } from '../config/alerts'
import { twoProportionTest } from './stats'

const orNull = (a) => (a && a.length ? a : null)
const base = (f) => ({ p_from: f.from, p_to: f.to, p_tenants: orNull(f.tenants), p_systems: orNull(f.systems) })
const num = (v) => Number(v ?? 0)
const day = (v) => String(v).slice(0, 10)

async function rpc(name, params) {
  const { data, error } = await supabase.rpc(name, params)
  if (error) throw new Error(`${name}: ${error.message}`)
  return data ?? []
}

const liveBackend = {
  async options() {
    const rows = await rpc('analytics_filter_options', {})
    return {
      tenants: rows.filter((r) => r.kind === 'tenant').map((r) => r.value),
      systems: rows.filter((r) => r.kind === 'system').map((r) => r.value),
    }
  },
  async kpis(f) {
    const [r] = await rpc('analytics_kpis', base(f))
    return r ?? {}
  },
  series: (f, g) => rpc('analytics_timeseries', { ...base(f), p_granularity: g }),
  breakdown: (f, dim) => rpc('analytics_breakdown', { ...base(f), p_dim: dim }),
  flags: (f, limit) => rpc('analytics_top_flags', { ...base(f), p_limit: limit }),
  heatmap: (f) => rpc('analytics_heatmap', base(f)),
  cost: (f, g) => rpc('analytics_cost', { ...base(f), p_granularity: g }),
  newReturning: (f, g) => rpc('analytics_new_returning', { ...base(f), p_granularity: g }),
  retention: (f, g) => rpc('analytics_retention', { ...base(f), p_granularity: g }),
  compare: (f, dim, segments) =>
    rpc('analytics_compare', {
      p_from: f.from, p_to: f.to, p_dim: dim, p_segments: segments,
      p_tenants: orNull(f.tenants), p_systems: orNull(f.systems),
    }),
  async events(f, { search, sort, dir, limit, offset }) {
    const rows = await rpc('analytics_events_page', {
      ...base(f), p_search: search || null, p_sort: sort, p_dir: dir, p_limit: limit, p_offset: offset,
    })
    return { rows, total: num(rows[0]?.total_count) }
  },
  async systemPanel(f, profile, g) {
    if (!PROFILES.includes(profile)) throw new Error(`Perfil de panel desconocido: ${profile}`)
    try {
      return await rpc(`analytics_panel_${profile}`, {
        p_from: f.from, p_to: f.to, p_tenants: orNull(f.tenants), p_granularity: g,
      })
    } catch (e) {
      if (/could not find the function|does not exist/i.test(e.message)) {
        const file = profile.startsWith('popeyes') ? '07_paneles_popeyes' : '06_paneles_sistema'
        throw new Error(`Falta aplicar sql/${file}.sql en Supabase para ver el panel de este sistema.`)
      }
      throw e
    }
  },
}

const PROFILES = ['ruleta', 'racha', 'trabajo', 'popeyes_trabajo', 'popeyes_codigos']
// Columnas numéricas de la serie temporal de cada panel (las que no lleguen se rellenan con 0)
const PANEL_SERIES = {
  ruleta: ['spins', 'players', 'cost'],
  racha: ['claims', 'cars', 'players', 'cost'],
  trabajo: ['shifts', 'repairs', 'players', 'cost'],
  popeyes_trabajo: ['cook_orders', 'deliveries', 'shifts', 'players', 'cost'],
  popeyes_codigos: ['codes', 'web', 'salon'],
}

const be = isDemo ? demoBackend : liveBackend

const normKpis = (r) => ({ events: num(r.events), users: num(r.users), sessions: num(r.sessions), flags: num(r.flags) })
const normSeries = (r) => ({
  bucket: day(r.bucket), events: num(r.events), users: num(r.users), sessions: num(r.sessions), flags: num(r.flags),
})

export async function fetchFilterOptions(settings) {
  const o = await be.options()
  // La base solo devuelve marcas y sistemas con filas; la configuración completa la lista
  // para que las tabs por marca existan aunque una tabla aún esté vacía.
  const uniq = (...lists) => [...new Set(lists.flat())]
  const tenants = uniq(o.tenants, isDemo ? [] : Object.keys(TENANT_LABELS))
  const systems = uniq(o.systems, isDemo ? [] : SYSTEMS.map((s) => s.id))
  registerKeys([...systems, ...tenants])
  // `hidden` solo quita la tab: sus datos siguen contando en el resumen y en los filtros
  return {
    tenants: sortByOrder(tenants, settings.order).map((v) => ({ value: v, label: tenantLabel(v, isDemo), hidden: !!settings.tenants[v]?.hidden })),
    systems: systems.map((v) => ({ value: v, label: systemLabel(v, isDemo), hidden: !!settings.systems[v]?.hidden })),
  }
}

/** Primer día con eventos para las marcas y sistemas elegidos (null si no hay ninguno). */
async function fetchFirstDay({ to, tenants, systems }) {
  const res = await be.events(
    { from: '2020-01-01', to, tenants, systems },
    { search: '', sort: 'ts', dir: 'asc', limit: 1, offset: 0 },
  )
  return res.rows[0] ? day(res.rows[0].day) : null
}

/** Los gráficos en el tiempo arrancan en el primer día con datos si el rango empieza antes. */
const chartStart = (first, f) => (first && first > f.from && first <= f.to ? first : f.from)

/** Todo lo que necesitan KPIs y gráficos, en paralelo. */
export async function fetchOverview(f) {
  const prev = previousRange(f)
  const prevF = { ...f, ...prev }
  const [cur, prv, series, prevSeries, bySystem, byTenant, flags, heat, costRows, nr, first] = await Promise.all([
    be.kpis(f),
    be.kpis(prevF),
    be.series(f, f.g),
    be.series(prevF, f.g),
    be.breakdown(f, 'system'),
    be.breakdown(f, 'tenant'),
    be.flags(f, 12),
    be.heatmap(f),
    be.cost(f, f.g),
    be.newReturning(f, f.g),
    fetchFirstDay(f),
  ])
  const byBucket = new Map(series.map((s) => [day(s.bucket), normSeries(s)]))
  const prevBucket = new Map(prevSeries.map((s) => [day(s.bucket), normSeries(s)]))
  const prevBuckets = bucketsBetween(prev.from, prev.to, f.g)
  const empty = (b) => ({ bucket: b, events: 0, users: 0, sessions: 0, flags: 0 })

  // El periodo anterior se alinea por posición sobre el rango completo, antes de recortar el inicio
  const start = chartStart(first, f)
  const startBucket = bucketOf(start, f.g)
  const firstBucket = first ? bucketOf(first, f.g) : null
  const merged = bucketsBetween(f.from, f.to, f.g)
    .map((b, i) => {
      const pb = prevBuckets[i]
      const hasPrev = pb != null && !(firstBucket && pb < firstBucket)
      return {
        ...(byBucket.get(b) ?? empty(b)),
        prevEvents: hasPrev ? (prevBucket.get(pb) ?? empty(pb)).events : null,
        complete: isCompleteBucket(b, f.g, start, f.to),
      }
    })
    .filter((s) => s.bucket >= startBucket)
  const buckets = merged.map((s) => s.bucket)

  // costo
  const costByBucket = new Map()
  const costByTenant = new Map()
  for (const r of costRows) {
    const b = day(r.bucket)
    costByBucket.set(b, (costByBucket.get(b) ?? 0) + num(r.cost))
    const t = costByTenant.get(r.tenant) ?? { key: r.tenant, label: tenantLabel(r.tenant, isDemo), cost: 0, events: 0 }
    t.cost += num(r.cost)
    t.events += num(r.events)
    costByTenant.set(r.tenant, t)
  }
  const total = [...costByTenant.values()].reduce((s, t) => s + t.cost, 0)
  const spins = [...costByTenant.values()].reduce((s, t) => s + t.events, 0)
  const days = diffDays(start, f.to) + 1
  const [y, m] = f.to.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()

  const nrMap = new Map(nr.map((r) => [day(r.bucket), r]))

  return {
    kpis: { current: normKpis(cur), previous: normKpis(prv), previousRange: prev },
    series: merged,
    bySystem: bySystem.map((r) => ({ key: r.key, label: systemLabel(r.key, isDemo), events: num(r.events), users: num(r.users) })),
    byTenant: byTenant.map((r) => ({ key: r.key, label: tenantLabel(r.key, isDemo), events: num(r.events), users: num(r.users) })),
    flags: flags.map((r) => ({
      system: r.system, systemLabel: systemLabel(r.system, isDemo), flag: r.flag, events: num(r.events), users: num(r.users),
    })),
    heatmap: heat.map((r) => ({ dow: num(r.dow), hour: num(r.hour), events: num(r.events) })),
    cost: {
      hasData: spins > 0,
      total, spins,
      avgPerSpin: spins ? total / spins : 0,
      dailyAvg: total / days,
      projection: (total / days) * daysInMonth,
      daysInMonth,
      series: buckets.map((b) => ({ bucket: b, cost: costByBucket.get(b) ?? 0 })),
      byTenant: [...costByTenant.values()].sort((a, b) => b.cost - a.cost),
    },
    newReturning: buckets.map((b) => ({
      bucket: b, newUsers: num(nrMap.get(b)?.new_users), returningUsers: num(nrMap.get(b)?.returning_users),
    })),
  }
}

/** Panel propio de un sistema (periodo actual y anterior, para ver la variación de cada KPI). */
export async function fetchSystemPanel(f, profile) {
  const prevF = { ...f, ...previousRange(f) }
  const [cur, prv, first] = await Promise.all([
    be.systemPanel(f, profile, f.g), be.systemPanel(prevF, profile, f.g), fetchFirstDay(f),
  ])
  return {
    profile, current: normPanel(profile, cur, f, first), previous: normPanel(profile, prv, prevF, first),
    range: { from: f.from, to: f.to, g: f.g },
  }
}

function normPanel(profile, raw, f, first) {
  const start = chartStart(first, f)
  const o = raw ?? {}
  const byBucket = new Map((o.series ?? []).map((r) => [day(r.bucket), r]))
  const keys = PANEL_SERIES[profile]
  return {
    ...o,
    kpis: Object.fromEntries(Object.entries(o.kpis ?? {}).map(([k, v]) => [k, num(v)])),
    chartFrom: start,
    series: bucketsBetween(start, f.to, f.g).map((b) => ({
      bucket: b, complete: isCompleteBucket(b, f.g, start, f.to),
      ...Object.fromEntries(keys.map((k) => [k, num(byBucket.get(b)?.[k])])),
    })),
  }
}

export async function fetchRetention(f) {
  const rows = await be.retention(f, f.g)
  return rows.map((r) => {
    const o = { cohort: day(r.cohort), size: num(r.size) }
    for (const n of [1, 3, 7, 14, 30]) { o[`e${n}`] = num(r[`e${n}`]); o[`r${n}`] = num(r[`r${n}`]) }
    return o
  })
}

/** Compara dos segmentos (cliente, sistema o flag) y calcula significancia de la retención a 1 día. */
export async function fetchCompare(f, { dim, a, b }) {
  if (!a || !b || a === b) return null
  const rows = await be.compare(f, dim, [a, b])
  const label = (seg) =>
    dim === 'tenant' ? tenantLabel(seg, isDemo) : dim === 'system' ? systemLabel(seg, isDemo) : seg
  const get = (seg) => {
    const r = rows.find((x) => x.segment === seg)
    return r && {
      segment: seg, label: label(seg), events: num(r.events), users: num(r.users),
      cost: r.cost == null ? null : num(r.cost), d1Eligible: num(r.d1_eligible), d1Returned: num(r.d1_returned),
    }
  }
  const A = get(a)
  const B = get(b)
  return {
    dim, A: A ?? { segment: a, label: label(a), events: 0, users: 0, cost: null, d1Eligible: 0, d1Returned: 0 },
    B: B ?? { segment: b, label: label(b), events: 0, users: 0, cost: null, d1Eligible: 0, d1Returned: 0 },
    test: A && B ? twoProportionTest(A.d1Returned, A.d1Eligible, B.d1Returned, B.d1Eligible) : null,
  }
}

export async function fetchEvents(f, { search = '', sort = 'ts', dir = 'desc', page = 0, pageSize = 25 } = {}) {
  const res = await be.events(f, { search, sort, dir, limit: pageSize, offset: page * pageSize })
  return { total: res.total, rows: res.rows.map(normEvent) }
}

const normEvent = (r) => ({
  id: r.id, system: r.system, systemLabel: systemLabel(r.system, isDemo),
  tenant: r.tenant, tenantLabel: tenantLabel(r.tenant, isDemo),
  ts: r.ts, day: r.day, user_id: r.user_id, flag: r.flag, event: r.event, value: r.value == null ? null : Number(r.value),
})

/** Descarga paginada de eventos crudos (para CSV), con tope de seguridad. */
export async function fetchAllEvents(f, { max = 50000, pageSize = 1000, onProgress } = {}) {
  const out = []
  let total = Infinity
  for (let page = 0; out.length < Math.min(total, max); page++) {
    const res = await fetchEvents(f, { page, pageSize, sort: 'ts', dir: 'desc' })
    total = res.total
    out.push(...res.rows)
    onProgress?.(out.length, Math.min(total, max))
    if (!res.rows.length) break
  }
  return { rows: out.slice(0, max), total, truncated: total > max }
}

/** Alertas globales (no dependen de los filtros): script mudo y caídas de ayer por cliente. */
export async function fetchAlerts() {
  const today = todayLima()
  const yesterday = addDays(today, -1)
  const baseFrom = addDays(yesterday, -ALERTS.baselineDays)
  const baseTo = addDays(yesterday, -1)
  const scope = { tenants: [], systems: [] }
  const [yBy, bBy, last] = await Promise.all([
    be.breakdown({ from: yesterday, to: yesterday, ...scope }, 'tenant'),
    be.breakdown({ from: baseFrom, to: baseTo, ...scope }, 'tenant'),
    be.events({ from: addDays(today, -30), to: today, ...scope }, { search: '', sort: 'ts', dir: 'desc', limit: 1, offset: 0 }),
  ])
  const out = []
  const lastTs = last.rows[0]?.ts
  if (!lastTs) {
    out.push({ id: 'stale', level: 'danger', text: 'No hay eventos en los últimos 30 días. Revisa que el script del juego esté enviando datos.' })
  } else {
    const hours = (Date.now() - new Date(lastTs).getTime()) / 3600000
    if (hours > ALERTS.staleHours) {
      out.push({ id: 'stale', level: 'danger', text: `Sin eventos desde hace ${Math.floor(hours)} h. Revisa que el script del juego siga enviando datos.` })
    }
  }
  const yMap = new Map(yBy.map((r) => [r.key, num(r.events)]))
  for (const r of bBy) {
    const avg = num(r.events) / ALERTS.baselineDays
    if (avg < ALERTS.minBaseline) continue
    const y = yMap.get(r.key) ?? 0
    const drop = (1 - y / avg) * 100
    if (drop >= ALERTS.dropPct) {
      out.push({
        id: `drop-${r.key}`, level: 'warn',
        text: `${tenantLabel(r.key, isDemo)}: ayer tuvo ${y.toLocaleString('es-PE')} eventos, ${Math.round(drop)}% menos que su promedio diario de los ${ALERTS.baselineDays} días previos (${Math.round(avg).toLocaleString('es-PE')}).`,
      })
    }
  }
  return out
}
