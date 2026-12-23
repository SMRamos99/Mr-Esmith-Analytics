-- 04 · RLS multitenant (EJEMPLO para revisar antes de aplicar)
--
-- Estado actual verificado: entel_ruleta_giros tiene RLS activado y NINGUNA política, así que con
-- la anon key no se lee nada. Este script define quién puede leer. Las inserciones del juego
-- deben hacerse con la service_role key (o una Edge Function): service_role ignora RLS y
-- este script no abre INSERT a nadie más.
--
-- Roles (se guardan en app_metadata del usuario de Supabase Auth; el usuario NO puede editarlo):
--   {"role": "internal"}                       -> equipo Mr. Esmith, ve todos los clientes
--   {"role": "client", "tenant": "entel"}      -> cliente, ve solo su tenant
-- Asignar (SQL editor):
--   update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"internal"}'
--   where email = 'tu@correo.com';
-- (el usuario debe volver a iniciar sesión para que el JWT incluya el cambio)

create or replace function public.is_internal() returns boolean
language sql stable as $$ select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'internal' $$;

create or replace function public.current_tenant() returns text
language sql stable as $$ select auth.jwt() -> 'app_metadata' ->> 'tenant' $$;

alter table public.entel_ruleta_giros enable row level security;

drop policy if exists internal_read_all on public.entel_ruleta_giros;
create policy internal_read_all on public.entel_ruleta_giros
  for select to authenticated
  using (public.is_internal());

-- Esta tabla pertenece a un solo cliente, así que la política compara contra la constante.
-- En una tabla con columna de cliente sería:  using (tenant_id = public.current_tenant())
drop policy if exists client_read_own_tenant on public.entel_ruleta_giros;
create policy client_read_own_tenant on public.entel_ruleta_giros
  for select to authenticated
  using (public.current_tenant() = 'entel');

-- ── Tablas nuevas de Entel: mismas dos políticas (todas pertenecen al tenant 'entel').
-- Las inserciones del juego siguen sin política: deben usar service_role o una Edge Function.
alter table public.entel_racha_eventos enable row level security;

drop policy if exists internal_read_all on public.entel_racha_eventos;
create policy internal_read_all on public.entel_racha_eventos
  for select to authenticated
  using (public.is_internal());

drop policy if exists client_read_own_tenant on public.entel_racha_eventos;
create policy client_read_own_tenant on public.entel_racha_eventos
  for select to authenticated
  using (public.current_tenant() = 'entel');

alter table public.entel_trabajo_eventos enable row level security;

drop policy if exists internal_read_all on public.entel_trabajo_eventos;
create policy internal_read_all on public.entel_trabajo_eventos
  for select to authenticated
  using (public.is_internal());

drop policy if exists client_read_own_tenant on public.entel_trabajo_eventos;
create policy client_read_own_tenant on public.entel_trabajo_eventos
  for select to authenticated
  using (public.current_tenant() = 'entel');

-- ── Tablas de Popeyes (tenant 'popeyes'): mismas dos políticas en cada una.
-- popeyes_minijuego_sesiones no entra en la vista; solo la lee el panel (sql/07), y respeta estas políticas.
alter table public.popeyes_trabajo_eventos enable row level security;

drop policy if exists internal_read_all on public.popeyes_trabajo_eventos;
create policy internal_read_all on public.popeyes_trabajo_eventos
  for select to authenticated
  using (public.is_internal());

drop policy if exists client_read_own_tenant on public.popeyes_trabajo_eventos;
create policy client_read_own_tenant on public.popeyes_trabajo_eventos
  for select to authenticated
  using (public.current_tenant() = 'popeyes');

alter table public.popeyes_minijuego_sesiones enable row level security;

drop policy if exists internal_read_all on public.popeyes_minijuego_sesiones;
create policy internal_read_all on public.popeyes_minijuego_sesiones
  for select to authenticated
  using (public.is_internal());

drop policy if exists client_read_own_tenant on public.popeyes_minijuego_sesiones;
create policy client_read_own_tenant on public.popeyes_minijuego_sesiones
  for select to authenticated
  using (public.current_tenant() = 'popeyes');

alter table public.popeyes_codigos_entregados enable row level security;

drop policy if exists internal_read_all on public.popeyes_codigos_entregados;
create policy internal_read_all on public.popeyes_codigos_entregados
  for select to authenticated
  using (public.is_internal());

drop policy if exists client_read_own_tenant on public.popeyes_codigos_entregados;
create policy client_read_own_tenant on public.popeyes_codigos_entregados
  for select to authenticated
  using (public.current_tenant() = 'popeyes');
