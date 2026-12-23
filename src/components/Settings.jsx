import { useContext, useEffect, useState } from 'react'
import { Card, Segmented } from './ui'
import { ErrorState, Skeleton } from './States'
import { useAsync } from '../hooks/hooks'
import { ALERT_DEFAULTS } from '../config/alerts'
import { defaultSystemLabel, defaultTenantLabel } from '../config/systems'
import { DEFAULT_TITLES } from '../lib/export'
import { formatTs } from '../lib/format'
import { SettingsContext, sortByOrder } from '../lib/settings'
import { isDemo } from '../lib/supabase'
import { baseColorFor } from '../lib/theme'
import { changePassword, createUser, listUsers, ROLE_LABELS, setUserRole, useMe } from '../lib/users'

const ADMIN_TABS = [
  { id: 'clientes', label: 'Clientes y tabs' },
  { id: 'sistemas', label: 'Sistemas' },
  { id: 'usuarios', label: 'Usuarios' },
  { id: 'alertas', label: 'Alertas' },
  { id: 'cuenta', label: 'Mi cuenta' },
]
const sectionTitle = (type) => (type === 'kpis' ? 'Indicadores clave' : DEFAULT_TITLES[type] ?? type)

/** Casillas de los widgets que muestra un tab (se guardan los ocultos). */
function Sections({ types, hidden, onChange }) {
  return (
    <details className="set-sections">
      <summary>Secciones del tab <span className="muted">({types.filter((t) => !hidden.includes(t)).length} de {types.length})</span></summary>
      <div className="set-checks">
        {types.map((t) => (
          <label key={t} className="check">
            <input type="checkbox" checked={!hidden.includes(t)} onChange={(e) => onChange(e.target.checked ? hidden.filter((x) => x !== t) : [...hidden, t])} />
            {sectionTitle(t)}
          </label>
        ))}
      </div>
    </details>
  )
}

function Clients({ draft, setDraft, options, sections }) {
  const ids = sortByOrder((options?.tenants ?? []).map((o) => o.value), draft.order)
  const patch = (id, changes) => setDraft((d) => ({ ...d, tenants: { ...d.tenants, [id]: { ...d.tenants[id], ...changes } } }))
  const setSections = (tab, hidden) => setDraft((d) => ({ ...d, sections: { ...d.sections, [tab]: hidden } }))
  const move = (i, step) => {
    const order = [...ids]
    ;[order[i], order[i + step]] = [order[i + step], order[i]]
    setDraft((d) => ({ ...d, order }))
  }

  return (
    <>
      <Card title="Tab Resumen" subtitle="La vista con todos los clientes">
        <Sections types={sections.all} hidden={draft.sections.all ?? []} onChange={(h) => setSections('all', h)} />
      </Card>
      {ids.map((id, i) => {
        const t = draft.tenants[id] ?? {}
        const name = t.label?.trim() || defaultTenantLabel(id, isDemo)
        return (
          <Card key={id} title={name} subtitle={`Identificador: ${id}`} actions={(
            <div className="set-order">
              <button type="button" className="icon" aria-label={`Mover ${name} antes`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="icon" aria-label={`Mover ${name} después`} disabled={i === ids.length - 1} onClick={() => move(i, 1)}>↓</button>
            </div>
          )}>
            <div className="set-row">
              <label className="stack"><span>Nombre</span>
                <input className="text" maxLength={40} value={t.label ?? ''} placeholder={defaultTenantLabel(id, isDemo)} onChange={(e) => patch(id, { label: e.target.value })} />
              </label>
              <label className="stack"><span>Color</span>
                <input className="color" type="color" value={t.color ?? baseColorFor(id)} onChange={(e) => patch(id, { color: e.target.value })} />
              </label>
              {t.color && <button type="button" className="link" onClick={() => patch(id, { color: undefined })}>Color por defecto</button>}
              <label className="check">
                <input type="checkbox" checked={!t.hidden} onChange={(e) => patch(id, { hidden: !e.target.checked })} />
                Mostrar su tab
              </label>
            </div>
            <Sections types={sections.brand} hidden={draft.sections[id] ?? []} onChange={(h) => setSections(id, h)} />
          </Card>
        )
      })}
    </>
  )
}

function Systems({ draft, setDraft, options }) {
  const patch = (id, changes) => setDraft((d) => ({ ...d, systems: { ...d.systems, [id]: { ...d.systems[id], ...changes } } }))
  return (
    <Card title="Sistemas" subtitle="Nombre de cada sistema y si aparece en la barra de sistemas de su marca. Ocultarlo no borra sus datos.">
      <div className="set-list">
        {(options?.systems ?? []).map(({ value: id }) => {
          const s = draft.systems[id] ?? {}
          return (
            <div key={id} className="set-row">
              <label className="stack"><span>{defaultSystemLabel(id, isDemo)}</span>
                <input className="text" maxLength={40} value={s.label ?? ''} placeholder={defaultSystemLabel(id, isDemo)} onChange={(e) => patch(id, { label: e.target.value })} />
              </label>
              <label className="check">
                <input type="checkbox" checked={!s.hidden} onChange={(e) => patch(id, { hidden: !e.target.checked })} />
                Mostrar su tab
              </label>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function AlertSettings({ draft, setDraft }) {
  const set = (key, value) => setDraft((d) => {
    const alerts = { ...d.alerts }
    if (value === '') delete alerts[key]
    else alerts[key] = Number(value)
    return { ...d, alerts }
  })
  const field = (key, label, max) => (
    <label className="stack"><span>{label}</span>
      <input className="text" type="number" min="1" max={max} value={draft.alerts[key] ?? ''} placeholder={ALERT_DEFAULTS[key]} onChange={(e) => set(key, e.target.value)} />
    </label>
  )
  return (
    <Card title="Alertas" subtitle="Cuándo avisa el panel de que algo anda mal. Vacío = valor por defecto.">
      <div className="set-row">
        {field('staleHours', 'Horas sin eventos antes de avisar', 720)}
        {field('dropPct', 'Caída de un cliente ayer, en %', 100)}
      </div>
    </Card>
  )
}

function Users({ me, notify }) {
  const u = useAsync(listUsers, 'users')
  const [roles, setRoles] = useState({})
  const [form, setForm] = useState({ email: '', password: '', role: 'viewer' })
  const [busy, setBusy] = useState(false)

  const run = async (action, done) => {
    setBusy(true)
    try {
      await action()
      notify(done)
      u.reload()
    } catch (e) { notify(e.message, true) }
    setBusy(false)
  }
  const add = (e) => {
    e.preventDefault()
    run(async () => {
      await createUser(form.email, form.password, form.role)
      setForm({ email: '', password: '', role: 'viewer' })
    }, 'Usuario creado')
  }
  const saveRole = (user) => run(async () => {
    await setUserRole(user.id, roles[user.id])
    setRoles(({ [user.id]: _, ...rest }) => rest)
  }, `Rol de ${user.email} actualizado`)

  return (
    <>
      <Card title="Usuarios del equipo" subtitle="Admin cambia la configuración; Lector solo mira. Un cambio de rol se aplica cuando la persona vuelve a iniciar sesión.">
        {!u.data && u.status === 'error' ? <ErrorState error={u.error} onRetry={u.reload} />
          : !u.data ? <Skeleton h={90} />
            : (
              <div className="table-wrap">
                <table>
                  <thead><tr>{['Correo', 'Rol', 'Último acceso', ''].map((h) => <th key={h}><span className="th-plain">{h}</span></th>)}</tr></thead>
                  <tbody>
                    {u.data.map((user) => {
                      const self = user.id === me.id
                      const role = roles[user.id] ?? user.role
                      return (
                        <tr key={user.id}>
                          <td>{user.email}{self && <span className="muted"> (tú)</span>}</td>
                          <td>
                            <select className="select" aria-label={`Rol de ${user.email}`} value={role} disabled={self || busy} onChange={(e) => setRoles((r) => ({ ...r, [user.id]: e.target.value }))}>
                              {['admin', 'viewer', 'none'].map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                              {user.role === 'client' && <option value="client" disabled>{ROLE_LABELS.client}</option>}
                            </select>
                          </td>
                          <td>{user.lastSignIn ? formatTs(user.lastSignIn) : <span className="muted">Nunca</span>}</td>
                          <td className="num">
                            {role !== user.role && <button type="button" className="btn primary" disabled={busy} onClick={() => saveRole(user)}>Aplicar rol</button>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
      </Card>
      <Card title="Agregar usuario" subtitle="Comparte la contraseña temporal por un canal privado; la persona puede cambiarla en Mi cuenta.">
        <form className="set-row" onSubmit={add}>
          <label className="stack"><span>Correo</span>
            <input className="text" type="email" required autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <label className="stack"><span>Contraseña temporal</span>
            <input className="text" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </label>
          <label className="stack"><span>Rol</span>
            <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="viewer">{ROLE_LABELS.viewer}</option>
              <option value="admin">{ROLE_LABELS.admin}</option>
            </select>
          </label>
          <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Crear usuario'}</button>
        </form>
      </Card>
    </>
  )
}

function Account({ me, notify }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (password !== repeat) return notify('Las contraseñas no coinciden', true)
    setBusy(true)
    try {
      await changePassword(password)
      setPassword(''); setRepeat('')
      notify('Contraseña actualizada')
    } catch (err) { notify(err.message, true) }
    setBusy(false)
  }
  const input = (label, value, onChange) => (
    <label className="stack"><span>{label}</span>
      <input className="text" type="password" required minLength={8} autoComplete="new-password" disabled={isDemo} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
  return (
    <Card title="Mi cuenta" subtitle={`${me.email} · ${ROLE_LABELS[me.role]}`}>
      <form className="set-row" onSubmit={submit}>
        {input('Nueva contraseña', password, setPassword)}
        {input('Repetir contraseña', repeat, setRepeat)}
        <button className="btn primary" disabled={isDemo || busy}>Cambiar contraseña</button>
      </form>
      {isDemo && <p className="muted">En modo demo no hay contraseña que cambiar.</p>}
    </Card>
  )
}

export default function Settings({ options, sections, notify }) {
  const me = useMe()
  const { settings, missing, error, save } = useContext(SettingsContext)
  const [tab, setTab] = useState('clientes')
  const [draft, setDraft] = useState(settings)
  const [saving, setSaving] = useState(false)
  useEffect(() => setDraft(settings), [settings])

  if (!me) return <Skeleton h={120} />
  const admin = me.role === 'admin'
  const tabs = admin ? ADMIN_TABS : ADMIN_TABS.filter((t) => t.id === 'cuenta')
  const active = tabs.some((t) => t.id === tab) ? tab : tabs[0].id
  const editsSettings = ['clientes', 'sistemas', 'alertas'].includes(active)
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings)

  const commit = async () => {
    setSaving(true)
    try {
      await save(draft)
      notify('Configuración guardada')
    } catch (e) { notify(e.message, true) }
    setSaving(false)
  }

  return (
    <div className="settings">
      {!admin && (
        <p className="verdict">Solo un admin cambia la configuración. Para nombrar al primero, aplica <code>sql/08_configuracion.sql</code> en Supabase y vuelve a iniciar sesión.</p>
      )}
      {admin && (
        <div className="set-bar">
          <Segmented label="Sección de configuración" options={tabs} value={active} onChange={setTab} />
          {editsSettings && (
            <div className="set-actions">
              {dirty && <span className="muted">Cambios sin guardar</span>}
              <button type="button" className="btn" disabled={!dirty || saving} onClick={() => setDraft(settings)}>Descartar</button>
              <button type="button" className="btn primary" disabled={!dirty || saving || missing} onClick={commit}>{saving ? 'Guardando…' : 'Guardar cambios'}</button>
            </div>
          )}
        </div>
      )}
      {editsSettings && missing && <p className="verdict">Falta aplicar <code>sql/08_configuracion.sql</code> en Supabase: se usan los valores por defecto y no se puede guardar.</p>}
      {editsSettings && error && <p className="form-error" role="alert">No se pudo leer la configuración guardada: {error}</p>}
      {active === 'clientes' && <Clients draft={draft} setDraft={setDraft} options={options} sections={sections} />}
      {active === 'sistemas' && <Systems draft={draft} setDraft={setDraft} options={options} />}
      {active === 'alertas' && <AlertSettings draft={draft} setDraft={setDraft} />}
      {active === 'usuarios' && <Users me={me} notify={notify} />}
      {active === 'cuenta' && <Account me={me} notify={notify} />}
    </div>
  )
}
