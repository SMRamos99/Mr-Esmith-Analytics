// Exportaciones: CSV y PDF a partir de las mismas "secciones" tabulares que ven los widgets.
import logoHead from '../assets/logo-cabeza.png'
import { formatTs, formatBucket, DAYS, delta, formatNumber, formatPct } from './format'
import { fetchEvents, fetchAllEvents, fetchCompare, fetchRetention } from './queries'
import { captureSvg, drawHeatmap } from './capture'
import { listNotes, visibleNotes } from './annotations'

const noteRows = (notes) => notes.map((n) => [n.n, n.date, n.text])
const NOTE_HEAD = ['N.º', 'Fecha', 'Anotación']

export const KPI_DEFS = [
  { key: 'events', label: 'Eventos totales' },
  { key: 'users', label: 'Usuarios únicos' },
  { key: 'sessions', label: 'Sesiones' },
  { key: 'flags', label: 'Flags activos' },
]

export const DEFAULT_TITLES = {
  kpis: 'Indicadores clave', timeseries: 'Eventos en el tiempo', newreturning: 'Usuarios nuevos vs recurrentes',
  cost: 'Costo de premios', systems: 'Eventos por sistema', tenants: 'Distribución por cliente',
  flags: 'Ranking de flags', retention: 'Retención por cohortes', compare: 'Comparación A/B',
  heatmap: 'Actividad por día y hora', table: 'Eventos recientes',
}

const EVENT_HEAD = ['Fecha y hora (Lima)', 'Sistema', 'Cliente', 'Usuario', 'Evento', 'Flag', 'Valor']
const eventRow = (r) => [formatTs(r.ts), r.systemLabel, r.tenantLabel, r.user_id, r.event, r.flag ?? '', r.value ?? '']
const OFFSETS = [1, 3, 7, 14, 30]

export function deltaText(cur, prev) {
  const d = delta(cur, prev)
  if (d.kind === 'pct') return `${d.pct >= 0 ? '+' : ''}${d.pct.toFixed(1)}%`
  return d.kind === 'new' ? 'nuevo' : '-'
}

const pct = (r, e) => (e ? formatPct((r / e) * 100, 1) : '-')

/** Datos que no vienen en el "overview": retención y comparaciones. */
export async function gatherExtras(items, filters) {
  const extras = { events: null, retention: null, compare: {}, notes: [] }
  if (items.some((i) => i.type === 'timeseries')) extras.notes = visibleNotes(await listNotes(), filters.from, filters.to)
  if (items.some((i) => i.type === 'table')) extras.events = (await fetchEvents(filters, { pageSize: 200 })).rows
  if (items.some((i) => i.type === 'retention')) extras.retention = await fetchRetention(filters)
  for (const it of items.filter((i) => i.type === 'compare' && i.config?.a && i.config?.b)) {
    extras.compare[it.uid] = await fetchCompare(filters, it.config)
  }
  return extras
}

/** Convierte un widget en una tabla {title, head, body}. */
export function sectionFor(item, data, extras, g) {
  const { type, title } = item
  switch (type) {
    case 'kpis':
      return {
        title, head: ['Métrica', 'Periodo', 'Periodo anterior', 'Variación'],
        body: KPI_DEFS.map((k) => [k.label, data.kpis.current[k.key], data.kpis.previous[k.key], deltaText(data.kpis.current[k.key], data.kpis.previous[k.key])]),
      }
    case 'timeseries':
      return { title, head: ['Periodo', 'Eventos', 'Usuarios únicos', 'Eventos periodo anterior'], body: data.series.map((s) => [formatBucket(s.bucket, g), s.events, s.users, s.prevEvents ?? '']) }
    case 'newreturning':
      return { title, head: ['Periodo', 'Nuevos', 'Recurrentes'], body: data.newReturning.map((s) => [formatBucket(s.bucket, g), s.newUsers, s.returningUsers]) }
    case 'cost':
      return {
        title,
        head: ['Cliente', 'Giros con premio', 'Costo (S/)'],
        body: [
          ...data.cost.byTenant.map((t) => [t.label, t.events, Math.round(t.cost)]),
          ['TOTAL', data.cost.spins, Math.round(data.cost.total)],
          ['Premio promedio por giro (S/)', '', Math.round(data.cost.avgPerSpin)],
          ['Proyección mensual (S/)', '', Math.round(data.cost.projection)],
        ],
      }
    case 'systems':
      return { title, head: ['Sistema', 'Eventos', 'Usuarios únicos'], body: data.bySystem.map((r) => [r.label, r.events, r.users]) }
    case 'tenants':
      return { title, head: ['Cliente', 'Eventos', 'Usuarios únicos'], body: data.byTenant.map((r) => [r.label, r.events, r.users]) }
    case 'flags':
      return { title, head: ['Sistema', 'Flag', 'Eventos', 'Usuarios únicos'], body: data.flags.map((r) => [r.systemLabel, r.flag, r.events, r.users]) }
    case 'retention':
      return {
        title, head: ['Cohorte', 'Usuarios', ...OFFSETS.map((n) => `Día ${n}`)],
        body: (extras.retention ?? []).map((r) => [formatBucket(r.cohort, g), r.size, ...OFFSETS.map((n) => pct(r[`r${n}`], r[`e${n}`]))]),
      }
    case 'compare': {
      const c = extras.compare[item.uid]
      if (!c) return { title, head: ['Comparación'], body: [['Sin selección o sin datos']] }
      const { A, B, test } = c
      const perUser = (s) => (s.users ? (s.events / s.users).toFixed(2) : '-')
      const body = [
        ['Usuarios únicos', A.users, B.users], ['Eventos', A.events, B.events], ['Eventos por usuario', perUser(A), perUser(B)],
        ['Retención día 1', `${pct(A.d1Returned, A.d1Eligible)} (${A.d1Returned}/${A.d1Eligible})`, `${pct(B.d1Returned, B.d1Eligible)} (${B.d1Returned}/${B.d1Eligible})`],
      ]
      if (A.cost != null || B.cost != null) body.splice(3, 0, ['Costo (S/)', Math.round(A.cost ?? 0), Math.round(B.cost ?? 0)])
      body.push(['Resultado retención día 1', test ? (test.significant ? `Significativa (p=${test.p.toFixed(3)})` : `No concluyente (p=${test.p.toFixed(3)})`) : 'Sin datos suficientes', ''])
      return { title, head: ['Métrica', `A: ${A.label}`, `B: ${B.label}`], body }
    }
    case 'heatmap':
      return {
        title: `${title} (10 franjas más activas)`, head: ['Día', 'Hora', 'Eventos'],
        body: [...data.heatmap].sort((a, b) => b.events - a.events).slice(0, 10).map((c) => [DAYS[c.dow], `${String(c.hour).padStart(2, '0')}:00`, c.events]),
      }
    case 'table':
      return { title, head: EVENT_HEAD, body: (extras.events ?? []).map(eventRow) }
    default:
      return null
  }
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v)
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const toCsv = (head, body) => [head, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n')

function download(filename, content, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const stamp = () => new Date().toISOString().slice(0, 10)
const filterSummary = (f, labels) =>
  `Periodo ${f.from} a ${f.to} | Granularidad: ${f.g} | Clientes: ${f.tenants.length ? f.tenants.map((t) => labels.tenants[t] ?? t).join(', ') : 'todos'} | Sistemas: ${f.systems.length ? f.systems.map((s) => labels.systems[s] ?? s).join(', ') : 'todos'}`

/** CSV de eventos crudos filtrados. */
export async function exportEventsCsv(filters, onProgress) {
  const { rows, total, truncated } = await fetchAllEvents(filters, { onProgress })
  download(`eventos_${filters.from}_${filters.to}.csv`, `﻿${toCsv(EVENT_HEAD, rows.map(eventRow))}`, 'text/csv;charset=utf-8')
  return { count: rows.length, total, truncated }
}

/** CSV del reporte: una sección por widget, separadas por una línea en blanco. */
export async function exportReportCsv({ title, items, data, filters, labels }) {
  const extras = await gatherExtras(items, filters)
  const parts = [csvCell(title), csvCell(filterSummary(filters, labels))]
  for (const it of items) {
    const s = sectionFor(it, data, extras, filters.g)
    if (s) parts.push('', csvCell(s.title), toCsv(s.head, s.body))
    if (s && it.type === 'timeseries' && extras.notes.length) parts.push('', csvCell('Anotaciones'), toCsv(NOTE_HEAD, noteRows(extras.notes)))
  }
  download(`reporte_${stamp()}.csv`, `﻿${parts.join('\r\n')}`, 'text/csv;charset=utf-8')
}

// Widgets cuyo gráfico se incluye como imagen en el PDF (si están en pantalla)
const IMAGE_TYPES = new Set(['timeseries', 'newreturning', 'cost', 'systems', 'tenants', 'heatmap'])
const IMAGE_ONLY = new Set(['timeseries', 'newreturning', 'systems', 'tenants', 'heatmap'])

async function imageFor(item, data) {
  if (!IMAGE_TYPES.has(item.type)) return null
  if (item.type === 'heatmap') return drawHeatmap(data.heatmap)
  return captureSvg(item.wid ?? item.type)
}

const dataUrl = async (url) => {
  const blob = await (await fetch(url)).blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

/** PDF del reporte (jspdf se carga bajo demanda para no inflar el bundle inicial). */
export async function exportReportPdf({ title, items, data, filters, labels }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const extras = await gatherExtras(items, filters)
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()

  doc.setFillColor(131, 43, 209)
  doc.rect(0, 0, W, 84, 'F')
  const logo = await dataUrl(logoHead).catch(() => null)
  if (logo) doc.addImage(logo, 'PNG', W - 98, 16, 58, 52.5)
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold').setFontSize(18).text(title, 40, 38)
  doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(254, 250, 225)
  doc.text(doc.splitTextToSize(filterSummary(filters, labels), W - 160), 40, 56)
  doc.text(`Generado ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })} | Peru City Analytics`, 40, 75)

  let y = 108
  for (const it of items) {
    const s = sectionFor(it, data, extras, filters.g)
    if (!s) continue
    const img = await imageFor(it, data)
    const imgH = img ? Math.min(((W - 80) * img.h) / img.w, 300) : 0
    if (y + 30 + (img ? imgH : 60) > H - 40) { doc.addPage(); y = 50 }
    doc.setTextColor(20, 26, 40).setFont('helvetica', 'bold').setFontSize(12).text(s.title, 40, y)
    let cursor = y + 8
    if (img) {
      const imgW = (imgH * img.w) / img.h
      doc.addImage(img.url, 'JPEG', 40, cursor, Math.min(imgW, W - 80), imgH)
      cursor += imgH + 6
    }
    if (!img || !IMAGE_ONLY.has(it.type)) {
      autoTable(doc, {
        startY: cursor,
        head: [s.head],
        body: s.body.map((r) => r.map((c) => (typeof c === 'number' ? formatNumber(c) : String(c)))),
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [131, 43, 209], textColor: 255 },
        alternateRowStyles: { fillColor: [245, 247, 251] },
        margin: { left: 40, right: 40 },
      })
      cursor = doc.lastAutoTable.finalY
    }
    if (it.type === 'timeseries' && extras.notes.length) {
      autoTable(doc, {
        startY: cursor + 6,
        head: [NOTE_HEAD],
        body: noteRows(extras.notes).map((r) => r.map(String)),
        styles: { fontSize: 8, cellPadding: 3 },
        headStyles: { fillColor: [139, 251, 2], textColor: 15 },
        margin: { left: 40, right: 40 },
      })
      cursor = doc.lastAutoTable.finalY
    }
    y = cursor + 26
  }
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setFontSize(8).setTextColor(130).text(`${i} / ${pages}`, W - 60, H - 20)
  }
  doc.save(`reporte_${stamp()}.pdf`)
}
