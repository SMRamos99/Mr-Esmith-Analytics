// Configuración compartida del dashboard (tabla dashboard_settings, ver sql/08).
// En modo demo se guarda en el navegador.
//   { tenants: {id: {label, color, hidden}}, order: [idCliente], systems: {id: {label, hidden}},
//     sections: {'all' | idCliente: [widgets ocultos]}, alerts: {staleHours, dropPct} }
import { createContext } from 'react'
import { ALERT_DEFAULTS, ALERTS } from '../config/alerts'
import { setLabelOverrides } from '../config/systems'
import { setColorOverrides } from './theme'
import { isDemo, supabase } from './supabase'

export const EMPTY_SETTINGS = { tenants: {}, order: [], systems: {}, sections: {}, alerts: {} }
const DEMO_KEY = 'pc-analytics:settings:v1'
const MISSING_CODES = ['42P01', 'PGRST205']

export const SettingsContext = createContext({ settings: EMPTY_SETTINGS, version: 0, missing: false, error: '', save: async () => {} })

const normalize = (data) => ({ ...EMPTY_SETTINGS, ...(data && typeof data === 'object' ? data : {}) })

/** Aplica la configuración a las etiquetas, colores y umbrales que usa el resto de la app. */
export function applySettings(s) {
  setLabelOverrides({ tenants: s.tenants, systems: s.systems })
  setColorOverrides(Object.fromEntries(
    Object.entries(s.tenants).filter(([, t]) => /^#[0-9a-f]{6}$/i.test(t.color ?? '')).map(([id, t]) => [id, t.color]),
  ))
  const num = (v, fallback) => (Number.isFinite(v) && v > 0 ? v : fallback)
  ALERTS.staleHours = num(s.alerts.staleHours, ALERT_DEFAULTS.staleHours)
  ALERTS.dropPct = num(s.alerts.dropPct, ALERT_DEFAULTS.dropPct)
}

/** Nunca falla: si no se puede leer, devuelve los valores por defecto y explica por qué. */
export async function loadSettings() {
  if (isDemo) {
    try {
      return { settings: normalize(JSON.parse(localStorage.getItem(DEMO_KEY))), missing: false, error: '' }
    } catch {
      return { settings: EMPTY_SETTINGS, missing: false, error: '' }
    }
  }
  const { data, error } = await supabase.from('dashboard_settings').select('data').eq('id', 'ui').maybeSingle()
  if (error) {
    const missing = MISSING_CODES.includes(error.code)
    return { settings: EMPTY_SETTINGS, missing, error: missing ? '' : error.message }
  }
  return { settings: normalize(data?.data), missing: false, error: '' }
}

export async function saveSettings(settings) {
  if (isDemo) {
    localStorage.setItem(DEMO_KEY, JSON.stringify(settings))
    return
  }
  const { error } = await supabase.from('dashboard_settings').upsert({ id: 'ui', data: settings, updated_at: new Date().toISOString() })
  if (error) throw new Error(error.code === '42501' ? 'Solo un admin puede guardar la configuración.' : error.message)
}

/** Ordena los clientes según la configuración; los que no estén en la lista van al final. */
export function sortByOrder(ids, order) {
  const pos = (id) => (order.includes(id) ? order.indexOf(id) : order.length)
  return [...ids].sort((a, b) => pos(a) - pos(b))
}
