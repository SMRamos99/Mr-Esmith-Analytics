import { PRESETS } from './dates'

export const VIEWS = ['panel', 'eventos', 'reportes', 'config']
export const DEFAULTS = { preset: '30d', from: '', to: '', tenants: [], systems: [], g: 'day', view: 'panel', tv: false }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const list = (v) => (v ? v.split(',').filter(Boolean) : [])

export function parseFilters(search) {
  const p = new URLSearchParams(search)
  const preset = p.get('preset')
  const g = p.get('g')
  const view = p.get('v')
  const from = p.get('from') ?? ''
  const to = p.get('to') ?? ''
  return {
    preset: PRESETS.some((x) => x.id === preset) ? preset : DEFAULTS.preset,
    from: DATE_RE.test(from) ? from : '',
    to: DATE_RE.test(to) ? to : '',
    tenants: list(p.get('tenants')),
    systems: list(p.get('systems')),
    g: ['day', 'week', 'month'].includes(g) ? g : DEFAULTS.g,
    view: VIEWS.includes(view) ? view : DEFAULTS.view,
    tv: p.get('tv') === '1',
  }
}

/** Solo escribe en la URL lo que difiere del valor por defecto. */
export function serializeFilters(f) {
  const p = new URLSearchParams()
  if (f.view !== DEFAULTS.view) p.set('v', f.view)
  if (f.preset !== DEFAULTS.preset) p.set('preset', f.preset)
  if (f.preset === 'custom') {
    if (f.from) p.set('from', f.from)
    if (f.to) p.set('to', f.to)
  }
  if (f.tenants.length) p.set('tenants', f.tenants.join(','))
  if (f.systems.length) p.set('systems', f.systems.join(','))
  if (f.g !== DEFAULTS.g) p.set('g', f.g)
  if (f.tv) p.set('tv', '1')
  return p.toString()
}

/** Solo los filtros (sin vista ni modo TV): lo que se guarda en vistas y reportes. */
export const filtersOnly = (f) => serializeFilters({ ...f, view: DEFAULTS.view, tv: false })
