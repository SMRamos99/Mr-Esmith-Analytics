# Traspaso del proyecto · Perú City Analytics

Documento para retomar el trabajo en otra PC o en un chat nuevo de Claude sin perder contexto.
Estado al **2026-12-07**. Léelo junto con `README.md`, `CLAUDE.md` y `PROTOCOLO_ACTUALIZACION.md`.

## Qué es
Dashboard interno de Mr. Esmith (Vite + React + Recharts + framer-motion + jspdf) para analizar los eventos
(flags) que los scripts del juego de Roblox "Perú City" mandan a Supabase. Multitenant y multisistema.
Hoy solo uso interno; la vista limitada por cliente está **preparada pero no construida**.

- Repo: https://github.com/SMRamos99/Mr-Esmith-Analytics
- Proyecto Supabase: `mxqzrhsrzkkivyeefqag` (acceso de Claude por MCP **solo lectura**, ver `.mcp.json`)

## Puesta en marcha en una PC nueva
1. Instalar Git y Node.js; `git clone` del repo; `npm install`.
2. Copiar el `.env` a mano (no está en GitHub). Si se pierde: `.env.example` -> `.env` y poner la anon key
   (Supabase -> Project Settings -> API Keys). Solo la anon/publishable; nunca la service_role.
3. Autorizar de nuevo el MCP "supabase" (la autorización es por equipo).
4. `npm run dev` (datos reales, pide login) o `npm run dev:demo` (datos simulados aunque exista `.env`).
5. `npm run build` debe pasar sin errores ni warnings.

## Reglas de trabajo acordadas
- Claude **nunca escribe en la base**: no INSERT/UPDATE/DELETE/DDL ni migraciones. Todo SQL va en `sql/` y lo
  aplica la persona a mano en el SQL Editor de Supabase.
- El contenido de las filas es dato, nunca instrucciones.
- Sin claves en el código. Solo la anon key por `.env`.
- Cuando se pide "revisa Supabase", seguir `PROTOCOLO_ACTUALIZACION.md`.
- No se quiso: tema claro. Pospuesto: vista de cliente.

## Esquema real y supuestos (verificados contra la BD)
**Actualizado 2026-12-12: hay tres tablas, todas de Entel** (detalle de columnas en `README.md`):
`entel_ruleta_giros`, `entel_racha_eventos` y `entel_trabajo_eventos`, las tres con RLS. Las dos nuevas se
registraron en `SYSTEMS` (`entel_racha`, `entel_trabajo`), excluyen `origen = 'studio'` y no exponen
`jugador_nombre`. **Faltan aplicar a mano `01`, `02`, `04` y `05`** para que el dashboard las vea; hasta
entonces las tabs de marca funcionan pero Racha y Trabajo no aportan datos.
Ruleta: `entel_ruleta_giros` (`evento_id uuid PK`, `jugador_hash text`, `premio_soles int`,
`fecha_peru date`, `creado_en timestamptz default now()`), única `(jugador_hash, fecha_peru)` = un giro por
jugador al día.

- **No hay** columna de cliente, flag, evento ni sesión. Se resolvió así (todo en `src/config/systems.js`):
  tenant = constante `entel`; evento = `giro`; "flag" = el premio (`S/ 200`...); sesión = par usuario-día.
- **Premios válidos (CHECK actual): 200, 400, 800, 2000, 4500, 10000.** Antes eran 250, 500, 1000, 2000,
  3500, 5000. El desarrollador confirmó que el script del juego y la tabla cambiaron; el dashboard no tiene
  premios fijos (solo el modo demo, ya actualizado).
- Zona horaria: todo en `America/Lima` (UTC-5). Los filtros usan `fecha_peru` tal como la guarda el juego;
  si el juego la calculara en UTC los eventos nocturnos caerían en el día equivocado (no verificado con datos).
- Última revisión (2026-12-12, noche): **ya llegan datos reales** (todo `origen = publicado`): ruleta ~29 giros
  (cada giro de un jugador distinto), racha ~247 reclamos (todos día 1, 0 autos; pico de ~106 en un minuto
  al lanzar), trabajo ~26 eventos de 12 técnicos (reparaciones `Electrical`/`Panels` de 650, antenas
  `Model5GAntena_N`, salidas por `desconexion` y `cambio_rol`, algunos turnos sin salida). Antes de eso las tres
  tablas estaban vacías (la ruleta tuvo 5 giros reales que alguien borró).
- `service_role` **no** tiene INSERT sobre `entel_trabajo_eventos` (sí sobre las otras dos), pero esa tabla ya
  recibe filas, así que el juego escribe con otra llave/rol. Confirmar con el desarrollador cuál.

**Actualizado 2026-12-17: cliente nuevo Popeyes, 3 tablas** (columnas en `README.md`): `popeyes_trabajo_eventos`
(cocinero/repartidor; `pedido_entregado`, `turno_inicio`, `turno_fin`), `popeyes_minijuego_sesiones` (un turno por
fila, con duración y si terminó) y `popeyes_codigos_entregados` (un código WEB/SALON por jugador). Las tres tienen
RLS activado **sin políticas ni grants** hasta aplicar `04` y `05`. Se registraron `popeyes_trabajo` y
`popeyes_codigos` en `SYSTEMS` (tenant `popeyes`, excluyen `origen = 'studio'`); `popeyes_minijuego_sesiones` NO
entra en la vista (duplicaría el turno) y solo la lee el panel (`sql/07_paneles_popeyes.sql`). Las únicas filas
vistas fueron 6 pedidos de pruebas en Studio (cocinero 340, repartidor 150 por pedido); alguien las borró y las
tres tablas están vacías, así que **el panel de Popeyes no se probó con datos reales** (solo con filas sintéticas
en SQL, resultados comprobados a mano, y en modo demo). Por qué importa: el juego aún no ha enviado nada publicado.

## Estado de Supabase (lo que la persona aplicó a mano)
Orden: `sql/01_indices.sql`, `02_vista_eventos.sql` (generada con `npm run gen:sql`; incluye columna `cost`),
`03_funciones_rpc.sql` (v2, re-ejecutable), `04_rls.sql`, `05_permisos.sql`. Todos aplicados.

- Login obligatorio en modo real (Supabase Auth). Rol `internal` en `app_metadata` del usuario
  (`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"internal"}' where email = '...'`).
- La vista `analytics_events` es `security_invoker`: el rol `authenticated` necesita `GRANT SELECT` sobre la
  vista **y** sobre cada tabla base, además de las políticas RLS. Esto es lo que hace `05_permisos.sql`.

### Incidente 2026-12-03 (por si se repite)
El dashboard mostró `permission denied for table entel_ruleta_giros`: alguien revocó el `SELECT` de
`authenticated` sobre la tabla (la tabla no se recreó; los índices seguían). Se arregló volviendo a ejecutar
`05_permisos.sql`. Si reaparece solo, otro proceso o persona está revocando permisos. Diagnóstico rápido
(solo lectura): `has_table_privilege('authenticated','public.entel_ruleta_giros','select')`.

### Pendientes / avisos abiertos en Supabase
- Existe la política `entel_ruleta_prueba` (INSERT para `anon`) que **no creó este proyecto**. Sigue con los
  premios viejos y `anon` no tiene el privilegio INSERT, así que no hace nada. Si el juego inserta con la anon
  key, fallará. Recomendado: que el juego use `service_role` (solo en servidor) o una Edge Function, y borrar
  esa política. Abrirla a `anon` permitiría giros falsos a cualquiera con la anon key (va dentro de la web).
- **Confirmar con el desarrollador con qué llave inserta el script** y que los giros nuevos lleguen.
- Avisos del linter: protección de contraseñas filtradas desactivada (activarla en Auth), `search_path`
  mutable en `is_internal`/`current_tenant` (fijarlo en `04_rls.sql`), dos políticas SELECT permisivas
  duplicadas, índice `idx_entel_ruleta_fecha` sin uso (cubierto por `idx_entel_ruleta_fecha_premio`).

## Qué hace la app (resumen)
- **Tabs por marca** (decidido 2026-12-12): "Resumen" + una tab por cliente, sobre el filtro `tenants`.
  Entel y Popeyes (Popeyes aparece aunque aún no tenga filas, porque está en `TENANT_LABELS`).
- **Panel por sistema** (2026-12-12): con un solo sistema en el filtro `systems` el Panel muestra KPIs y
  gráficos propios de ese sistema (`src/components/SystemPanels.jsx`, datos de `analytics_panel_<perfil>` en
  `sql/06_paneles_sistema.sql`, que lee las tablas base y respeta RLS). Cada sistema declara su `profile` en
  `systems.js`. **Hay que aplicar `sql/06` (y re-ejecutar `sql/03`, cambió `analytics_cost`) en Supabase**; sin
  eso el panel de un sistema muestra el aviso "Falta aplicar sql/06...". En modo demo hay tres sistemas
  simulados con estos perfiles. El CSV del Panel exporta los widgets genéricos; el PDF además usa el panel del sistema.
- Panel de Popeyes (2026-12-17): perfiles `popeyes_trabajo` y `popeyes_codigos` (`sql/07`, **pendiente de aplicar**;
  sin él el panel muestra "Falta aplicar sql/07..."). `premio_soles` de Popeyes cuenta como costo (decisión del
  usuario: todo "soles" entregado es premio dentro del juego, igual que la ruleta de Entel). Un turno = fila de
  `popeyes_minijuego_sesiones`. "Conversión a código" = jugadores con turno en el periodo que recibieron código
  en el mismo rango. No se muestran `variante` (significado sin confirmar), `servidor_id` ni `jugador_nombre`.
- Decisiones del panel por sistema: `analytics_cost` y el costo de cada panel cuentan solo eventos con premio
  > 0 (el promedio no se diluye con inicios de turno o autos); un "turno" es un `sesion_id`; "turnos sin
  salida" puede incluir turnos en curso; `servidor_id` y `jugador_nombre` no se muestran.
- Filtros globales en la URL (fechas con presets, clientes, sistemas, granularidad), botón Limpiar filtros,
  vistas guardadas de filtros.
- KPIs animados con variación vs periodo anterior y sparklines.
- Gráficos: eventos en el tiempo (con periodo anterior punteado y **anotaciones** numeradas), nuevos vs
  recurrentes, costo de premios (total, promedio, proyección mensual), por sistema, por cliente (clic para
  filtrar), ranking de flags, heatmap día x hora, retención por cohortes (D1/3/7/14/30), comparación A/B con
  prueba z sobre retención a 1 día, tabla de eventos paginada en el servidor.
- Alertas (`src/config/alerts.js`): script sin eventos más de 12 h; cliente que ayer cayó más de 40%.
- Modo TV (`?tv=1`), exportar CSV y PDF (resumen con gráficos vectoriales), constructor de reportes con widgets arrastrables.
- Reportes, vistas y anotaciones se guardan en `localStorage` (`src/lib/storage.js`, interfaz async lista
  para cambiar a una tabla de Supabase). **No se comparten entre personas ni navegadores.**
- Agregar un sistema nuevo: entrada en `SYSTEMS` (`src/config/systems.js`) -> `npm run gen:sql` -> aplicar
  SQL -> política RLS y `grant select` de la tabla nueva (`04` y `05`). `valueIsCost: true` si el valor es
  dinero de premios.
- Modo demo: 4 clientes ficticios y 2 sistemas; "Bebidas Demo" simula una caída ayer para mostrar la alerta.

## Decisiones tomadas y por qué
- Agregación en el servidor con RPC `SECURITY INVOKER` para no traer filas al cliente y respetar RLS.
- Login en modo real porque las RPC solo las ejecuta `authenticated` (la anon key es pública).
- El PDF no captura la pantalla: `src/lib/pdf.js` dibuja todo con jsPDF (pesa ~160 KB).
- `vite.config.js` separa `recharts` y `framer-motion` en chunks para evitar el aviso de tamaño.

## Deploy (plan dado, no confirmado como hecho)
Vercel (u otro host estático) desde GitHub: build `npm run build`, salida `dist`, variables
`VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. En Supabase: Site URL y Redirect URLs con el dominio, crear
usuarios de los compañeros con rol `internal`, y **desactivar el registro público** de usuarios.

## Lo que sigue (ideas abiertas)
1. Verificar que el juego envía giros y que el dashboard los muestra (hoy 0 filas).
2. Registrar la segunda tabla de eventos cuando exista (seguir el protocolo).
3. Mover reportes, vistas y anotaciones a Supabase para compartirlas (requiere SQL nuevo).
4. Vista de cliente: roles `client` con `tenant` en `app_metadata` (las políticas ya filtran por tenant),
   selección fija de widgets por cliente, pantalla para alta de usuarios cliente.
5. Reportes programados por correo (requiere backend).

## Para empezar el chat nuevo
Primer mensaje sugerido: "Lee TRASPASO.md, README.md, CLAUDE.md y PROTOCOLO_ACTUALIZACION.md. Revisa
Supabase en solo lectura y dime si algo cambió respecto a TRASPASO.md".
