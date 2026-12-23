import { useCallback, useContext, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import AuthGate from './components/AuthGate'
import Alerts from './components/Alerts'
import BrandTabs from './components/BrandTabs'
import SystemTabs from './components/SystemTabs'
import FilterBar from './components/FilterBar'
import Settings from './components/Settings'
import SettingsProvider from './components/SettingsProvider'
import ReportBuilder from './components/ReportBuilder'
import EventsTable from './components/EventsTable'
import { SYSTEM_PROFILES, SystemKpis, SystemWidget } from './components/SystemPanels'
import { WidgetView } from './components/widgets'
import { profileOf, systemBelongsTo } from './config/systems'
import { useFilterOptions, useFilters, useOverview, useSystemPanel } from './hooks/hooks'
import { SettingsContext } from './lib/settings'
import { isDemo, supabase } from './lib/supabase'
import { DEFAULT_TITLES, exportEventsCsv, exportReportCsv } from './lib/export'
import { exportReportPdf } from './lib/pdf'
import logoCabeza from './assets/logo-cabeza.png'
import logoMascota from './assets/logo-mascota.png'

const NAV = [
  { id: 'panel', label: 'Panel', icon: 'M4 13h6V4H4v9zm0 7h6v-5H4v5zm8 0h8V11h-8v9zm0-16v5h8V4h-8z' },
  { id: 'eventos', label: 'Eventos', icon: 'M4 6h16M4 12h16M4 18h10' },
  { id: 'reportes', label: 'Reportes', icon: 'M7 3h8l4 4v14H7V3zm8 0v4h4M10 12h6M10 16h6' },
  { id: 'config', label: 'Configuración', icon: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M20 18h0M16 4v4M8 10v4M18 16v4' },
]
const PANEL_ITEMS = [
  { type: 'timeseries', cls: 'span-8' },
  { type: 'tenants', cls: 'span-4' },
  { type: 'newreturning', cls: 'span-6' },
  { type: 'cost', cls: 'span-6' },
  { type: 'systems', cls: 'span-5' },
  { type: 'flags', cls: 'span-7' },
  { type: 'retention', cls: 'span-12' },
  { type: 'compare', cls: 'span-12' },
  { type: 'heatmap', cls: 'span-12' },
  { type: 'table', cls: 'span-12' },
]
// Tab de una marca: el reparto por cliente no aporta (solo hay uno), así que el espacio es para sistemas
const BRAND_ITEMS = [
  { type: 'timeseries', cls: 'span-8' },
  { type: 'systems', cls: 'span-4' },
  { type: 'newreturning', cls: 'span-6' },
  { type: 'cost', cls: 'span-6' },
  { type: 'flags', cls: 'span-12' },
  { type: 'retention', cls: 'span-12' },
  { type: 'compare', cls: 'span-12' },
  { type: 'heatmap', cls: 'span-12' },
  { type: 'table', cls: 'span-12' },
]
const TV_ITEMS = [
  { type: 'timeseries', cls: 'span-8' },
  { type: 'tenants', cls: 'span-4' },
  { type: 'flags', cls: 'span-6' },
  { type: 'heatmap', cls: 'span-6' },
]
// Widgets que se pueden ocultar en cada tab desde Configuración
const SECTIONS = { all: ['kpis', ...PANEL_ITEMS.map((i) => i.type)], brand: ['kpis', ...BRAND_ITEMS.map((i) => i.type)] }
// El panel exporta un resumen: sin la comparación A/B (se usa en Reportes) ni la lista de eventos (es el CSV)
const PANEL_EXPORT = ['kpis', 'timeseries', 'newreturning', 'cost', 'tenants', 'systems', 'flags', 'heatmap', 'retention']
  .map((type) => ({ type, title: DEFAULT_TITLES[type] }))

function Shell() {
  const { filters, update, replaceAll } = useFilters()
  const options = useFilterOptions()
  const { settings } = useContext(SettingsContext)
  const a = useOverview(filters)
  const profile = filters.systems.length === 1 ? profileOf(filters.systems[0], isDemo) : null
  const sys = useSystemPanel(filters, profile)
  const [toast, setToast] = useState(null)
  const [busy, setBusy] = useState('')
  const [alertTick, setAlertTick] = useState(0)
  const tv = filters.tv

  const notify = useCallback((msg, isError = false) => {
    setToast({ msg, isError, k: Date.now() })
    setTimeout(() => setToast((t) => (t && Date.now() - t.k >= 3900 ? null : t)), 4000)
  }, [])

  // Alertas: se recalculan cada 5 minutos. Modo TV: los datos se refrescan cada minuto.
  useEffect(() => {
    const t = setInterval(() => setAlertTick((x) => x + 1), 300000)
    return () => clearInterval(t)
  }, [])
  const reload = a.reload
  useEffect(() => {
    if (!tv) return
    const t = setInterval(() => { reload(); setAlertTick((x) => x + 1) }, 60000)
    return () => clearInterval(t)
  }, [tv, reload])

  const setTv = useCallback((on) => {
    update({ tv: on }, { push: true })
    try {
      if (on) document.documentElement.requestFullscreen?.()?.catch(() => {})
      else if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    } catch { /* pantalla completa es opcional */ }
  }, [update])
  useEffect(() => {
    if (!tv) return
    const onKey = (e) => { if (e.key === 'Escape') setTv(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tv, setTv])

  const labels = {
    tenants: Object.fromEntries((options.data?.tenants ?? []).map((o) => [o.value, o.label])),
    systems: Object.fromEntries((options.data?.systems ?? []).map((o) => [o.value, o.label])),
  }

  const onExport = useCallback(async (kind, { title, items }) => {
    if (!a.data) throw new Error('Espera a que carguen los datos para exportar.')
    const prepared = items.map((i) => ({ ...i, wid: i.uid ?? i.type, title: i.title || DEFAULT_TITLES[i.type] }))
    const args = { title, items: prepared, data: a.data, filters, labels }
    if (kind === 'pdf') await exportReportPdf(args)
    else await exportReportCsv(args)
    notify(kind === 'pdf' ? 'PDF generado' : 'CSV generado')
  }, [a.data, filters, labels, notify])

  const run = async (kind) => {
    setBusy(kind)
    try {
      if (kind === 'csv') {
        const r = await exportEventsCsv(filters)
        notify(r.truncated ? `CSV con los primeros ${r.count.toLocaleString('es-PE')} de ${r.total.toLocaleString('es-PE')} eventos (tope de exportación)` : `CSV con ${r.count.toLocaleString('es-PE')} eventos`)
      } else {
        await onExport('pdf', { title: `Reporte · ${system?.label ?? brand?.label ?? 'Perú City'}`, items: PANEL_EXPORT })
      }
    } catch (e) { notify(e.message, true) }
    setBusy('')
  }

  const view = filters.view
  const go = (v) => update({ view: v }, { push: true })
  const common = { filters, a, options: options.data, update }
  const brandList = options.data?.tenants ?? []
  const brand = filters.tenants.length === 1 ? brandList.find((t) => t.value === filters.tenants[0]) : null
  // Secciones ocultas en Configuración, por tab (no afecta a los paneles por sistema)
  const hiddenSections = settings.sections[brand?.value ?? 'all'] ?? []
  const panelItems = (brand ? BRAND_ITEMS : PANEL_ITEMS).filter((i) => !hiddenSections.includes(i.type))
  // Un solo sistema con perfil -> panel propio de ese sistema (KPIs y gráficos distintos por sistema)
  const system = filters.systems.length === 1 ? (options.data?.systems ?? []).find((s) => s.value === filters.systems[0]) : null
  const profileDef = profile ? SYSTEM_PROFILES[profile] : null
  const brandSystems = brand ? (options.data?.systems ?? []).filter((s) => systemBelongsTo(s.value, brand.value, isDemo)) : []
  const heading = view === 'panel' && system ? system.label : view === 'panel' && brand ? brand.label : NAV.find((n) => n.id === view).label
  const config = view === 'config'
  const subtitle = view === 'reportes' ? null
    : config ? 'Nombres, colores, tabs, usuarios y alertas'
    : profileDef ? profileDef.description
      : brand ? `Analítica de ${brand.label} en Perú City` : null

  if (tv) {
    return (
      <div className="shell tv">
        <div className="tv-bar">
          <span><img className="brand-head" src={logoCabeza} alt="Mr. Esmith" /><b>Perú City</b> · Analytics</span>
          <span className="range-note">{filters.from} → {filters.to} · se actualiza cada minuto</span>
          <button type="button" className="btn" onClick={() => setTv(false)}>Salir del modo TV (Esc)</button>
        </div>
        {isDemo && <div className="demo" role="status"><b>Modo demo</b> · datos simulados</div>}
        <Alerts tick={alertTick} />
        <div className="grid">
          <div className="span-12"><WidgetView type="kpis" title="Indicadores clave" a={a} /></div>
          {TV_ITEMS.map((i) => <WidgetView key={i.type} type={i.type} className={i.cls} {...common} update={undefined} />)}
        </div>
      </div>
    )
  }

  return (
    <div className="shell">
      <nav className="side" aria-label="Navegación principal">
        <div className="brand"><img className="brand-logo" src={logoMascota} alt="Mr. Esmith" /><img className="brand-head" src={logoCabeza} alt="Mr. Esmith" /><div><b>Perú City</b><small>Analytics · Mr. Esmith</small></div></div>
        <ul>
          {NAV.map((n) => (
            <li key={n.id}>
              <button type="button" className={view === n.id ? 'on' : ''} aria-current={view === n.id ? 'page' : undefined} onClick={() => go(n.id)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={n.icon} /></svg>
                <span>{n.label}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="tv-btn" onClick={() => setTv(true)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>
          <span>Modo TV</span>
        </button>
        {!isDemo && <button type="button" className="signout" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>}
      </nav>

      <div className="main">
        {isDemo && (
          <div className="demo" role="status">
            <b>Modo demo</b> · datos simulados. Configura <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en <code>.env</code> para ver datos reales.
          </div>
        )}
        <header className="top">
          <div>
            <h1>{heading}</h1>
            <p>{subtitle ?? 'Analítica de flags y eventos de los scripts de Perú City'}</p>
          </div>
          {view !== 'reportes' && !config && (
            <div className="top-actions">
              <button type="button" className="btn" disabled={!!busy} onClick={() => run('csv')}>{busy === 'csv' ? 'Exportando…' : 'Exportar CSV'}</button>
              <button type="button" className="btn primary" disabled={!!busy || !a.data} onClick={() => run('pdf')}>{busy === 'pdf' ? 'Generando…' : 'Exportar PDF'}</button>
            </div>
          )}
        </header>
        {!config && <Alerts tick={alertTick} />}
        {view !== 'reportes' && !config && brandList.length > 0 && <BrandTabs filters={filters} update={update} tenants={brandList} />}
        {view === 'panel' && brandSystems.length > 1 && <SystemTabs filters={filters} update={update} systems={brandSystems} />}
        {!config && <FilterBar filters={filters} update={update} replaceAll={replaceAll} options={options} notify={notify} />}

        <main>
          <AnimatePresence mode="wait">
            <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              {view === 'panel' && !profileDef && (
                <div className="grid">
                  {!hiddenSections.includes('kpis') && <div className="span-12"><WidgetView type="kpis" title="Indicadores clave" a={a} /></div>}
                  {panelItems.map((i) => <WidgetView key={i.type} type={i.type} className={i.cls} {...common} />)}
                </div>
              )}
              {view === 'panel' && profileDef && (
                <div className="grid">
                  <div className="span-12"><SystemKpis profile={profile} p={sys} /></div>
                  {profileDef.items.map((i) => i.generic
                    ? <WidgetView key={i.type} type={i.type} className={i.cls} {...common} />
                    : <SystemWidget key={i.type} type={i.type} className={i.cls} profile={profile} p={sys} filters={filters} />)}
                </div>
              )}
              {config && <Settings options={options.data} sections={SECTIONS} notify={notify} />}
              {view === 'eventos' && <EventsTable title="Eventos" filters={filters} pageSize={25} />}
              {view === 'reportes' && (
                <ReportBuilder filters={filters} a={a} options={options.data} onApplyQuery={replaceAll} onExport={onExport} notify={notify} />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <AnimatePresence>
        {toast && (
          <motion.div key={toast.k} className={`toast${toast.isError ? ' err' : ''}`} role="status" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function App() {
  return <AuthGate><SettingsProvider><Shell /></SettingsProvider></AuthGate>
}
