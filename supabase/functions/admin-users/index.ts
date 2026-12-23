// Gestión de usuarios del dashboard. Solo un admin puede usarla.
// Vive en el servidor porque necesita la clave secreta, que nunca puede ir en la web.
// Despliegue: Supabase -> Edge Functions -> Deploy a new function, nombre "admin-users".
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

function secretKey(): string {
  try {
    const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
    if (key) return key
  } catch { /* se usa la clave anterior */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
}

// null borra la clave de app_metadata
const ROLES: Record<string, Record<string, unknown>> = {
  admin: { role: 'internal', admin: true, tenant: null },
  viewer: { role: 'internal', admin: null, tenant: null },
  none: { role: null, admin: null, tenant: null },
}

const roleOf = (meta: Record<string, unknown> = {}) =>
  meta.role === 'internal' ? (meta.admin === true ? 'admin' : 'viewer') : meta.role === 'client' ? 'client' : 'none'

// deno-lint-ignore no-explicit-any
const publicUser = (u: any) => ({
  id: u.id,
  email: u.email,
  role: roleOf(u.app_metadata),
  createdAt: u.created_at,
  lastSignIn: u.last_sign_in_at ?? null,
})

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Se consulta el usuario en la base (no solo el token): si le quitan el rol, deja de poder de inmediato
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: caller } = await admin.auth.getUser(token)
  if (!caller?.user) return json({ error: 'Sesión no válida' }, 401)
  if (roleOf(caller.user.app_metadata) !== 'admin') return json({ error: 'Solo un admin puede gestionar usuarios' }, 403)

  const body = await req.json().catch(() => null)

  if (body?.action === 'list') {
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 })
    if (error) return json({ error: error.message }, 500)
    return json({ users: data.users.map(publicUser) })
  }

  if (body?.action === 'create') {
    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: 'Correo no válido' }, 400)
    if (password.length < 8) return json({ error: 'La contraseña necesita al menos 8 caracteres' }, 400)
    if (body.role !== 'admin' && body.role !== 'viewer') return json({ error: 'Rol no válido' }, 400)
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: body.role === 'admin' ? { role: 'internal', admin: true } : { role: 'internal' },
    })
    if (error) return json({ error: error.message }, 400)
    return json({ user: publicUser(data.user) })
  }

  if (body?.action === 'setRole') {
    if (!ROLES[body.role]) return json({ error: 'Rol no válido' }, 400)
    if (body.id === caller.user.id) return json({ error: 'No puedes cambiar tu propio rol' }, 400)
    const { data, error } = await admin.auth.admin.updateUserById(String(body.id), { app_metadata: ROLES[body.role] })
    if (error) return json({ error: error.message }, 400)
    return json({ user: publicUser(data.user) })
  }

  return json({ error: 'Acción desconocida' }, 400)
})
