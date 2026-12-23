-- 08 · Configuración del dashboard (nombres, colores, tabs, alertas) y rol de administrador
-- Requiere 04_rls.sql (usa public.is_internal()). Es re-ejecutable.
--
-- Roles del equipo (app_metadata del usuario; el usuario NO puede editarlo):
--   {"role": "internal"}                  -> Lector: ve el dashboard
--   {"role": "internal", "admin": true}   -> Admin: además cambia la configuración y gestiona usuarios
--
-- dashboard_settings no es una tabla de eventos: no va en systems.js ni en la vista analytics_events.

create or replace function public.is_admin() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'internal'
     and coalesce(auth.jwt() -> 'app_metadata' ->> 'admin', '') = 'true'
$$;

-- Una sola fila ('ui') con toda la configuración en JSON
create table if not exists public.dashboard_settings (
  id text primary key default 'ui' check (id = 'ui'),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 100000),
  updated_at timestamptz not null default now()
);

alter table public.dashboard_settings enable row level security;
revoke all on public.dashboard_settings from anon, authenticated;
grant select, insert, update on public.dashboard_settings to authenticated;

drop policy if exists settings_read on public.dashboard_settings;
create policy settings_read on public.dashboard_settings
  for select to authenticated using (public.is_internal());

drop policy if exists settings_insert on public.dashboard_settings;
create policy settings_insert on public.dashboard_settings
  for insert to authenticated with check (public.is_admin());

drop policy if exists settings_update on public.dashboard_settings;
create policy settings_update on public.dashboard_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ── Primer administrador ──
-- Cambia TU_CORREO por el correo con el que entras al dashboard y ejecuta esta sentencia.
-- Después cierra sesión y vuelve a entrar para que el cambio tenga efecto.
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "internal", "admin": true}'::jsonb
where email = 'TU_CORREO';
