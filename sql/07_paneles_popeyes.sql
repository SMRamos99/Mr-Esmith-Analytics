-- 07 · Paneles propios de Popeyes (SECURITY INVOKER: respetan el RLS del usuario que llama)
-- Misma idea que sql/06: cada sistema lee sus tablas base y devuelve un JSON con KPIs y desgloses.
-- Es re-ejecutable. Requiere las tablas popeyes_* y las políticas/permisos de 04 y 05.
--
-- Parámetros: p_from/p_to (fechas locales de Perú, inclusivas), p_tenants (null = todos; estas tablas
-- son de 'popeyes') y p_granularity ('day' | 'week' | 'month').
-- Los eventos de pruebas en Roblox Studio (origen = 'studio') se excluyen, igual que en la vista.
--
-- Un "turno" es una fila de popeyes_minijuego_sesiones (una sesion_id = un turno de cocinero o repartidor).
-- Esa tabla solo alimenta el panel; no entra en la vista analytics_events para no duplicar la actividad.
-- Cubetas de duración de turno: 1 ≤60 s · 2 ≤180 s · 3 ≤300 s · 4 ≤600 s · 5 ≤1800 s · 6 >1800 s

/* ───────── Trabajo Popeyes · popeyes_trabajo_eventos + popeyes_minijuego_sesiones ───────── */
create or replace function public.analytics_panel_popeyes_trabajo(
  p_from date, p_to date, p_tenants text[] default null, p_granularity text default 'day')
returns jsonb
language sql stable security invoker set search_path = public as $$
  with g as (select case when p_granularity in ('week', 'month') then p_granularity else 'day' end as gr),
  e as (
    select t.sesion_id, t.jugador_id, t.rol, t.tipo, t.tienda, t.destino, t.combo_id, t.combo_nombre,
           t.ruta_completada, t.premio_soles, t.fecha_peru
    from public.popeyes_trabajo_eventos t
    where t.origen = 'publicado'
      and t.fecha_peru between p_from and p_to
      and (p_tenants is null or 'popeyes' = any (p_tenants))
  ),
  s as (
    select m.sesion_id, m.jugador_id, m.rol, m.finalizado, m.duracion_segundos,
           (m.iniciado_en at time zone 'America/Lima')::date as fecha
    from public.popeyes_minijuego_sesiones m
    where m.origen = 'publicado'
      and m.iniciado_en >= (p_from::timestamp at time zone 'America/Lima')
      and m.iniciado_en <  ((p_to + 1)::timestamp at time zone 'America/Lima')
      and (p_tenants is null or 'popeyes' = any (p_tenants))
  ),
  ped as (select * from e where tipo = 'pedido_entregado'),
  who as (select jugador_id, rol from e union select jugador_id, rol from s),
  per_shift as (
    select s.sesion_id, s.rol, coalesce(o.n, 0) as orders
    from s left join (select sesion_id, count(*) as n from ped group by 1) o on o.sesion_id = s.sesion_id
  )
  select jsonb_build_object(
    'kpis', jsonb_build_object(
        'workers', (select count(distinct jugador_id) from who),
        'cooks', (select count(distinct jugador_id) from who where rol = 'cocinero'),
        'couriers', (select count(distinct jugador_id) from who where rol = 'repartidor'),
        'shifts', (select count(*) from s),
        'open_shifts', (select count(*) from s where not finalizado),
        'orders', (select count(*) from ped),
        'cook_orders', (select count(*) from ped where rol = 'cocinero'),
        'deliveries', (select count(*) from ped where rol = 'repartidor'),
        'routes_done', (select count(*) from ped where ruta_completada),
        'paid', (select count(*) from ped where premio_soles > 0),
        'cost', (select coalesce(sum(premio_soles), 0) from e),
        'avg_shift_s', (select coalesce(round(avg(duracion_segundos)), 0) from s where finalizado)
      ),
    'series', coalesce((select jsonb_agg(x order by x.bucket) from (
        select bucket,
               count(*) filter (where k = 'c') as cook_orders,
               count(*) filter (where k = 'd') as deliveries,
               count(*) filter (where k = 's') as shifts,
               count(distinct jugador_id) as players,
               coalesce(sum(cost), 0) as cost
        from (
          select date_trunc((select gr from g), fecha_peru::timestamp)::date as bucket, jugador_id,
                 case when tipo = 'pedido_entregado' and rol = 'cocinero' then 'c'
                      when tipo = 'pedido_entregado' and rol = 'repartidor' then 'd' end as k,
                 premio_soles as cost
          from e
          union all
          select date_trunc((select gr from g), fecha::timestamp)::date, jugador_id, 's', 0 from s
        ) u group by bucket) x), '[]'::jsonb),
    -- Siempre las dos filas (cocinero y repartidor), aunque no tengan datos
    'roles', (select jsonb_agg(r order by r.pos) from (
        select ro.rol, ro.pos,
               (select count(distinct jugador_id) from who w where w.rol = ro.rol) as workers,
               (select count(*) from s where s.rol = ro.rol) as shifts,
               (select count(*) from s where s.rol = ro.rol and s.finalizado) as finished,
               (select coalesce(round(avg(duracion_segundos)), 0) from s where s.rol = ro.rol and s.finalizado) as avg_shift_s,
               (select count(*) from ped o where o.rol = ro.rol) as orders,
               (select count(*) from ped o where o.rol = ro.rol and o.premio_soles > 0) as paid,
               (select coalesce(sum(premio_soles), 0) from ped o where o.rol = ro.rol) as cost
        from (values ('cocinero', 1), ('repartidor', 2)) as ro(rol, pos)) r),
    'combos', coalesce((select jsonb_agg(c order by c.orders desc, c.combo) from (
        select coalesce(combo_nombre, 'Combo ' || combo_id) as combo, count(*) as orders,
               coalesce(sum(premio_soles), 0) as cost
        from ped where rol = 'cocinero' and (combo_nombre is not null or combo_id is not null)
        group by 1 order by 2 desc, 1 limit 10) c), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(t order by t.cook_orders + t.deliveries desc, t.tienda) from (
        select tienda,
               count(*) filter (where rol = 'cocinero') as cook_orders,
               count(*) filter (where rol = 'repartidor') as deliveries,
               coalesce(sum(premio_soles), 0) as cost
        from ped where tienda is not null
        group by 1 order by count(*) desc, 1 limit 8) t), '[]'::jsonb),
    'destinations', coalesce((select jsonb_agg(d order by d.deliveries desc, d.destino) from (
        select destino, count(*) as deliveries
        from ped where rol = 'repartidor' and destino is not null
        group by 1 order by 2 desc, 1 limit 10) d), '[]'::jsonb),
    -- Turnos de repartidor con entregas: ¿llegaron a completar la ruta?
    'route_status', coalesce((select jsonb_agg(x order by x.status) from (
        select case when done > 0 then 'completed' else 'incomplete' end as status, count(*) as shifts
        from (select sesion_id, count(*) filter (where ruta_completada) as done
              from ped where rol = 'repartidor' group by 1) r
        group by 1) x), '[]'::jsonb),
    'shift_dur', coalesce((select jsonb_agg(b order by b.bucket) from (
        select case when duracion_segundos <= 60 then 1 when duracion_segundos <= 180 then 2
                    when duracion_segundos <= 300 then 3 when duracion_segundos <= 600 then 4
                    when duracion_segundos <= 1800 then 5 else 6 end as bucket,
               count(*) as n
        from s where finalizado group by 1) b), '[]'::jsonb),
    'orders_per_shift', coalesce((select jsonb_agg(x order by x.orders) from (
        select least(orders, 5) as orders, count(*) as shifts from per_shift group by 1) x), '[]'::jsonb)
  );
$$;

/* ───────── Códigos Popeyes · popeyes_codigos_entregados ───────── */
-- Un código por jugador (único por origen + jugador). WEB o SALON.
-- 'played' = jugadores que iniciaron al menos un turno en el periodo; 'converted' = de ellos, los que
-- recibieron su código en el mismo periodo.
create or replace function public.analytics_panel_popeyes_codigos(
  p_from date, p_to date, p_tenants text[] default null, p_granularity text default 'day')
returns jsonb
language sql stable security invoker set search_path = public as $$
  with g as (select case when p_granularity in ('week', 'month') then p_granularity else 'day' end as gr),
  c as (
    select k.jugador_id, k.tipo_codigo, k.fecha_peru
    from public.popeyes_codigos_entregados k
    where k.origen = 'publicado'
      and k.fecha_peru between p_from and p_to
      and (p_tenants is null or 'popeyes' = any (p_tenants))
  ),
  played as (
    select distinct m.jugador_id
    from public.popeyes_minijuego_sesiones m
    where m.origen = 'publicado'
      and m.iniciado_en >= (p_from::timestamp at time zone 'America/Lima')
      and m.iniciado_en <  ((p_to + 1)::timestamp at time zone 'America/Lima')
      and (p_tenants is null or 'popeyes' = any (p_tenants))
  )
  select jsonb_build_object(
    'kpis', jsonb_build_object(
        'codes', (select count(*) from c),
        'web', (select count(*) from c where tipo_codigo = 'WEB'),
        'salon', (select count(*) from c where tipo_codigo = 'SALON'),
        'played', (select count(*) from played),
        'converted', (select count(*) from played where jugador_id in (select jugador_id from c))
      ),
    'series', coalesce((select jsonb_agg(s order by s.bucket) from (
        select date_trunc((select gr from g), fecha_peru::timestamp)::date as bucket,
               count(*) as codes,
               count(*) filter (where tipo_codigo = 'WEB') as web,
               count(*) filter (where tipo_codigo = 'SALON') as salon
        from c group by 1) s), '[]'::jsonb)
  );
$$;

-- Solo usuarios autenticados pueden ejecutarlas (anon no)
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'analytics\_panel\_%'
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
