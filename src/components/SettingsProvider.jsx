import { useCallback, useEffect, useState } from 'react'
import { applySettings, loadSettings, saveSettings, SettingsContext } from '../lib/settings'

/** Carga la configuración antes de pintar la app, para que nombres y colores salgan bien desde el inicio. */
export default function SettingsProvider({ children }) {
  const [state, setState] = useState(null)

  useEffect(() => {
    let alive = true
    loadSettings().then((r) => {
      if (!alive) return
      applySettings(r.settings)
      setState({ ...r, version: 0 })
    })
    return () => { alive = false }
  }, [])

  const save = useCallback(async (next) => {
    await saveSettings(next)
    applySettings(next)
    setState((s) => ({ ...s, settings: next, version: s.version + 1 }))
  }, [])

  if (!state) return <div className="login"><p>Cargando…</p></div>
  return <SettingsContext.Provider value={{ ...state, save }}>{children}</SettingsContext.Provider>
}
