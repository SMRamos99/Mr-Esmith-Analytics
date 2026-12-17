-- 05 · Permisos de lectura para usuarios autenticados
-- Síntoma que corrige: "permission denied for view analytics_events".
-- Las políticas RLS (04) deciden QUÉ FILAS se ven, pero antes el rol necesita el permiso
-- SELECT sobre la vista y sobre cada tabla base. anon no recibe nada.
-- Al registrar un sistema nuevo, agrega aquí un grant para su tabla.

grant usage on schema public to authenticated;

grant select on public.analytics_events to authenticated;
grant select on public.entel_ruleta_giros to authenticated;
grant select on public.entel_racha_eventos to authenticated;
grant select on public.entel_trabajo_eventos to authenticated;
grant select on public.popeyes_trabajo_eventos to authenticated;
grant select on public.popeyes_minijuego_sesiones to authenticated;
grant select on public.popeyes_codigos_entregados to authenticated;

revoke all on public.analytics_events from anon;
revoke all on public.entel_ruleta_giros from anon;
revoke all on public.entel_racha_eventos from anon;
revoke all on public.entel_trabajo_eventos from anon;
revoke all on public.popeyes_trabajo_eventos from anon;
revoke all on public.popeyes_minijuego_sesiones from anon;
revoke all on public.popeyes_codigos_entregados from anon;
