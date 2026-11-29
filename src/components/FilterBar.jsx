import { useEffect, useRef, useState } from 'react'
import { MultiSelect, Segmented } from './ui'
import { PRESETS, todayLima } from '../lib/dates'
import { colorFor } from '../lib/theme'
import { DEFAULTS, filtersOnly } from '../lib/filters'

// Valores por defecto de los filtros (la vista y el modo TV no se tocan)
const RESET = { preset: DEFAULTS.preset, from: '', to: '', tenants: [], systems: [], g: DEFAULTS.g }
import { viewStorage } from '../lib/storage'

const GRAN = [
  { id: 'day', label: 'Día' },
  { id: 'week', label: 'Semana' },
  { id: 'month', label: 'Mes' },
]

function SavedViews({ filters, onApply, notify }) {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState([])
  const [name, setName] = useState('')
  const ref = useRef(null)
  const refresh = () => viewStorage.list().then(setList)

  useEffect(() => { refresh() }, [])
  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const save = async (e) => {
    e.preventDefault()
    if (!name.trim()) return
    try {
      await viewStorage.save({ name: name.trim(), query: filtersOnly(filters) })
      setName('')
      await refresh()
      notify(`Vista "${name.trim()}" guardada`)
    } catch (err) { notify(err.message, true) }
  }

  return (
    <div className="msel" ref={ref}>
      <button type="button" className="field" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="field-label">Vistas</span>
        <span className="field-value">{list.length ? `${list.length} guardadas` : 'Guardar filtros'}</span>
      </button>
      {open && (
        <div className="popover views" role="dialog" aria-label="Vistas guardadas">
          <form onSubmit={save} className="views-new">
            <input className="text" placeholder="Nombre de la vista actual" aria-label="Nombre de la vista" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn primary" disabled={!name.trim()}>Guardar</button>
          </form>
          {list.length === 0 ? <p className="muted pad">Guarda la combinación actual de filtros para volver a ella con un clic.</p> : (
            <ul className="saved">
              {list.map((v) => (
                <li key={v.id}>
                  <button type="button" onClick={() => { onApply(v.query); setOpen(false) }}>
                    <b>{v.name}</b>
                    <small>{new Date(v.updatedAt).toLocaleDateString('es-PE')}</small>
                  </button>
                  <button type="button" className="icon danger" aria-label={`Borrar vista ${v.name}`}
                    onClick={async () => { await viewStorage.remove(v.id); refresh() }}>✕</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

export default function FilterBar({ filters, update, replaceAll, options, notify }) {
  const opts = options.data
  const withColor = (list) => (list ?? []).map((o) => ({ ...o, color: colorFor(o.value) }))
  const today = todayLima()
  const isDefault =
    filters.preset === RESET.preset && filters.g === RESET.g && !filters.tenants.length && !filters.systems.length
  return (
    <div className="filters" role="search" aria-label="Filtros globales">
      <Segmented
        label="Rango de fechas"
        options={PRESETS}
        value={filters.preset}
        onChange={(preset) =>
          update(preset === 'custom' ? { preset, from: filters.from, to: filters.to } : { preset })
        }
      />
      {filters.preset === 'custom' && (
        <div className="dates">
          <label>
            <span>Desde</span>
            <input type="date" max={today} value={filters.from} onChange={(e) => update({ preset: 'custom', from: e.target.value, to: filters.to })} />
          </label>
          <label>
            <span>Hasta</span>
            <input type="date" max={today} value={filters.to} min={filters.from} onChange={(e) => update({ preset: 'custom', from: filters.from, to: e.target.value })} />
          </label>
        </div>
      )}
      <MultiSelect label="Clientes" allLabel="Todos" options={withColor(opts?.tenants)} value={filters.tenants} onChange={(tenants) => update({ tenants })} />
      <MultiSelect label="Sistemas" allLabel="Todos" options={withColor(opts?.systems)} value={filters.systems} onChange={(systems) => update({ systems })} />
      <Segmented label="Granularidad" options={GRAN} value={filters.g} onChange={(g) => update({ g })} />
      <SavedViews filters={filters} onApply={replaceAll} notify={notify} />
      <button type="button" className="btn" disabled={isDefault} onClick={() => update({ ...RESET })} title="Volver a 30 días, todos los clientes y sistemas, por día">
        Limpiar filtros
      </button>
      <span className="range-note">{filters.from} → {filters.to}</span>
    </div>
  )
}
