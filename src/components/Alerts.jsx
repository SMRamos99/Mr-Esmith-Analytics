import { useContext, useState } from 'react'
import { SettingsContext } from '../lib/settings'
import { AnimatePresence, motion } from 'framer-motion'
import { useAsync } from '../hooks/hooks'
import { fetchAlerts } from '../lib/queries'

/** Alertas globales: se recalculan al cargar y cada 5 minutos; se pueden descartar por sesión. */
export default function Alerts({ tick }) {
  const { version } = useContext(SettingsContext)
  const a = useAsync(fetchAlerts, `alerts|${version}|${tick}`)
  const [hidden, setHidden] = useState(() => new Set())
  const list = (a.data ?? []).filter((x) => !hidden.has(x.id))
  if (!list.length) return null
  return (
    <section className="alerts" aria-label="Alertas">
      <AnimatePresence>
        {list.map((x) => (
          <motion.div key={x.id} className={`alert ${x.level}`} role="alert"
            initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
            <span className="alert-ico" aria-hidden="true">{x.level === 'danger' ? '⛔' : '⚠'}</span>
            <span>{x.text}</span>
            <button type="button" aria-label="Descartar alerta" onClick={() => setHidden((h) => new Set(h).add(x.id))}>✕</button>
          </motion.div>
        ))}
      </AnimatePresence>
    </section>
  )
}
