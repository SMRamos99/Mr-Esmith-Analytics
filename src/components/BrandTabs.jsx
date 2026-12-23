import { colorFor } from '../lib/theme'

/**
 * Tabs por marca: "Resumen" (todas las marcas) + una tab por cada cliente registrado.
 * Usan el filtro global `tenants` (en la URL), así que el servidor y las políticas RLS no cambian.
 * Una selección de varias marcas desde el filtro "Clientes" no coincide con ninguna tab y se avisa.
 */
export default function BrandTabs({ filters, update, tenants }) {
  const sel = filters.tenants
  const active = sel.length === 0 ? 'all' : sel.length === 1 ? sel[0] : 'multi'
  // Cambiar de marca limpia el sistema elegido: cada marca tiene sus propios sistemas
  const go = (id) => update({ tenants: id === 'all' ? [] : [id], systems: [] }, { push: true })

  return (
    <div className="brand-tabs" role="tablist" aria-label="Marcas">
      <button type="button" role="tab" aria-selected={active === 'all'} className={active === 'all' ? 'on' : ''} onClick={() => go('all')}>
        Resumen
      </button>
      {tenants.filter((t) => !t.hidden || t.value === active).map((t) => (
        <button key={t.value} type="button" role="tab" aria-selected={active === t.value} className={active === t.value ? 'on' : ''} onClick={() => go(t.value)}>
          <i className="dot" style={{ background: colorFor(t.value) }} aria-hidden="true" />
          {t.label}
        </button>
      ))}
      {active === 'multi' && <span className="brand-note">Selección de {sel.length} marcas (filtro Clientes)</span>}
    </div>
  )
}
