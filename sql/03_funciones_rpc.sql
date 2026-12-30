-- 03 · Funciones RPC de agregación (SECURITY INVOKER: respetan RLS del usuario que llama)
-- Requiere haber aplicado antes 02_vista_eventos.sql (con la columna `cost`).
-- Es re-ejecutable: se puede correr de nuevo completo.
-- Parámetros comunes: p_from/p_to (fechas locales de Perú, inclusivas), p_tenants y p_systems
-- (null = todos).
-- Nota: la tabla no registra sesiones, así que "sesiones" = pares usuario-día distintos.
-- "flags" = combinaciones (sistema, flag) distintas con al menos un evento en el rango.

-- La firma de esta función cambió (ahora devuelve sesiones y flags por periodo)
drop function if exists public.analytics_timeseries(date, date, text[], text[], text);

create or replace function public.analytics_kpis(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null)
returns table (events bigint, users bigint, sessions bigint, flags bigint)
language sql stable security invoker set search_path = public as $$
  select count(*),
         count(distinct e.user_id),
         count(distinct e.user_id || '|' || e.day::text),
         count(distinct e.system || '|' || e.flag)
  from public.analytics_events e
  where e.day between p_from and p_to
    and (p_tenants is null or e.tenant = any (p_tenants))
    and (p_systems is null or e.system = any (p_systems));
$$;

create or replace function public.analytics_timeseries(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null,
  p_granularity text default 'day')
returns table (bucket date, events bigint, users bigint, sessions bigint, flags bigint)
language sql stable security invoker set search_path = public as $$
  select date_trunc(case when p_granularity in ('week', 'month') then p_granularity else 'day' end,
                    e.day::timestamp)::date as bucket,
         count(*), count(distinct e.user_id),
         count(distinct e.user_id || '|' || e.day::text),
         count(distinct e.system || '|' || e.flag)
  from public.analytics_events e
  where e.day between p_from and p_to
    and (p_tenants is null or e.tenant = any (p_tenants))
    and (p_systems is null or e.system = any (p_systems))
  group by 1 order by 1;
$$;

create or replace function public.analytics_breakdown(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null,
  p_dim text default 'system')
returns table (key text, events bigint, users bigint)
language sql stable security invoker set search_path = public as $$
  select case when p_dim = 'tenant' then e.tenant else e.system end as key,
         count(*), count(distinct e.user_id)
  from public.analytics_events e
  where e.day between p_from and p_to
    and (p_tenants is null or e.tenant = any (p_tenants))
    and (p_systems is null or e.system = any (p_systems))
  group by 1 order by 2 desc;
$$;

create or replace function public.analytics_top_flags(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null,
  p_limit int default 10)
returns table (system text, flag text, events bigint, users bigint)
language sql stable security invoker set search_path = public as $$
  select e.system, e.flag, count(*), count(distinct e.user_id)
  from public.analytics_events e
  where e.day between p_from and p_to and e.flag is not null
    and (p_tenants is null or e.tenant = any (p_tenants))
    and (p_systems is null or e.system = any (p_systems))
  group by 1, 2 order by 3 desc
  limit greatest(least(p_limit, 100), 1);
$$;

-- dow: 0 = lunes ... 6 = domingo; hour 0-23 en hora de Perú
create or replace function public.analytics_heatmap(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null)
returns table (dow int, hour int, events bigint)
language sql stable security invoker set search_path = public as $$
  -- Lima es UTC-5 todo el año (sin horario de verano): restar 5 h es ~6x más rápido que
  -- convertir con 'America/Lima' fila por fila (con 250k filas el heatmap pasaba el statement_timeout).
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

-- Costo (solo sistemas con valueIsCost): por periodo y cliente.
-- `events` cuenta solo los eventos con premio (> 0): así el promedio no se diluye con eventos
-- sin premio (inicio/salida de turno, autos entregados, reparaciones sin pago).
create or replace function public.analytics_cost(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null,
  p_granularity text default 'day')
returns table (bucket date, tenant text, cost numeric, events bigint)
language sql stable security invoker set search_path = public as $$
  select date_trunc(case when p_granularity in ('week', 'month') then p_granularity else 'day' end,
                    e.day::timestamp)::date,
         e.tenant, sum(e.cost), count(*) filter (where e.cost > 0)
  from public.analytics_events e
  where e.day between p_from and p_to and e.cost is not null
    and (p_tenants is null or e.tenant = any (p_tenants))
    and (p_systems is null or e.system = any (p_systems))
  group by 1, 2 order by 1;
$$;

-- Usuarios nuevos (primera actividad histórica dentro del periodo) vs recurrentes
create or replace function public.analytics_new_returning(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null,
  p_granularity text default 'day')
returns table (bucket date, new_users bigint, returning_users bigint)
language sql stable security invoker set search_path = public as $$
  with g as (select case when p_granularity in ('week', 'month') then p_granularity else 'day' end as gr),
  sc as (
    select e.user_id, e.day from public.analytics_events e
    where e.day <= p_to
      and (p_tenants is null or e.tenant = any (p_tenants))
      and (p_systems is null or e.system = any (p_systems))
  ),
  firsts as (select user_id, min(day) as fd from sc group by user_id),
  act as (select distinct date_trunc((select gr from g), day::timestamp)::date as b, user_id
          from sc where day >= p_from)
  select a.b,
         count(*) filter (where date_trunc((select gr from g), f.fd::timestamp)::date = a.b),
         count(*) filter (where date_trunc((select gr from g), f.fd::timestamp)::date < a.b)
  from act a join firsts f using (user_id)
  group by a.b order by a.b;
$$;

-- Retención por cohorte (día N exacto: ¿volvió el usuario exactamente N días después de su
-- primera actividad?). eN = usuarios que ya pueden medirse a N días; rN = los que volvieron.
create or replace function public.analytics_retention(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null,
  p_granularity text default 'day')
returns table (cohort date, size bigint,
               e1 bigint, r1 bigint, e3 bigint, r3 bigint, e7 bigint, r7 bigint,
               e14 bigint, r14 bigint, e30 bigint, r30 bigint)
language sql stable security invoker set search_path = public as $$
  with params as (
    select case when p_granularity in ('week', 'month') then p_granularity else 'day' end as gr,
           (now() at time zone 'America/Lima')::date as today
  ),
  act as (
    select distinct e.user_id, e.day from public.analytics_events e
    where e.day <= (select today from params)
      and (p_tenants is null or e.tenant = any (p_tenants))
      and (p_systems is null or e.system = any (p_systems))
  ),
  firsts as (
    select user_id, min(day) as fd from act group by user_id
    having min(day) between p_from and p_to
  )
  select date_trunc((select gr from params), f.fd::timestamp)::date,
         count(*),
         count(*) filter (where f.fd + 1  <= (select today from params)), count(a1.user_id),
         count(*) filter (where f.fd + 3  <= (select today from params)), count(a3.user_id),
         count(*) filter (where f.fd + 7  <= (select today from params)), count(a7.user_id),
         count(*) filter (where f.fd + 14 <= (select today from params)), count(a14.user_id),
         count(*) filter (where f.fd + 30 <= (select today from params)), count(a30.user_id)
  from firsts f
  left join act a1  on a1.user_id  = f.user_id and a1.day  = f.fd + 1
  left join act a3  on a3.user_id  = f.user_id and a3.day  = f.fd + 3
  left join act a7  on a7.user_id  = f.user_id and a7.day  = f.fd + 7
  left join act a14 on a14.user_id = f.user_id and a14.day = f.fd + 14
  left join act a30 on a30.user_id = f.user_id and a30.day = f.fd + 30
  group by 1 order by 1;
$$;

-- Comparación entre segmentos (clientes, sistemas o flags). Para cada segmento devuelve
-- eventos, usuarios, costo y la retención a 1 día (elegibles vs. que volvieron), de modo que
-- el cliente web pueda calcular la significancia estadística.
create or replace function public.analytics_compare(
  p_from date, p_to date, p_dim text, p_segments text[],
  p_tenants text[] default null, p_systems text[] default null)
returns table (segment text, events bigint, users bigint, cost numeric,
               d1_eligible bigint, d1_returned bigint)
language plpgsql stable security invoker set search_path = public as $$
declare
  col text := case when p_dim in ('system', 'flag') then p_dim else 'tenant' end;
begin
  return query execute format($q$
    with base as (
      select e.%1$I::text as seg, e.user_id, e.day, e.cost
      from public.analytics_events e
      where e.day <= $2
        and ($3 is null or e.tenant = any ($3))
        and ($4 is null or e.system = any ($4))
        and e.%1$I = any ($5)
    ),
    inr as (
      select seg, count(*) as events, count(distinct user_id) as users, sum(cost) as cost
      from base where day >= $1 group by seg
    ),
    firsts as (select seg, user_id, min(day) as fd from base group by seg, user_id),
    d1 as (
      select f.seg,
             count(*) filter (where f.fd between $1 and $2 - 1) as elig,
             count(*) filter (where f.fd between $1 and $2 - 1 and exists (
               select 1 from base b where b.seg = f.seg and b.user_id = f.user_id and b.day = f.fd + 1
             )) as ret
      from firsts f group by f.seg
    )
    select i.seg, i.events, i.users, i.cost, d.elig, d.ret
    from inr i join d1 d on d.seg = i.seg
  $q$, col)
  using p_from, p_to, p_tenants, p_systems, p_segments;
end $$;

-- Tabla de eventos paginada en el servidor (orden y búsqueda con lista blanca de columnas)
create or replace function public.analytics_events_page(
  p_from date, p_to date, p_tenants text[] default null, p_systems text[] default null,
  p_search text default null, p_sort text default 'ts', p_dir text default 'desc',
  p_limit int default 25, p_offset int default 0)
returns table (id text, system text, tenant text, ts timestamptz, day date, user_id text,
               flag text, event text, value numeric, total_count bigint)
language plpgsql stable security invoker set search_path = public as $$
declare
  col text := case when p_sort in ('ts', 'system', 'tenant', 'user_id', 'flag', 'event', 'value')
                   then p_sort else 'ts' end;
  dir text := case when lower(p_dir) = 'asc' then 'asc' else 'desc' end;
begin
  return query execute format($q$
    select e.id, e.system, e.tenant, e.ts, e.day, e.user_id, e.flag, e.event, e.value,
           count(*) over () as total_count
    from public.analytics_events e
    where e.day between $1 and $2
      and ($3 is null or e.tenant = any ($3))
      and ($4 is null or e.system = any ($4))
      and ($5 is null or $5 = '' or
           concat_ws(' ', e.system, e.tenant, e.user_id, e.flag, e.event) ilike '%%' || $5 || '%%')
    order by e.%I %s nulls last, e.id
    limit $6 offset $7
  $q$, col, dir)
  using p_from, p_to, p_tenants, p_systems, p_search,
        greatest(least(p_limit, 1000), 1), greatest(p_offset, 0);
end $$;

-- Opciones para los selectores de filtros
create or replace function public.analytics_filter_options()
returns table (kind text, value text)
language sql stable security invoker set search_path = public as $$
  select 'tenant', t from (select distinct tenant t from public.analytics_events) a
  union all
  select 'system', s from (select distinct system s from public.analytics_events) b;
$$;

-- Solo usuarios autenticados pueden ejecutarlas (anon no)
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'analytics\_%'
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
