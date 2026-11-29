import { Card } from './ui'

export const Skeleton = ({ h = 220 }) => <div className="skeleton" style={{ height: h }} aria-hidden="true" />

export function EmptyState({ title = 'Sin datos para estos filtros', hint = 'Prueba ampliando el rango de fechas o quitando clientes y sistemas.' }) {
  return (
    <div className="state" role="status">
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
        <rect x="6" y="22" width="6" height="12" rx="1.5" fill="#2a3550" />
        <rect x="17" y="14" width="6" height="20" rx="1.5" fill="#2a3550" />
        <rect x="28" y="8" width="6" height="26" rx="1.5" fill="#2a3550" strokeDasharray="2 2" />
      </svg>
      <strong>{title}</strong>
      <span>{hint}</span>
    </div>
  )
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="state error" role="alert">
      <strong>No se pudieron cargar los datos</strong>
      <span>{error?.message ?? 'Error desconocido'}</span>
      {onRetry && <button type="button" className="btn" onClick={onRetry}>Reintentar</button>}
    </div>
  )
}

/** Resuelve carga / error / vacío y, si hay datos, llama a children(data). */
export function Async({ a, h = 240, children }) {
  if (!a.data && a.status === 'error') return <ErrorState error={a.error} onRetry={a.reload} />
  if (!a.data) return <Skeleton h={h} />
  if (a.data.kpis.current.events === 0) return <EmptyState />
  return (
    <>
      {a.status === 'error' && <ErrorState error={a.error} onRetry={a.reload} />}
      {children(a.data)}
    </>
  )
}

export function CardSkeleton({ className = '' }) {
  return <Card className={className}><Skeleton /></Card>
}
