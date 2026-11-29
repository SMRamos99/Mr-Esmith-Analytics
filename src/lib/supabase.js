import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

/** Sin credenciales en .env (o con `npm run dev:demo`) la app corre en modo demo con datos simulados. */
export const isDemo = !url || !key || import.meta.env.VITE_FORCE_DEMO === '1'

export const supabase = isDemo ? null : createClient(url, key)
