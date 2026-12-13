// Genera sql/02_vista_eventos.sql a partir de src/config/systems.js
// Uso: npm run gen:sql
import { writeFileSync } from 'node:fs'
import { SYSTEMS } from '../src/config/systems.js'

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`
const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw new Error(`Identificador no válido: ${s}`)
  return `"${s}"`
}

function branch(s) {
  const tenant = s.tenantColumn ? `t.${ident(s.tenantColumn)}::text` : `${lit(s.tenantValue)}::text`
  const day = s.dateColumn ? `t.${ident(s.dateColumn)}` : `(t.${ident(s.timestampColumn)} at time zone 'America/Lima')::date`
  const flag = s.flagColumn
    ? s.flagPrefix
      ? `(${lit(s.flagPrefix)} || t.${ident(s.flagColumn)})::text`
      : `t.${ident(s.flagColumn)}::text`
    : 'null::text'
  const event = s.eventColumn ? `t.${ident(s.eventColumn)}::text` : `${lit(s.eventValue ?? 'evento')}::text`
  const value = s.valueColumn ? `t.${ident(s.valueColumn)}::numeric` : 'null::numeric'
  return `  select ${lit(s.id)}::text as system,
         ${tenant} as tenant,
         t.${ident(s.idColumn)}::text as id,
         t.${ident(s.timestampColumn)} as ts,
         ${day} as day,
         t.${ident(s.userColumn)}::text as user_id,
         ${flag} as flag,
         ${event} as event,
         ${value} as value,
         ${s.valueIsCost && s.valueColumn ? `t.${ident(s.valueColumn)}::numeric` : 'null::numeric'} as cost
  from public.${ident(s.table)} t${s.onlyWhere ? `\n  where t.${ident(s.onlyWhere.column)} = ${lit(s.onlyWhere.equals)}` : ''}`
}

const sql = `-- GENERADO por scripts/gen-view.mjs desde src/config/systems.js. No editar a mano.
-- Vista unificada de eventos: una rama por sistema. security_invoker = las políticas RLS
-- de cada tabla se aplican al usuario que consulta (requiere Postgres 15+, Supabase ya lo tiene).

create or replace view public.analytics_events
with (security_invoker = true) as
${SYSTEMS.map(branch).join('\n  union all\n')};

comment on view public.analytics_events is 'Eventos de todos los sistemas con forma común (system, tenant, id, ts, day, user_id, flag, event, value, cost).';
`
writeFileSync(new URL('../sql/02_vista_eventos.sql', import.meta.url), sql)
console.log(`sql/02_vista_eventos.sql generado (${SYSTEMS.length} sistema/s)`)
