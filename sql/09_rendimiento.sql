-- 09 · Rendimiento: arregla "analytics_heatmap: canceling statement due to statement timeout".
-- Re-ejecutable. Aplícalo en el SQL Editor de Supabase.
--
-- Causa: con ~250 mil eventos, el heatmap convertía cada fila con at time zone 'America/Lima'
-- (1,9 s en una sola consulta). El dashboard lanza ~15 consultas a la vez y el rol `authenticated`
-- corta todo a los 8 s, así que fallaba.
-- Arreglo: (1) heatmap con resta fija de 5 h (Lima no tiene horario de verano): ~0,33 s.
--          (2) margen de 30 s para el rol authenticated (el valor por defecto de Supabase es 8 s).

create or replace function public.analytics_heatmap(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null)
returns table (dow int, hour int, events bigint)
language sql stable security invoker set search_path = public as $$
  select (extract(isodow from l.t)::int - 1) as dow,
         extract(hour from l.t)::int as hour,
         count(*)
  from (
    select (e.ts at time zone 'UTC') - interval '5 hours' as t
    from public.analytics_events e
    where e.day between p_from and p_to
      and (p_tenants is null or e.tenant = any (p_tenants))
      and (p_systems is null or e.system = any (p_systems))
  ) l
  group by 1, 2;
$$;

-- Más holgura para las consultas del dashboard (solo usuarios con sesión; anon sigue en 3 s).
alter role authenticated set statement_timeout = '30s';
notify pgrst, 'reload config';
