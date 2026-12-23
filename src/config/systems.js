/**
 * Registro de sistemas (una entrada por tabla de eventos).
 *
 * Para agregar un sistema nuevo:
 *   1. Agrega otra entrada a SYSTEMS (mismo formato).
 *   2. Ejecuta `npm run gen:sql` (regenera sql/02_vista_eventos.sql).
 *   3. Aplica ese SQL en Supabase.
 *
 * Mapeo de columnas (nombres REALES de la tabla; verificados contra la BD):
 *   idColumn         -> id único del evento
 *   tenantColumn     -> columna con el cliente. Si la tabla no la tiene, usa `tenantValue` (constante)
 *   timestampColumn  -> instante exacto del evento (timestamptz)
 *   dateColumn       -> fecha local de Perú (date). Si es null se deriva del timestamp
 *   userColumn       -> identificador (hash) del usuario
 *   flagColumn       -> flag / variante / premio que se quiere comparar (opcional)
 *   flagPrefix       -> texto que se antepone al flag al mostrarlo (opcional)
 *   eventColumn      -> columna con el nombre del evento. Si es null, usa `eventValue` (constante)
 *   valueColumn      -> valor numérico asociado (opcional)
 *   valueIsCost      -> true si `valueColumn` es dinero que gasta el cliente (premios en soles)
 *   sessionColumn    -> columna de sesión (opcional). Si es null, una "sesión" = usuario-día único
 *   onlyWhere        -> { column, equals } para dejar fuera filas de la vista (p. ej. origen de pruebas)
 *   profile          -> panel propio del sistema ('ruleta' | 'racha' | 'trabajo' | 'popeyes_trabajo' |
 *                       'popeyes_codigos'). Al filtrar UN solo sistema el panel muestra sus KPIs y desgloses
 *                       (función SQL analytics_panel_<profile>, ver sql/06 y sql/07). Sin profile se usa el
 *                       panel genérico.
 */
export const SYSTEMS = [
  {
    id: 'entel_ruleta',
    label: 'Ruleta Entel',
    table: 'entel_ruleta_giros',
    idColumn: 'evento_id',
    tenantColumn: null,
    tenantValue: 'entel',
    timestampColumn: 'creado_en',
    dateColumn: 'fecha_peru',
    userColumn: 'jugador_hash',
    flagColumn: 'premio_soles',
    flagPrefix: 'S/ ',
    eventColumn: null,
    eventValue: 'giro',
    valueColumn: 'premio_soles',
    valueIsCost: true, // el valor es un premio en soles que paga el cliente -> alimenta "Costo de premios"
    sessionColumn: null,
    profile: 'ruleta',
  },
  {
    // Racha diaria: un reclamo por jugador y día, y un carro entregado por jugador.
    // `jugador_nombre` (usuario de Roblox) NO se expone en la vista a propósito.
    id: 'entel_racha',
    label: 'Racha Entel',
    table: 'entel_racha_eventos',
    idColumn: 'evento_id',
    tenantColumn: null,
    tenantValue: 'entel',
    timestampColumn: 'creado_en',
    dateColumn: 'fecha_peru',
    userColumn: 'jugador_id',
    flagColumn: 'dia_racha', // día de la racha (1 a 7)
    flagPrefix: 'Día ',
    eventColumn: 'tipo', // reclamo | auto_entregado
    valueColumn: 'premio_soles',
    valueIsCost: true,
    sessionColumn: null,
    onlyWhere: { column: 'origen', equals: 'publicado' }, // excluye las pruebas hechas en Roblox Studio
    profile: 'racha',
  },
  {
    // Trabajo de técnico: inicio/salida de sesión y reparaciones de antenas.
    // El instante real es `ocurrido_en` (`recibido_en` es cuando llegó a la base).
    id: 'entel_trabajo',
    label: 'Trabajo Entel',
    table: 'entel_trabajo_eventos',
    idColumn: 'evento_id',
    tenantColumn: null,
    tenantValue: 'entel',
    timestampColumn: 'ocurrido_en',
    dateColumn: 'fecha_peru',
    userColumn: 'jugador_id',
    flagColumn: 'falla', // Electrical | Panels (solo en reparaciones)
    eventColumn: 'tipo', // tecnico_inicio | tecnico_salida | reparacion | reparacion_sin_pago
    valueColumn: 'premio_soles', // 0 o 650
    valueIsCost: true,
    sessionColumn: null, // la tabla tiene sesion_id, pero la vista aún no lo usa: sesión = usuario-día
    onlyWhere: { column: 'origen', equals: 'publicado' },
    profile: 'trabajo', // el panel propio sí usa sesion_id (turno), antena, falla, duración y motivo
  },
  {
    // Minijuego de Popeyes: el jugador trabaja de cocinero o repartidor y cada pedido entregado da un premio.
    // Un turno = una sesion_id; la tabla popeyes_minijuego_sesiones (turnos con duración y si terminaron)
    // NO entra en la vista para no duplicar la actividad: solo la lee el panel (sql/07).
    id: 'popeyes_trabajo',
    label: 'Trabajo Popeyes',
    table: 'popeyes_trabajo_eventos',
    idColumn: 'evento_id',
    tenantColumn: null,
    tenantValue: 'popeyes',
    timestampColumn: 'ocurrido_en',
    dateColumn: 'fecha_peru',
    userColumn: 'jugador_id',
    flagColumn: 'rol', // cocinero | repartidor
    eventColumn: 'tipo', // turno_inicio | turno_fin | pedido_entregado
    valueColumn: 'premio_soles', // premio en soles dentro del juego (340 cocinero, 150 reparto en las pruebas)
    valueIsCost: true,
    sessionColumn: null,
    onlyWhere: { column: 'origen', equals: 'publicado' },
    profile: 'popeyes_trabajo',
  },
  {
    // Código de Popeyes que recibe un jugador (uno por jugador): WEB o SALON.
    id: 'popeyes_codigos',
    label: 'Códigos Popeyes',
    table: 'popeyes_codigos_entregados',
    idColumn: 'evento_id',
    tenantColumn: null,
    tenantValue: 'popeyes',
    timestampColumn: 'entregado_en',
    dateColumn: 'fecha_peru',
    userColumn: 'jugador_id',
    flagColumn: 'tipo_codigo', // WEB | SALON
    eventColumn: null,
    eventValue: 'codigo_entregado',
    valueColumn: null,
    onlyWhere: { column: 'origen', equals: 'publicado' },
    profile: 'popeyes_codigos',
  },
]

/** Nombres de clientes para mostrar. Si un tenant no aparece aquí se muestra su id. */
export const TENANT_LABELS = {
  entel: 'Entel',
  popeyes: 'Popeyes',
}

/** Solo para el modo demo: sistemas y clientes simulados con la forma del esquema real. */
export const DEMO_SYSTEMS = [
  { id: 'ruleta_giros', label: 'Ruleta de premios (demo)', profile: 'ruleta' },
  { id: 'trivia_respuestas', label: 'Trivia (demo)' },
  { id: 'racha_diaria', label: 'Racha diaria (demo)', profile: 'racha' },
  { id: 'trabajo_tecnico', label: 'Trabajo técnico (demo)', profile: 'trabajo' },
  { id: 'cocina_reparto', label: 'Cocina y reparto (demo)', profile: 'popeyes_trabajo' },
  { id: 'codigos_demo', label: 'Códigos de canje (demo)', profile: 'popeyes_codigos' },
]
export const DEMO_TENANT_LABELS = {
  entel: 'Entel (demo)',
  demo_banco: 'Banco Demo',
  demo_retail: 'Retail Demo',
  demo_bebidas: 'Bebidas Demo',
}

// Nombres cambiados desde Configuración (ver lib/settings.js)
let overrides = { tenants: {}, systems: {} }
export const setLabelOverrides = (next) => { overrides = next }

export const defaultSystemLabel = (id, demo = false) => (demo ? DEMO_SYSTEMS : SYSTEMS).find((s) => s.id === id)?.label ?? id
export const defaultTenantLabel = (id, demo = false) => (demo ? DEMO_TENANT_LABELS : TENANT_LABELS)[id] ?? id
export const systemLabel = (id, demo = false) => overrides.systems[id]?.label?.trim() || defaultSystemLabel(id, demo)
export const tenantLabel = (id, demo = false) => overrides.tenants[id]?.label?.trim() || defaultTenantLabel(id, demo)

/** Perfil de panel de un sistema ('ruleta' | 'racha' | 'trabajo') o null si usa el panel genérico. */
export const profileOf = (id, demo = false) =>
  (demo ? DEMO_SYSTEMS : SYSTEMS).find((s) => s.id === id)?.profile ?? null

/** ¿El sistema pertenece a esta marca? Los sistemas con columna de cliente sirven a cualquiera. */
export const systemBelongsTo = (systemId, tenantId, demo = false) => {
  if (demo) return true
  const s = SYSTEMS.find((x) => x.id === systemId)
  return !s || !!s.tenantColumn || s.tenantValue === tenantId
}
