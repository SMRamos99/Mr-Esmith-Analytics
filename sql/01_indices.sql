-- 01 · Índices
-- Esquema real (verificado): public.entel_ruleta_giros(evento_id uuid PK, jugador_hash text,
--   premio_soles int, fecha_peru date, creado_en timestamptz default now()),
--   UNIQUE(jugador_hash, fecha_peru) e índice por fecha_peru.
-- Supuesto: la tabla NO tiene columna de cliente; el tenant es 'entel' (constante en la vista).

-- Rango por instante exacto (heatmap por hora, orden en la tabla de eventos)
create index if not exists idx_entel_ruleta_creado_en
  on public.entel_ruleta_giros (creado_en);

-- Filtro por fecha + conteo por premio (top flags): permite index-only scans
create index if not exists idx_entel_ruleta_fecha_premio
  on public.entel_ruleta_giros (fecha_peru, premio_soles);

-- (El índice existente idx_entel_ruleta_fecha queda cubierto por el compuesto anterior;
--  puedes borrarlo cuando quieras: drop index public.idx_entel_ruleta_fecha;)

-- ── Tablas nuevas (verificadas): entel_racha_eventos y entel_trabajo_eventos.
-- Ya traen índices por (fecha_peru, tipo...). Faltan los de instante exacto, que usan el heatmap
-- por hora, la tabla de eventos y la alerta de "sin eventos".
create index if not exists idx_entel_racha_creado_en
  on public.entel_racha_eventos (creado_en);

create index if not exists idx_entel_trabajo_ocurrido_en
  on public.entel_trabajo_eventos (ocurrido_en);

-- ── Popeyes (verificado): ya traen índices por fecha, rol y jugador. Faltan los de instante exacto
-- (heatmap por hora, tabla de eventos, alerta de "sin eventos") y el de inicio de turno que usa el panel.
create index if not exists idx_popeyes_trabajo_ocurrido_en
  on public.popeyes_trabajo_eventos (ocurrido_en);

create index if not exists idx_popeyes_codigos_entregado_en
  on public.popeyes_codigos_entregados (entregado_en);

create index if not exists idx_popeyes_sesiones_iniciado_en
  on public.popeyes_minijuego_sesiones (iniciado_en);

-- ── Cuando una tabla tenga columna de cliente, el índice pedido es (tenant, timestamp):
-- create index if not exists idx_<tabla>_tenant_ts on public.<tabla> (tenant_id, creado_en desc);
