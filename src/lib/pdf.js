// Reporte PDF: resumen ejecutivo con cifras, promedios y gráficos dibujados en el propio PDF (vectoriales,
// sobre blanco). No depende de lo que haya en pantalla y no lista eventos uno por uno (eso es el CSV).
import logoHead from '../assets/logo-cabeza.png'
import {
  antennaName, CODE_LABEL, destinationName, dur, EXIT_LABEL, FAULT_LABEL, fillBuckets, ORDER_LABELS,
  REPAIR_LABELS, ROLE_LABEL, SERIES, SHIFT_LABELS, SYSTEM_PROFILES,
} from '../components/SystemPanels'
import { profileOf } from '../config/systems'
import { DEFAULT_TITLES, deltaText, gatherExtras, sectionFor } from './export'
import { DAYS, formatBucket, formatCompact, formatNumber, formatPct } from './format'
import { fetchOverview, fetchSystemPanel } from './queries'
import { isDemo } from './supabase'

const COLOR = {
  purple: [131, 43, 209], lime: [95, 174, 0], ink: [26, 16, 40], gray: [112, 104, 128],
  light: [246, 243, 250], line: [228, 222, 238], good: [22, 130, 80], bad: [196, 40, 70],
}
const MARGIN = 36
const OFFSETS = [1, 3, 7, 14, 30]
const PER = { day: 'día', week: 'semana', month: 'mes' }

// Las fuentes estándar del PDF no tienen todos los caracteres que usa la app
const clean = (s) => String(s ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/≤/g, 'hasta ').replace(/→/g, 'a').replace(/…/g, '...').replace(/—|–/g, '-')
const soles = (n) => `S/ ${formatNumber(Math.round(n))}`
const decimal = (n) => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format(n)
const share = (part, whole) => (whole ? (part / whole) * 100 : 0)
const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0)
const mean = (rows, key) => (rows.length ? sum(rows, key) / rows.length : 0)
const maxBy = (rows, key) => rows.reduce((best, r) => (!best || r[key] > best[key] ? r : best), null)
const completeOr = (rows) => (rows.some((r) => r.complete) ? rows.filter((r) => r.complete) : rows)
const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`
const KPI_FMT = { money: soles, dur, ratio: decimal, pct: (n) => formatPct(n, 1) }

function niceMax(v) {
  if (v <= 4) return 4
  const step = 10 ** Math.floor(Math.log10(v))
  return [1, 2, 2.4, 3, 4, 6, 8, 10].map((m) => m * step).find((m) => m >= v)
}

/** Variación contra el periodo anterior como nota de una tarjeta. */
function change(cur, prev) {
  const t = deltaText(cur, prev)
  if (t === '-') return { note: 'sin periodo anterior' }
  if (t === 'nuevo') return { note: 'sin datos en el periodo anterior' }
  if (t === '+0.0%') return { note: 'igual que el periodo anterior' }
  return { note: `${t} vs. periodo anterior`, tone: t.startsWith('-') ? 'bad' : 'good' }
}

/** Pequeña capa sobre jsPDF: cursor vertical, saltos de página y las piezas del reporte. */
function createCanvas(doc) {
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const width = W - MARGIN * 2
  const c = { doc, W, H, width, y: MARGIN }

  c.text = (s, x, y, { size = 8, bold = false, color = COLOR.ink, align = 'left', max } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(...color)
    let out = clean(s)
    if (max) {
      const lines = doc.splitTextToSize(out, max)
      if (lines.length > 1) out = `${lines[0].slice(0, -2)}...`
    }
    doc.text(out, x, y, { align })
  }
  c.ensure = (h) => {
    if (c.y + h <= H - 46) return
    doc.addPage()
    c.y = MARGIN + 6
  }
  c.heading = (title, room = 90, note) => {
    c.ensure(room + 26)
    doc.setFillColor(...COLOR.purple).rect(MARGIN, c.y + 1, 3, 11, 'F')
    c.text(title, MARGIN + 9, c.y + 10.5, { size: 11.5, bold: true })
    if (note) c.text(note, MARGIN + width, c.y + 10.5, { size: 7.5, color: COLOR.gray, align: 'right' })
    c.y += 22
  }

  /** Tarjetas de cifras: { label, value, note?, tone? } */
  c.tiles = (list, cols = 4) => {
    const gap = 7
    const w = (width - gap * (cols - 1)) / cols
    const h = 50
    for (let i = 0; i < list.length; i += cols) {
      c.ensure(h + gap)
      list.slice(i, i + cols).forEach((t, j) => {
        const x = MARGIN + j * (w + gap)
        doc.setFillColor(...COLOR.light).roundedRect(x, c.y, w, h, 4, 4, 'F')
        c.text(t.label.toUpperCase(), x + 8, c.y + 12, { size: 6.5, color: COLOR.gray, max: w - 14 })
        let size = 17
        doc.setFont('helvetica', 'bold').setFontSize(size)
        while (size > 9 && doc.getTextWidth(clean(t.value)) > w - 16) doc.setFontSize(--size)
        c.text(t.value, x + 8, c.y + 31, { size, bold: true })
        if (t.note) c.text(t.note, x + 8, c.y + 43, { size: 6.5, color: COLOR[t.tone] ?? COLOR.gray, max: w - 14 })
      })
      c.y += h + gap
    }
    c.y += 5
  }

  /**
   * Columnas y líneas sobre un mismo eje. `bars` se apilan; `averages` son líneas punteadas.
   * Cada serie: { name, color, values }.
   */
  c.chart = ({ x = MARGIN, y = c.y, w = width, h = 130, labels, bars = [], lines = [], averages = [], legend = true, maxLabels = 9 }) => {
    const top = y + (legend ? 16 : 4)
    const left = x + 30
    const plotW = w - 30
    const plotH = h - (top - y) - 12
    const totals = labels.map((_, i) => bars.reduce((s, b) => s + b.values[i], 0))
    const max = niceMax(Math.max(0, ...totals, ...lines.flatMap((l) => l.values)))
    const py = (v) => top + plotH - (v / max) * plotH
    const slot = plotW / Math.max(1, labels.length)

    if (legend) {
      let lx = left
      const items = [...bars, ...lines, ...averages.filter((a) => a.value > 0).map((a) => ({ name: a.label, color: a.color, dashed: true }))]
      for (const s of items) {
        doc.setFillColor(...s.color)
        if (s.dashed) {
          doc.setDrawColor(...s.color).setLineWidth(0.9).setLineDashPattern([2, 2], 0).line(lx, y + 6, lx + 10, y + 6)
          doc.setLineDashPattern([], 0)
        } else doc.rect(lx + 2, y + 3, 6, 6, 'F')
        c.text(s.name, lx + 13, y + 8.5, { size: 7, color: COLOR.gray })
        lx += 24 + doc.getTextWidth(clean(s.name))
      }
    }
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i
      doc.setDrawColor(...COLOR.line).setLineWidth(0.5).line(left, py(v), left + plotW, py(v))
      c.text(formatCompact(v), left - 4, py(v) + 2.3, { size: 6.5, color: COLOR.gray, align: 'right' })
    }
    labels.forEach((label, i) => {
      let base = 0
      for (const b of bars) {
        const v = b.values[i]
        if (v > 0) doc.setFillColor(...b.color).rect(left + i * slot + slot * 0.14, py(base + v), slot * 0.72, (v / max) * plotH, 'F')
        base += v
      }
      const every = Math.ceil(labels.length / maxLabels)
      if (i % every === 0) c.text(label, left + i * slot + slot / 2, top + plotH + 9, { size: 6.5, color: COLOR.gray, align: 'center' })
    })
    for (const l of lines) {
      doc.setDrawColor(...l.color).setLineWidth(1.3)
      for (let i = 1; i < l.values.length; i++) {
        doc.line(left + (i - 0.5) * slot, py(l.values[i - 1]), left + (i + 0.5) * slot, py(l.values[i]))
      }
      if (l.values.length === 1) doc.setFillColor(...l.color).circle(left + slot / 2, py(l.values[0]), 2, 'F')
    }
    for (const a of averages) {
      if (!(a.value > 0)) continue
      doc.setDrawColor(...a.color).setLineWidth(0.9).setLineDashPattern([3, 2], 0).line(left, py(a.value), left + plotW, py(a.value))
      doc.setLineDashPattern([], 0)
    }
    return h
  }

  /** Bloques de barras horizontales en dos columnas: { title, rows: [{label, value, right}], color? } */
  c.blocks = (list) => {
    const gap = 18
    const w = (width - gap) / 2
    const rowH = (b) => (b.plain ? 14 : 17)
    const heightOf = (b) => 18 + Math.max(1, b.rows.length) * rowH(b)
    for (let i = 0; i < list.length; i += 2) {
      const pair = list.slice(i, i + 2)
      const h = Math.max(...pair.map(heightOf))
      c.ensure(h + 10)
      pair.forEach((b, j) => {
        const x = MARGIN + j * (w + gap)
        c.text(b.title, x, c.y + 9, { size: 9, bold: true, max: w })
        const max = Math.max(1, ...b.rows.map((r) => r.value))
        if (!b.rows.length) c.text('Sin datos en el periodo', x, c.y + 26, { size: 7.5, color: COLOR.gray })
        b.rows.forEach((r, k) => {
          const y = c.y + 18 + k * rowH(b)
          c.text(r.right, x + w, y + 7, { size: 7.5, bold: true, align: 'right' })
          c.text(r.label, x, y + 7, { size: 7.5, max: w - doc.getTextWidth(clean(r.right)) - 12 })
          if (b.plain) {
            doc.setDrawColor(...COLOR.line).setLineWidth(0.5).line(x, y + 10, x + w, y + 10)
            return
          }
          doc.setFillColor(...COLOR.light).rect(x, y + 9.5, w, 3.5, 'F')
          if (r.value > 0) doc.setFillColor(...(b.color ?? COLOR.purple)).rect(x, y + 9.5, (r.value / max) * w, 3.5, 'F')
        })
      })
      c.y += h + 10
    }
  }
  return c
}

/* ───────── Desgloses propios de cada sistema ───────── */
const counted = (rows, label, value, total) => rows.map((r) => ({
  label: label(r), value: value(r), right: `${formatNumber(value(r))} (${formatPct(share(value(r), total), 0)})`,
}))
const histogram = (title, rows) => {
  const total = sum(rows, 'value')
  // Los rangos vacíos del final solo ocupan sitio
  const used = rows.slice(0, rows.findLastIndex((r) => r.value > 0) + 1)
  return { title, color: COLOR.lime, rows: counted(used, (r) => r.label, (r) => r.value, total) }
}

const BREAKDOWNS = {
  ruleta: (d) => [
    {
      title: 'Premios entregados',
      rows: [...d.prizes].sort((a, b) => a.prize - b.prize).map((r) => ({ label: soles(r.prize), value: r.spins, right: `${formatNumber(r.spins)} giros · ${soles(r.cost)}` })),
    },
    histogram('Giros por jugador', [1, 2, 3, 4].map((n) => ({
      label: n === 4 ? '4 o más' : n === 1 ? '1 giro' : `${n} giros`, value: d.per_player.find((r) => r.spins === n)?.players ?? 0,
    }))),
  ],
  racha: (d) => [
    {
      title: 'Embudo de la racha (% del día 1)',
      rows: counted(d.days, (r) => `Día ${r.day}`, (r) => r.players, d.days[0]?.players || Math.max(1, ...d.days.map((r) => r.players))),
    },
    {
      title: 'Premios por día de racha', color: COLOR.lime,
      rows: d.days.map((r) => ({ label: `Día ${r.day}${r.cars ? ` · ${formatNumber(r.cars)} autos` : ''}`, value: r.cost, right: soles(r.cost) })),
    },
  ],
  trabajo: (d) => [
    { title: 'Reparaciones por falla', rows: d.faults.map((f) => ({ label: `${FAULT_LABEL[f.falla] ?? f.falla} · promedio ${dur(f.avg_s)}`, value: f.repairs, right: formatNumber(f.repairs) })) },
    { title: 'Antenas más reparadas', rows: d.antennas.slice(0, 8).map((a) => ({ label: antennaName(a.antena), value: a.electrical + a.panels, right: formatNumber(a.electrical + a.panels) })) },
    histogram('Reparaciones por turno', [0, 1, 2, 3].map((n) => ({
      label: n === 3 ? '3 o más' : n === 0 ? 'Ninguna' : String(n), value: d.rep_per_shift.find((r) => r.reps === n)?.shifts ?? 0,
    }))),
    { title: 'Cómo terminan los turnos', rows: counted(d.exits, (x) => EXIT_LABEL[x.motivo] ?? x.motivo, (x) => x.shifts, sum(d.exits, 'shifts')) },
    histogram('Tiempo de reparación', fillBuckets(d.repair_dur, REPAIR_LABELS)),
    histogram('Duración de los turnos', fillBuckets(d.shift_dur, SHIFT_LABELS)),
  ],
  popeyes_trabajo: (d) => [
    ...d.roles.map((r) => {
      const name = ROLE_LABEL[r.rol] ?? r.rol
      return {
        title: name, plain: true,
        rows: [
          { label: 'Trabajadores', right: formatNumber(r.workers) },
          { label: 'Turnos', right: formatNumber(r.shifts) },
          { label: r.rol === 'repartidor' ? 'Entregas' : 'Pedidos', right: formatNumber(r.orders) },
          { label: 'Duración promedio del turno', right: r.finished ? dur(r.avg_shift_s) : '-' },
          { label: 'Premios', right: soles(r.cost) },
        ],
      }
    }),
    { title: 'Combos más pedidos', rows: d.combos.slice(0, 8).map((x) => ({ label: x.combo, value: x.orders, right: formatNumber(x.orders) })) },
    { title: 'Destinos del reparto', rows: d.destinations.slice(0, 8).map((x) => ({ label: destinationName(x.destino), value: x.deliveries, right: formatNumber(x.deliveries) })) },
    ...(d.stores.length > 1 ? [{ title: 'Pedidos por tienda', rows: d.stores.slice(0, 8).map((t) => ({ label: t.tienda, value: t.cook_orders + t.deliveries, right: formatNumber(t.cook_orders + t.deliveries) })) }] : []),
    histogram('Pedidos por turno', ORDER_LABELS.map((label, n) => ({ label, value: d.orders_per_shift.find((r) => r.orders === n)?.shifts ?? 0 }))),
    histogram('Duración de los turnos', fillBuckets(d.shift_dur, SHIFT_LABELS)),
    histogram('Rutas del repartidor', [['completed', 'Completada'], ['incomplete', 'Sin completar']].map(([id, label]) => ({
      label, value: d.route_status.find((x) => x.status === id)?.shifts ?? 0,
    }))),
  ],
  popeyes_codigos: (d) => [
    histogram('Tipo de código', [{ label: CODE_LABEL.web, value: d.kpis.web }, { label: CODE_LABEL.salon, value: d.kpis.salon }]),
    {
      title: 'Del minijuego al código',
      rows: d.kpis.played ? counted([{ l: 'Jugaron', v: d.kpis.played }, { l: 'Con código', v: d.kpis.converted }], (r) => r.l, (r) => r.v, d.kpis.played) : [],
    },
  ],
}

/* ───────── Reporte ───────── */
const dataUrl = async (url) => {
  const blob = await (await fetch(url)).blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

async function header(c, { title, filters, labels }) {
  const { doc, W } = c
  doc.setFillColor(...COLOR.purple).rect(0, 0, W, 92, 'F')
  doc.setFillColor(139, 251, 2).rect(0, 92, W, 3, 'F')
  const logo = await dataUrl(logoHead).catch(() => null)
  if (logo) doc.addImage(logo, 'PNG', W - MARGIN - 66, 17, 66, 60)
  c.text('MR. ESMITH ANALYTICS', MARGIN, 27, { size: 8, bold: true, color: [139, 251, 2] })
  c.text(title, MARGIN, 50, { size: 19, bold: true, color: [255, 255, 255], max: W - 160 })
  const days = Math.round((Date.parse(filters.to) - Date.parse(filters.from)) / 86400000) + 1
  c.text(`${longDate(filters.from)} al ${longDate(filters.to)} (${days} día${days === 1 ? '' : 's'})`, MARGIN, 67, { size: 9.5, color: [255, 255, 255] })
  const names = (ids, map) => (ids.length ? ids.map((id) => map[id] ?? id).join(', ') : 'todos')
  c.text(`Clientes: ${names(filters.tenants, labels.tenants)}  |  Sistemas: ${names(filters.systems, labels.systems)}`, MARGIN, 80, { size: 7.5, color: [254, 250, 225], max: W - 160 })
  c.y = 110
}

export async function buildReportPdf({ title, items, data, filters, labels }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const c = createCanvas(doc)

  // El detalle evento por evento no va en el PDF
  const wanted = items.filter((i) => i.type !== 'table')
  const has = (type) => wanted.some((i) => i.type === type)
  const profile = filters.systems.length === 1 ? profileOf(filters.systems[0], isDemo) : null
  const daily = filters.g === 'day' ? data : await fetchOverview({ ...filters, g: 'day' })
  let sys = null
  let sysDaily = null
  let sysError = ''
  if (profile) {
    try {
      sys = await fetchSystemPanel(filters, profile)
      sysDaily = filters.g === 'day' ? sys : await fetchSystemPanel({ ...filters, g: 'day' }, profile)
    } catch (e) { sys = null; sysError = e.message }
  }
  // La retención se muestra resumida, así que se pide aunque el reporte solo tenga los indicadores
  const extras = await gatherExtras(has('kpis') && !has('retention') ? [...wanted, { type: 'retention' }] : wanted, filters)
  const retention = OFFSETS.map((n) => {
    const eligible = sum(extras.retention ?? [], `e${n}`)
    return { n, eligible, value: eligible ? share(sum(extras.retention, `r${n}`), eligible) : null }
  })

  await header(c, { title, filters, labels })
  if (sysError) {
    c.text(`No se incluyó el detalle del sistema: ${sysError}`, MARGIN, c.y, { size: 8, color: COLOR.bad, max: c.width })
    c.y += 14
  }
  if (!data.kpis.current.events) {
    c.text('No hay eventos en el periodo y filtros elegidos.', MARGIN, c.y + 14, { size: 11 })
    return doc
  }

  const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, events: sum(data.heatmap.filter((r) => r.hour === hour), 'events') }))
  const byDay = DAYS.map((name, dow) => ({ name, events: sum(data.heatmap.filter((r) => r.dow === dow), 'events') }))
  const peakHour = maxBy(byHour, 'events')
  const peakDay = maxBy(byDay, 'events')

  const averageTiles = () => {
    const first = sys
      ? (() => {
        const cfg = SERIES[profile]
        const rows = completeOr(sysDaily.current.series)
        const best = maxBy(sysDaily.current.series, cfg.area.key)
        const second = cfg.line.key === 'players' ? 'Jugadores' : cfg.line.name
        return [
          { label: `${cfg.area.name} por día`, value: decimal(mean(rows, cfg.area.key)), note: `promedio de ${rows.length} días` },
          { label: `${second} por día`, value: decimal(mean(rows, cfg.line.key)), note: 'promedio' },
          { label: 'Mejor día', value: best ? formatBucket(best.bucket, 'day') : '-', note: best ? `${formatNumber(best[cfg.area.key])} ${cfg.area.name.toLowerCase()}` : '' },
        ]
      })()
      : (() => {
        const rows = completeOr(daily.series)
        const best = maxBy(daily.series, 'events')
        return [
          { label: 'Eventos por día', value: decimal(mean(rows, 'events')), note: `promedio de ${rows.length} días` },
          { label: 'Usuarios por día', value: decimal(mean(rows, 'users')), note: 'promedio' },
          { label: 'Mejor día', value: best ? formatBucket(best.bucket, 'day') : '-', note: best ? `${formatNumber(best.events)} eventos` : '' },
        ]
      })()
    const cur = data.kpis.current
    const nu = sum(data.newReturning, 'newUsers')
    const ru = sum(data.newReturning, 'returningUsers')
    return [
      ...first,
      { label: 'Eventos por usuario', value: decimal(cur.users ? cur.events / cur.users : 0), note: 'en todo el periodo' },
      { label: 'Hora pico', value: peakHour ? hourLabel(peakHour.hour) : '-', note: 'hora de Perú' },
      { label: 'Día de la semana', value: peakDay ? peakDay.name : '-', note: 'el de más actividad' },
      { label: 'Recurrentes', value: formatPct(share(ru, nu + ru), 0), note: `de los activos de cada ${PER[filters.g]}` },
      has('retention')
        ? { label: 'Sesiones por usuario', value: decimal(cur.users ? cur.sessions / cur.users : 0), note: 'en todo el periodo' }
        : { label: 'Retención día 1', value: retention[0].value == null ? '-' : formatPct(retention[0].value, 1), note: `${formatNumber(retention[0].eligible)} usuarios medibles` },
    ]
  }

  let breakdownsDone = false
  const breakdowns = () => {
    if (!sys || breakdownsDone) return
    breakdownsDone = true
    c.heading('Detalle del sistema', 110)
    c.blocks(BREAKDOWNS[profile](sys.current))
  }

  // Los rankings van de a dos por fila: se acumulan hasta la siguiente sección de ancho completo
  let pending = []
  const flush = () => {
    if (!pending.length) return
    c.heading('Distribución', 110)
    c.blocks(pending)
    pending = []
  }

  for (const it of wanted) {
    const name = it.title || DEFAULT_TITLES[it.type]
    if (sys && ['tenants', 'systems', 'flags'].includes(it.type)) continue // con un solo sistema no aportan
    if (it.type === 'tenants') {
      if (data.byTenant.length > 1) pending.push({ title: name, rows: counted(data.byTenant.slice(0, 8), (r) => r.label, (r) => r.events, sum(data.byTenant, 'events')) })
      continue
    }
    if (it.type === 'systems') {
      pending.push({ title: name, color: COLOR.lime, rows: counted(data.bySystem.slice(0, 8), (r) => r.label, (r) => r.events, sum(data.bySystem, 'events')) })
      continue
    }
    if (it.type === 'flags') {
      pending.push({ title: name, rows: data.flags.slice(0, 8).map((r) => ({ label: `${r.flag} · ${r.systemLabel}`, value: r.events, right: formatNumber(r.events) })) })
      continue
    }
    flush()

    if (it.type === 'kpis') {
      c.heading(name, 180)
      if (sys) {
        c.tiles(SYSTEM_PROFILES[profile].kpis.map((k) => {
          const fmt = KPI_FMT[k.fmt] ?? formatNumber
          const value = k.value(sys.current.kpis)
          return { label: k.label, value: fmt(value), ...change(value, k.value(sys.previous.kpis)) }
        }))
      } else {
        const { current, previous } = data.kpis
        const tile = (label, key) => ({ label, value: formatNumber(current[key]), ...change(current[key], previous[key]) })
        c.tiles([
          tile('Eventos totales', 'events'), tile('Usuarios únicos', 'users'), tile('Sesiones', 'sessions'),
          data.cost.hasData
            ? { label: 'Costo en premios', value: soles(data.cost.total), note: `${formatNumber(data.cost.spins)} premios entregados` }
            : tile('Flags activos', 'flags'),
        ])
      }
      c.heading('Promedios y récords', 120)
      c.tiles(averageTiles())
      if (!has('timeseries')) breakdowns()
    }

    if (it.type === 'timeseries') {
      const source = sys ? sys.current.series : data.series
      const cfg = sys ? SERIES[profile] : { area: { key: 'events', name: 'Eventos' }, line: { key: 'users', name: 'Usuarios únicos' } }
      const rows = completeOr(source)
      c.heading(sys && name === DEFAULT_TITLES.timeseries ? SERIES[profile].title : name, 160, `Promedios por ${PER[filters.g]}, sin periodos incompletos`)
      c.ensure(160)
      c.y += c.chart({
        h: 140,
        labels: source.map((r) => formatBucket(r.bucket, filters.g)),
        bars: [{ name: cfg.area.name, color: COLOR.lime, values: source.map((r) => r[cfg.area.key]) }],
        lines: [{ name: cfg.line.name, color: COLOR.purple, values: source.map((r) => r[cfg.line.key]) }],
        averages: [
          { label: `Promedio ${decimal(mean(rows, cfg.area.key))}`, color: COLOR.ink, value: mean(rows, cfg.area.key) },
          { label: `Promedio ${decimal(mean(rows, cfg.line.key))}`, color: COLOR.purple, value: mean(rows, cfg.line.key) },
        ],
      }) + 8
      for (const n of extras.notes.slice(0, 6)) {
        c.ensure(12)
        c.text(`${n.n}. ${longDate(n.date)}: ${n.text}`, MARGIN, c.y + 7, { size: 7.5, color: COLOR.gray, max: c.width })
        c.y += 11
      }
      c.y += 6
      breakdowns()
    }

    if (it.type === 'newreturning') {
      c.heading(name, 130)
      c.y += c.chart({
        h: 110,
        labels: data.newReturning.map((r) => formatBucket(r.bucket, filters.g)),
        bars: [
          { name: 'Recurrentes', color: COLOR.purple, values: data.newReturning.map((r) => r.returningUsers) },
          { name: 'Nuevos', color: COLOR.lime, values: data.newReturning.map((r) => r.newUsers) },
        ],
      }) + 14
    }

    if (it.type === 'cost' && data.cost.hasData) {
      const cost = data.cost
      c.heading(name, 185)
      c.tiles([
        { label: 'Costo total', value: soles(cost.total) },
        { label: 'Premio promedio', value: soles(cost.avgPerSpin), note: `${formatNumber(cost.spins)} premios` },
        { label: 'Promedio diario', value: soles(cost.dailyAvg) },
        { label: 'Proyección mensual', value: soles(cost.projection), note: `ritmo diario x ${cost.daysInMonth} días` },
      ])
      c.ensure(110)
      c.y += c.chart({
        h: 90, legend: false,
        labels: cost.series.map((r) => formatBucket(r.bucket, filters.g)),
        bars: [{ name: 'Costo', color: COLOR.purple, values: cost.series.map((r) => r.cost) }],
      }) + 10
      if (cost.byTenant.length > 1) {
        pending.push({ title: 'Costo por cliente', rows: cost.byTenant.slice(0, 8).map((t) => ({ label: t.label, value: t.cost, right: soles(t.cost) })) })
      }
    }

    if (it.type === 'heatmap') {
      c.heading(name, 120, 'Eventos acumulados del periodo, hora de Perú')
      c.ensure(120)
      const w = (c.width - 18) / 2
      c.chart({ w, h: 92, legend: false, maxLabels: 8, labels: byHour.map((r) => `${r.hour}h`), bars: [{ name: 'Eventos', color: COLOR.purple, values: byHour.map((r) => r.events) }] })
      c.chart({ x: MARGIN + w + 18, w, h: 92, legend: false, labels: DAYS, bars: [{ name: 'Eventos', color: COLOR.lime, values: byDay.map((r) => r.events) }] })
      c.y += 104
    }

    if (it.type === 'retention') {
      c.heading(name, 57, 'Promedio ponderado de todas las cohortes del periodo')
      c.tiles(retention.map((r) => ({
        label: `Día ${r.n}`, value: r.value == null ? '-' : formatPct(r.value, 1),
        note: r.value == null ? 'aún no se puede medir' : `de ${formatNumber(r.eligible)} usuarios`,
      })), 5)
    }

    if (it.type === 'compare') {
      const s = sectionFor({ ...it, title: name }, data, extras, filters.g)
      c.heading(name, 120)
      autoTable(doc, {
        startY: c.y,
        head: [s.head.map(clean)],
        body: s.body.map((r) => r.map((v) => clean(typeof v === 'number' ? formatNumber(v) : v))),
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: COLOR.purple, textColor: 255 },
        alternateRowStyles: { fillColor: COLOR.light },
        margin: { left: MARGIN, right: MARGIN },
      })
      c.y = doc.lastAutoTable.finalY + 16
    }
  }
  flush()
  // Quien armó un reporte con la tabla de eventos debe saber dónde quedó
  if (items.length > wanted.length) {
    c.ensure(14)
    c.text('La lista de eventos no va en el PDF: descárgala con "Exportar CSV".', MARGIN, c.y + 8, { size: 7.5, color: COLOR.gray })
  }

  const pages = doc.getNumberOfPages()
  const generated = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    c.text(`Mr. Esmith Analytics · generado el ${generated}${isDemo ? ' · DATOS DE DEMOSTRACIÓN' : ''}`, MARGIN, c.H - 22, { size: 7, color: COLOR.gray })
    c.text(`${i} / ${pages}`, c.W - MARGIN, c.H - 22, { size: 7, color: COLOR.gray, align: 'right' })
  }
  return doc
}

export async function exportReportPdf(args) {
  const doc = await buildReportPdf(args)
  doc.save(`reporte_${args.filters.from}_${args.filters.to}.pdf`)
}
