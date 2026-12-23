/**
 * Segunda fila de tabs, dentro de una marca: "Todos los sistemas" + un botón por sistema de esa marca.
 * Usa el filtro global `systems` (en la URL). Con un solo sistema el panel pasa a mostrar sus KPIs
 * y gráficos propios (ver SystemPanels.jsx); con "Todos" muestra el panel genérico de la marca.
 */
export default function SystemTabs({ filters, update, systems }) {
  const sel = filters.systems
  const active = sel.length === 0 ? 'all' : sel.length === 1 ? sel[0] : 'multi'
  const go = (id) => update({ systems: id === 'all' ? [] : [id] }, { push: true })

  return (
    <div className="sys-tabs" role="tablist" aria-label="Sistemas">
      <span className="sys-tabs-label">Sistema</span>
      <button type="button" role="tab" aria-selected={active === 'all'} className={active === 'all' ? 'on' : ''} onClick={() => go('all')}>
        Todos
      </button>
      {systems.filter((s) => !s.hidden || s.value === active).map((s) => (
        <button key={s.value} type="button" role="tab" aria-selected={active === s.value} className={active === s.value ? 'on' : ''} onClick={() => go(s.value)}>
          {s.label}
        </button>
      ))}
      {active === 'multi' && <span className="brand-note">Selección de {sel.length} sistemas (filtro Sistemas)</span>}
    </div>
  )
}
