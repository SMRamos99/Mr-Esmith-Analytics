import { FlagRanking, Heatmap, SystemBars, TenantDonut, TimeChart } from './Charts'
import { CompareWidget, CostWidget, NewReturningChart, RetentionTable } from './Insights'
import { KpiRow } from './Kpis'
import EventsTable from './EventsTable'

/** Registro de widgets: lo usan el panel, el modo TV y el constructor de reportes. */
export const WIDGETS = {
  kpis: { label: 'KPIs', title: 'Indicadores clave', Comp: KpiRow },
  timeseries: { label: 'Eventos en el tiempo', title: 'Eventos en el tiempo', Comp: TimeChart },
  newreturning: { label: 'Nuevos vs recurrentes', title: 'Usuarios nuevos vs recurrentes', Comp: NewReturningChart },
  cost: { label: 'Costo de premios', title: 'Costo de premios', Comp: CostWidget },
  systems: { label: 'Eventos por sistema', title: 'Eventos por sistema', Comp: SystemBars },
  tenants: { label: 'Distribución por cliente', title: 'Distribución por cliente', Comp: TenantDonut },
  flags: { label: 'Ranking de flags', title: 'Ranking de flags', Comp: FlagRanking },
  retention: { label: 'Retención por cohortes', title: 'Retención por cohortes', Comp: RetentionTable },
  compare: { label: 'Comparar A/B', title: 'Comparación A/B', Comp: CompareWidget },
  heatmap: { label: 'Heatmap día × hora', title: 'Actividad por día y hora', Comp: Heatmap },
  table: { label: 'Tabla de eventos', title: 'Eventos recientes', Comp: EventsTable },
}

/**
 * `wid` identifica el widget en el DOM (para capturar el gráfico al exportar PDF).
 * `className` va en el contenedor para que el grid del panel funcione.
 */
export function WidgetView({ type, wid, title, filters, a, options, update, config, onConfig, className = '', showTitle }) {
  const W = WIDGETS[type]
  if (!W) return null
  return (
    <div className={`widget ${className}`} data-wid={wid ?? type}>
      <W.Comp
        title={title || W.title} filters={filters} a={a} options={options} update={update}
        config={config} onConfig={onConfig} showTitle={showTitle}
      />
    </div>
  )
}
