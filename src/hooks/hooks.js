import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { SettingsContext } from '../lib/settings'
import { parseFilters, serializeFilters } from '../lib/filters'
import { resolveRange } from '../lib/dates'
import { fetchFilterOptions, fetchOverview, fetchSystemPanel } from '../lib/queries'
import { listNotes, NOTES_EVENT } from '../lib/annotations'

/** Filtros globales sincronizados con la URL (compartibles). */
export function useFilters() {
  const [raw, setRaw] = useState(() => parseFilters(window.location.search))
  const ref = useRef(raw)

  useEffect(() => {
    const onPop = () => {
      ref.current = parseFilters(window.location.search)
      setRaw(ref.current)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const update = useCallback((patch, { push = false } = {}) => {
    const next = { ...ref.current, ...patch }
    ref.current = next
    const qs = serializeFilters(next)
    window.history[push ? 'pushState' : 'replaceState'](null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`)
    setRaw(next)
  }, [])

  // Aplica filtros guardados conservando la vista actual y el modo TV
  const replaceAll = useCallback(
    (search) => update({ ...parseFilters(search), view: ref.current.view, tv: ref.current.tv }),
    [update],
  )

  const { preset, from, to } = raw
  const range = useMemo(() => resolveRange({ preset, from, to }), [preset, from, to])
  const filters = useMemo(() => ({ ...raw, ...range }), [raw, range])
  return { filters, update, replaceAll }
}

/** Carga asíncrona que conserva los datos anteriores mientras recarga (transiciones suaves). */
export function useAsync(fn, key) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [tick, setTick] = useState(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, status: 'loading', error: null }))
    fnRef.current()
      .then((data) => alive && setState({ status: 'ready', data, error: null }))
      .catch((error) => alive && setState((s) => ({ status: 'error', data: s.data, error })))
    return () => { alive = false }
  }, [key, tick])

  return { ...state, reload: useCallback(() => setTick((t) => t + 1), []) }
}

export function useOverview(filters) {
  const { version } = useContext(SettingsContext)
  const key = JSON.stringify([version, filters.from, filters.to, filters.tenants, filters.systems, filters.g])
  return useAsync(() => fetchOverview(filters), key)
}

/** Panel propio del sistema filtrado (`profile` null = panel genérico, no consulta nada). */
export function useSystemPanel(filters, profile) {
  const { version } = useContext(SettingsContext)
  const key = JSON.stringify([version, profile, filters.from, filters.to, filters.tenants, filters.systems, filters.g])
  return useAsync(() => (profile ? fetchSystemPanel(filters, profile) : Promise.resolve(null)), key)
}

export function useFilterOptions() {
  const { settings, version } = useContext(SettingsContext)
  return useAsync(() => fetchFilterOptions(settings), `options|${version}`)
}

/** Anotaciones guardadas; se actualiza en todos los widgets cuando alguna cambia. */
export function useNotes() {
  const [list, setList] = useState([])
  useEffect(() => {
    let alive = true
    const load = () => listNotes().then((l) => alive && setList(l))
    load()
    window.addEventListener(NOTES_EVENT, load)
    return () => { alive = false; window.removeEventListener(NOTES_EVENT, load) }
  }, [])
  return list
}

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}
