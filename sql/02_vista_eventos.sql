-- GENERADO por scripts/gen-view.mjs desde src/config/systems.js. No editar a mano.
-- Vista unificada de eventos: una rama por sistema. security_invoker = las políticas RLS
-- de cada tabla se aplican al usuario que consulta (requiere Postgres 15+, Supabase ya lo tiene).

create or replace view public.analytics_events
with (security_invoker = true) as
  select 'entel_ruleta'::text as system,
         'entel'::text as tenant,
         t."evento_id"::text as id,
         t."creado_en" as ts,
         t."fecha_peru" as day,
         t."jugador_hash"::text as user_id,
         ('S/ ' || t."premio_soles")::text as flag,
         'giro'::text as event,
         t."premio_soles"::numeric as value,
         t."premio_soles"::numeric as cost
  from public."entel_ruleta_giros" t
  union all
  select 'entel_racha'::text as system,
         'entel'::text as tenant,
         t."evento_id"::text as id,
         t."creado_en" as ts,
         t."fecha_peru" as day,
         t."jugador_id"::text as user_id,
         ('Día ' || t."dia_racha")::text as flag,
         t."tipo"::text as event,
         t."premio_soles"::numeric as value,
         t."premio_soles"::numeric as cost
  from public."entel_racha_eventos" t
  where t."origen" = 'publicado'
  union all
  select 'entel_trabajo'::text as system,
         'entel'::text as tenant,
         t."evento_id"::text as id,
         t."ocurrido_en" as ts,
         t."fecha_peru" as day,
         t."jugador_id"::text as user_id,
         t."falla"::text as flag,
         t."tipo"::text as event,
         t."premio_soles"::numeric as value,
         t."premio_soles"::numeric as cost
  from public."entel_trabajo_eventos" t
  where t."origen" = 'publicado'
  union all
  select 'popeyes_trabajo'::text as system,
         'popeyes'::text as tenant,
         t."evento_id"::text as id,
         t."ocurrido_en" as ts,
         t."fecha_peru" as day,
         t."jugador_id"::text as user_id,
         t."rol"::text as flag,
         t."tipo"::text as event,
         t."premio_soles"::numeric as value,
         t."premio_soles"::numeric as cost
  from public."popeyes_trabajo_eventos" t
  where t."origen" = 'publicado'
  union all
  select 'popeyes_codigos'::text as system,
         'popeyes'::text as tenant,
         t."evento_id"::text as id,
         t."entregado_en" as ts,
         t."fecha_peru" as day,
         t."jugador_id"::text as user_id,
         t."tipo_codigo"::text as flag,
         'codigo_entregado'::text as event,
         null::numeric as value,
         null::numeric as cost
  from public."popeyes_codigos_entregados" t
  where t."origen" = 'publicado';

comment on view public.analytics_events is 'Eventos de todos los sistemas con forma común (system, tenant, id, ts, day, user_id, flag, event, value, cost).';
