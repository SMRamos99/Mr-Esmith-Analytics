import { useEffect, useState } from 'react'
import { Reorder, useDragControls } from 'framer-motion'
import { WIDGETS, WidgetView } from './widgets'
import { Card } from './ui'
import { reportStorage } from '../lib/storage'
import { filtersOnly } from '../lib/filters'
import { defaultCompareConfig } from './Insights'

const uid = () => globalThis.crypto?.randomUUID?.() ?? `w${Date.now()}${Math.random().toString(16).slice(2)}`
const mk = (type) => ({
  uid: uid(), type, title: WIDGETS[type].title, ...(type === 'compare' ? { config: defaultCompareConfig() } : {}),
})
const DEFAULT_ITEMS = () => ['kpis', 'timeseries', 'flags'].map(mk)

function Row({ item, index, count, onTitle, onRemove, onMove }) {
  const controls = useDragControls()
  return (
    <Reorder.Item value={item} dragListener={false} dragControls={controls} className="rb-item">
      <button type="button" className="grip" aria-label="Arrastrar para reordenar" onPointerDown={(e) => controls.start(e)}>⠿</button>
      <div className="rb-fields">
        <small>{WIDGETS[item.type].label}</small>
        <input value={item.title} onChange={(e) => onTitle(item.uid, e.target.value)} aria-label={`Título de ${WIDGETS[item.type].label}`} />
      </div>
      <div className="rb-btns">
        <button type="button" className="icon" disabled={index === 0} onClick={() => onMove(index, -1)} aria-label="Subir">↑</button>
        <button type="button" className="icon" disabled={index === count - 1} onClick={() => onMove(index, 1)} aria-label="Bajar">↓</button>
        <button type="button" className="icon danger" onClick={() => onRemove(item.uid)} aria-label="Quitar">✕</button>
      </div>
    </Reorder.Item>
  )
}

export default function ReportBuilder({ filters, a, options, onApplyQuery, onExport, notify }) {
  const [name, setName] = useState('Reporte semanal')
  const [items, setItems] = useState(DEFAULT_ITEMS)
  const [id, setId] = useState(null)
  const [saved, setSaved] = useState([])
  const [busy, setBusy] = useState('')

  const refresh = () => reportStorage.list().then(setSaved)
  useEffect(() => { refresh() }, [])

  const move = (i, d) =>
    setItems((l) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n })

  const save = async () => {
    try {
      const r = await reportStorage.save({ id, name: name.trim() || 'Reporte sin título', items, query: filtersOnly(filters) })
      setId(r.id)
      await refresh()
      notify(`Reporte "${r.name}" guardado`)
    } catch (e) { notify(e.message, true) }
  }
  const load = (r) => {
    setId(r.id); setName(r.name); setItems(r.items)
    onApplyQuery(r.query)
    notify(`Reporte "${r.name}" cargado con sus filtros`)
  }
  const del = async (r) => {
    await reportStorage.remove(r.id)
    if (r.id === id) setId(null)
    refresh()
  }
  const run = async (kind) => {
    setBusy(kind)
    try { await onExport(kind, { title: name || 'Reporte', items }) } catch (e) { notify(e.message, true) }
    setBusy('')
  }

  return (
    <div className="rb">
      <aside className="rb-side">
        <Card title="Reporte">
          <label className="stack">
            <span>Nombre</span>
            <input className="text" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="rb-actions">
            <button type="button" className="btn primary" onClick={save}>{id ? 'Guardar cambios' : 'Guardar'}</button>
            <button type="button" className="btn" onClick={() => { setId(null); setName('Reporte nuevo'); setItems(DEFAULT_ITEMS()) }}>Nuevo</button>
          </div>
          <div className="rb-actions">
            <button type="button" className="btn" disabled={!items.length || !!busy} onClick={() => run('pdf')}>{busy === 'pdf' ? 'Generando…' : 'Exportar PDF'}</button>
            <button type="button" className="btn" disabled={!items.length || !!busy} onClick={() => run('csv')}>{busy === 'csv' ? 'Generando…' : 'Exportar CSV'}</button>
          </div>
        </Card>

        <Card title="Widgets" subtitle="Clic para agregar al reporte">
          <div className="chips">
            {Object.entries(WIDGETS).map(([type, w]) => (
              <button key={type} type="button" className="chip" onClick={() => setItems((l) => [...l, mk(type)])}>+ {w.label}</button>
            ))}
          </div>
          {items.length === 0 ? (
            <p className="muted pad">Agrega al menos un widget.</p>
          ) : (
            <Reorder.Group axis="y" values={items} onReorder={setItems} className="rb-list">
              {items.map((it, i) => (
                <Row key={it.uid} item={it} index={i} count={items.length} onMove={move}
                  onTitle={(u, t) => setItems((l) => l.map((x) => (x.uid === u ? { ...x, title: t } : x)))}
                  onRemove={(u) => setItems((l) => l.filter((x) => x.uid !== u))} />
              ))}
            </Reorder.Group>
          )}
        </Card>

        <Card title="Reportes guardados" subtitle="En este navegador">
          {saved.length === 0 ? <p className="muted pad">Aún no hay reportes guardados.</p> : (
            <ul className="saved">
              {saved.map((r) => (
                <li key={r.id} className={r.id === id ? 'on' : ''}>
                  <button type="button" onClick={() => load(r)}>
                    <b>{r.name}</b>
                    <small>{r.items.length} widgets · {new Date(r.updatedAt).toLocaleDateString('es-PE')}</small>
                  </button>
                  <button type="button" className="icon danger" onClick={() => del(r)} aria-label={`Borrar ${r.name}`}>✕</button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </aside>

      <section className="rb-preview" aria-label="Vista previa del reporte">
        <h2 className="rb-title">{name || 'Reporte'}</h2>
        {items.length === 0 && <Card><p className="muted pad">La vista previa aparecerá aquí.</p></Card>}
        {items.map((it) => (
          <WidgetView
            key={it.uid} wid={it.uid} type={it.type} title={it.title} filters={filters} a={a} options={options} showTitle
            config={it.config}
            onConfig={it.type === 'compare' ? (config) => setItems((l) => l.map((x) => (x.uid === it.uid ? { ...x, config } : x))) : undefined}
          />
        ))}
      </section>
    </div>
  )
}
