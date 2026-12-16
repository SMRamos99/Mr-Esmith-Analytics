-- 06 · Paneles específicos por sistema (SECURITY INVOKER: respetan RLS del usuario que llama)
-- Cada sistema envía datos distintos, así que cada uno tiene su función que lee su propia tabla
-- y devuelve un JSON con KPIs y desgloses propios. El panel las usa cuando se filtra UN solo sistema.
-- Es re-ejecutable. No requiere la vista `analytics_events`, solo las tablas base.
--
-- Parámetros comunes: p_from/p_to (fechas locales de Perú, inclusivas), p_tenants (null = todos;
-- estas tablas son de Entel, así que otro cliente devuelve todo en cero) y p_granularity
-- ('day' | 'week' | 'month').
-- Los eventos de pruebas hechas en Roblox Studio (origen = 'studio') se excluyen, igual que en la vista.

/* ───────── Ruleta Entel · entel_ruleta_giros ───────── */
create or replace function public.analytics_panel_ruleta(
  p_from date, p_to date, p_tenants text[] default null, p_granularity text default 'day')
returns jsonb
language sql stable security invoker set search_path = public as $$
  with g as (select case when p_granularity in ('week', 'month') then p_granularity else 'day' end as gr),
  e as (
    select r.jugador_hash, r.premio_soles, r.fecha_peru
    from public.entel_ruleta_giros r
    where r.fecha_peru between p_from and p_to
      and (p_tenants is null or 'entel' = any (p_tenants))
  ),
  per_player as (select jugador_hash, count(*) as n from e group by 1)
  select jsonb_build_object(
    'kpis', (select jsonb_build_object(
        'spins', count(*),
        'paid', count(*) filter (where premio_soles > 0),
        'players', count(distinct jugador_hash),
        'cost', coalesce(sum(premio_soles), 0),
        'max_prize', coalesce(max(premio_soles), 0),
        'big_wins', count(*) filter (where premio_soles >= 2000)
      ) from e),
    'series', coalesce((select jsonb_agg(s order by s.bucket) from (
        select date_trunc((select gr from g), fecha_peru::timestamp)::date as bucket,
               count(*) as spins, count(distinct jugador_hash) as players,
               coalesce(sum(premio_soles), 0) as cost
        from e group by 1) s), '[]'::jsonb),
    'prizes', coalesce((select jsonb_agg(p order by p.prize) from (
        select premio_soles as prize, count(*) as spins, sum(premio_soles) as cost
        from e group by 1) p), '[]'::jsonb),
    'per_player', coalesce((select jsonb_agg(x order by x.spins) from (
        select least(n, 4) as spins, count(*) as players from per_player group by 1) x), '[]'::jsonb)
  );
$$;

/* ───────── Racha Entel · entel_racha_eventos ───────── */
create or replace function public.analytics_panel_racha(
  p_from date, p_to date, p_tenants text[] default null, p_granularity text default 'day')
returns jsonb
language sql stable security invoker set search_path = public as $$
  with g as (select case when p_granularity in ('week', 'month') then p_granularity else 'day' end as gr),
  e as (
    select r.jugador_id, r.tipo, r.dia_racha, r.premio_soles, r.fecha_peru
    from public.entel_racha_eventos r
    where r.origen = 'publicado'
      and r.fecha_peru between p_from and p_to
      and (p_tenants is null or 'entel' = any (p_tenants))
  )
  select jsonb_build_object(
    'kpis', (select jsonb_build_object(
        'claims', count(*) filter (where tipo = 'reclamo'),
        'paid', count(*) filter (where tipo = 'reclamo' and premio_soles > 0),
        'players', count(distinct jugador_id),
        'cars', count(*) filter (where tipo = 'auto_entregado'),
        'completed', count(distinct jugador_id) filter (where tipo = 'reclamo' and dia_racha = 7),
        'cost', coalesce(sum(premio_soles), 0)
      ) from e),
    'series', coalesce((select jsonb_agg(s order by s.bucket) from (
        select date_trunc((select gr from g), fecha_peru::timestamp)::date as bucket,
               count(*) filter (where tipo = 'reclamo') as claims,
               count(*) filter (where tipo = 'auto_entregado') as cars,
               count(distinct jugador_id) as players,
               coalesce(sum(premio_soles), 0) as cost
        from e group by 1) s), '[]'::jsonb),
    -- Embudo: una fila por día de la racha (1 a 7), siempre las 7
    'days', (select jsonb_agg(d order by d.day) from (
        select n.day,
               coalesce(a.claims, 0) as claims, coalesce(a.players, 0) as players,
               coalesce(a.cost, 0) as cost, coalesce(a.cars, 0) as cars
        from generate_series(1, 7) as n(day)
        left join (
          select dia_racha,
                 count(*) filter (where tipo = 'reclamo') as claims,
                 count(distinct jugador_id) filter (where tipo = 'reclamo') as players,
                 coalesce(sum(premio_soles), 0) as cost,
                 count(*) filter (where tipo = 'auto_entregado') as cars
          from e group by 1) a on a.dia_racha = n.day) d)
  );
$$;

/* ───────── Trabajo Entel · entel_trabajo_eventos ───────── */
-- Un "turno" es una sesion_id. Duraciones en segundos.
-- Cubetas de duración de reparación: 1 ≤30 s · 2 ≤60 s · 3 ≤120 s · 4 ≤180 s · 5 ≤300 s · 6 >300 s
-- Cubetas de duración de turno:      1 ≤60 s · 2 ≤180 s · 3 ≤300 s · 4 ≤600 s · 5 ≤1800 s · 6 >1800 s
create or replace function public.analytics_panel_trabajo(
  p_from date, p_to date, p_tenants text[] default null, p_granularity text default 'day')
returns jsonb
language sql stable security invoker set search_path = public as $$
  with g as (select case when p_granularity in ('week', 'month') then p_granularity else 'day' end as gr),
  e as (
    select t.sesion_id, t.jugador_id, t.tipo, t.antena, t.falla, t.premio_soles,
           t.duracion_segundos, t.motivo, t.fecha_peru
    from public.entel_trabajo_eventos t
    where t.origen = 'publicado'
      and t.fecha_peru between p_from and p_to
      and (p_tenants is null or 'entel' = any (p_tenants))
  ),
  rep as (select * from e where tipo in ('reparacion', 'reparacion_sin_pago')),
  ses as (
    select sesion_id,
           bool_or(tipo = 'tecnico_inicio') as has_ini,
           bool_or(tipo = 'tecnico_salida') as has_sal,
           count(*) filter (where tipo in ('reparacion', 'reparacion_sin_pago')) as reps,
           max(duracion_segundos) filter (where tipo = 'tecnico_salida') as dur,
           (array_agg(motivo) filter (where tipo = 'tecnico_salida'))[1] as motivo
    from e group by 1
  )
  select jsonb_build_object(
    'kpis', jsonb_build_object(
        'technicians', (select count(distinct jugador_id) from e),
        'shifts', (select count(*) from ses where has_ini),
        'open_shifts', (select count(*) from ses where has_ini and not has_sal),
        'shifts_with_repair', (select count(*) from ses where has_ini and reps > 0),
        'repairs', (select count(*) from e where tipo = 'reparacion'),
        'unpaid', (select count(*) from e where tipo = 'reparacion_sin_pago'),
        'cost', (select coalesce(sum(premio_soles), 0) from e),
        'avg_repair_s', (select coalesce(round(avg(duracion_segundos)), 0) from rep),
        'avg_shift_s', (select coalesce(round(avg(dur)), 0) from ses where has_ini and has_sal)
      ),
    'series', coalesce((select jsonb_agg(s order by s.bucket) from (
        select date_trunc((select gr from g), fecha_peru::timestamp)::date as bucket,
               count(*) filter (where tipo = 'tecnico_inicio') as shifts,
               count(*) filter (where tipo in ('reparacion', 'reparacion_sin_pago')) as repairs,
               count(distinct jugador_id) as players,
               coalesce(sum(premio_soles), 0) as cost
        from e group by 1) s), '[]'::jsonb),
    'faults', coalesce((select jsonb_agg(f order by f.repairs desc) from (
        select falla, count(*) as repairs,
               count(*) filter (where tipo = 'reparacion') as paid,
               coalesce(round(avg(duracion_segundos)), 0) as avg_s
        from rep where falla is not null group by 1) f), '[]'::jsonb),
    'antennas', coalesce((select jsonb_agg(a order by a.repairs desc, a.antena) from (
        select antena, count(*) as repairs,
               count(*) filter (where falla = 'Electrical') as electrical,
               count(*) filter (where falla = 'Panels') as panels,
               coalesce(round(avg(duracion_segundos)), 0) as avg_s
        from rep where antena is not null group by 1
        order by 2 desc, 1 limit 10) a), '[]'::jsonb),
    'repair_dur', coalesce((select jsonb_agg(b order by b.bucket) from (
        select case when duracion_segundos <= 30 then 1 when duracion_segundos <= 60 then 2
                    when duracion_segundos <= 120 then 3 when duracion_segundos <= 180 then 4
                    when duracion_segundos <= 300 then 5 else 6 end as bucket,
               count(*) as n
        from rep where duracion_segundos is not null group by 1) b), '[]'::jsonb),
    'shift_dur', coalesce((select jsonb_agg(b order by b.bucket) from (
        select case when dur <= 60 then 1 when dur <= 180 then 2 when dur <= 300 then 3
                    when dur <= 600 then 4 when dur <= 1800 then 5 else 6 end as bucket,
               count(*) as n
        from ses where has_ini and has_sal and dur is not null group by 1) b), '[]'::jsonb),
    'exits', coalesce((select jsonb_agg(x order by x.shifts desc) from (
        select motivo, count(*) as shifts, coalesce(round(avg(dur)), 0) as avg_s
        from ses where has_ini and has_sal and motivo is not null group by 1) x), '[]'::jsonb),
    'rep_per_shift', coalesce((select jsonb_agg(x order by x.reps) from (
        select least(reps, 3) as reps, count(*) as shifts from ses where has_ini group by 1) x), '[]'::jsonb)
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
