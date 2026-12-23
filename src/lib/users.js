// Sesión actual y gestión de usuarios (Edge Function "admin-users").
import { useEffect, useState } from 'react'
import { isDemo, supabase } from './supabase'

export const ROLE_LABELS = { admin: 'Admin', viewer: 'Lector', none: 'Sin acceso', client: 'Cliente' }

export const roleOf = (meta = {}) =>
  meta.role === 'internal' ? (meta.admin === true ? 'admin' : 'viewer') : meta.role === 'client' ? 'client' : 'none'

const DEMO_ME = { id: 'demo-1', email: 'admin@demo.test', role: 'admin' }

export function useMe() {
  const [me, setMe] = useState(isDemo ? DEMO_ME : null)
  useEffect(() => {
    if (isDemo) return
    const set = (session) => setMe(session ? { id: session.user.id, email: session.user.email, role: roleOf(session.user.app_metadata) } : null)
    supabase.auth.getSession().then(({ data }) => set(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => set(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return me
}

let demoUsers = [
  { ...DEMO_ME, createdAt: '2026-11-02T15:00:00Z', lastSignIn: '2026-12-23T13:00:00Z' },
  { id: 'demo-2', email: 'lector@demo.test', role: 'viewer', createdAt: '2026-11-20T15:00:00Z', lastSignIn: null },
]

function demoCall({ action, id, email, role }) {
  if (action === 'create') {
    if (demoUsers.some((u) => u.email === email)) throw new Error('Ya existe un usuario con ese correo')
    demoUsers = [...demoUsers, { id: `demo-${Date.now()}`, email, role, createdAt: new Date().toISOString(), lastSignIn: null }]
  }
  if (action === 'setRole') demoUsers = demoUsers.map((u) => (u.id === id ? { ...u, role } : u))
  return { users: demoUsers }
}

async function call(body) {
  if (isDemo) return demoCall(body)
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (!error) return data
  if (error.name === 'FunctionsHttpError') {
    const res = await error.context.json().catch(() => null)
    if (error.context.status === 404) throw new Error('Falta desplegar la función "admin-users" en Supabase.')
    throw new Error(res?.error ?? res?.message ?? `La función respondió ${error.context.status}`)
  }
  throw new Error('No se pudo contactar la función "admin-users". Revisa que esté desplegada en Supabase.')
}

export const listUsers = async () => (await call({ action: 'list' })).users
export const createUser = (email, password, role) => call({ action: 'create', email: email.trim().toLowerCase(), password, role })
export const setUserRole = (id, role) => call({ action: 'setRole', id, role })

export async function changePassword(password) {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw new Error(error.message)
}
