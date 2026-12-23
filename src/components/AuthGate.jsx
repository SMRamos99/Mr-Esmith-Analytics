import { useEffect, useState } from 'react'
import { isDemo, supabase } from '../lib/supabase'
import logoCompleto from '../assets/logo-completo.png'

/**
 * En modo real las funciones RPC solo se ejecutan con usuario autenticado (ver sql/04_rls.sql),
 * así que pedimos inicio de sesión. En modo demo no hace falta.
 */
export default function AuthGate({ children }) {
  const [session, setSession] = useState(undefined)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (isDemo) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (isDemo) return children
  if (session === undefined) return <div className="login"><p className="muted">Cargando…</p></div>
  if (session) return children

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    const { error: err } = await supabase.auth.signInWithPassword({ email, password })
    if (err) setError(err.message)
    setBusy(false)
  }
  return (
    <div className="login">
      <img className="login-logo" src={logoCompleto} alt="Mr. Esmith, La Agency" />
      <form className="card" onSubmit={submit}>
        <h1>Perú City <span>Analytics</span></h1>
        <p className="muted">Acceso interno de Mr. Esmith</p>
        <label className="stack"><span>Correo</span><input className="text" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="stack"><span>Contraseña</span><input className="text" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  )
}
