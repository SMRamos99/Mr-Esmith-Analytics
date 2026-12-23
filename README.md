# Perú City · Analytics

Dashboard interno de Mr. Esmith para analizar los eventos (flags) que los scripts del juego de Roblox "Perú City" envían a Supabase. Multitenant y multisistema; preparado para una futura vista limitada por cliente.

Stack: Vite + React (JS), supabase-js, Recharts, framer-motion, jspdf + jspdf-autotable.

## Instalación

```powershell
npm install
npm run dev      # desarrollo
npm run build    # build de producción (dist/)
```

Sin `.env` la app arranca en **modo demo** (aviso visible): 4 clientes y 2 sistemas simulados, 60 días, con la forma del esquema real.

## Configurar `.env`

1. Copia `.env.example` a `.env`.
2. Pon `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (solo la anon/publishable key; nunca la service_role). `.env` está en `.gitignore`.
3. En modo real la app pide inicio de sesión (Supabase Auth, correo y contraseña). Las funciones RPC solo las ejecutan usuarios autenticados.

## Esquema real encontrado

Tres tablas, todas de Entel y todas con RLS activado (`src/config/systems.js` tiene el mapeo exacto):

- `entel_ruleta_giros`: `evento_id uuid PK`, `jugador_hash text`, `premio_soles int` (200/400/800/2000/4500/10000), `fecha_peru date`, `creado_en timestamptz`. Única `(jugador_hash, fecha_peru)` = un giro por jugador al día.
- `entel_racha_eventos`: reclamos de racha diaria. `tipo` (`reclamo` / `auto_entregado`), `dia_racha` 1–7, `premio_soles`, `jugador_id` (Roblox), `jugador_nombre`, `origen` (`studio` / `publicado`).
- `entel_trabajo_eventos`: sesiones de técnico. `tipo` (`tecnico_inicio` / `tecnico_salida` / `reparacion` / `reparacion_sin_pago`), `antena`, `falla` (`Electrical` / `Panels`), `premio_soles` (0 o 650), `duracion_segundos`, `sesion_id`, `servidor_id`, `origen`, `ocurrido_en` / `recibido_en`.

Cliente nuevo (2026-12-17): **Popeyes**, con tres tablas más (también con RLS; el tenant es la constante `popeyes`):

- `popeyes_trabajo_eventos`: el jugador trabaja de `rol` `cocinero` o `repartidor`. `tipo` (`turno_inicio` / `turno_fin` / `pedido_entregado`), `sesion_id` (turno), `pedido_id`, `tienda`, `destino` (repartidor), `combo_id` / `combo_nombre` / `variante` (cocinero), `ruta_total` / `ruta_completada` (repartidor), `premio_soles numeric`, `motivo`, `duracion_segundos`, `origen`, `ocurrido_en`, `fecha_peru`.
- `popeyes_minijuego_sesiones`: una fila por turno (`sesion_id PK`) con `rol`, `iniciado_en`, `duracion_segundos`, `finalizado`. Se va actualizando durante el turno. **No entra en la vista** (repite el turno de trabajo_eventos); solo la lee el panel de Popeyes.
- `popeyes_codigos_entregados`: un código por jugador (`UNIQUE (origen, jugador_id)`), `tipo_codigo` `WEB` o `SALON`, `entregado_en`, `fecha_peru`.

Supuestos que de ahí salen:
- Entel: no hay columna de cliente; el tenant es la constante `entel` en las tres. Popeyes igual con `popeyes`.
- Popeyes trabajo: evento = `tipo`, flag = `rol`, valor = `premio_soles` (premio dentro del juego, cuenta como costo). Códigos: evento = `codigo_entregado`, flag = `tipo_codigo`. Ambos excluyen `origen = 'studio'`.
- Ruleta: evento = `giro`, flag = el premio (`S/ 200`...). Racha: evento = `tipo`, flag = `Día N`. Trabajo: evento = `tipo`, flag = `falla`.
- Racha y Trabajo **excluyen `origen = 'studio'`** (pruebas) de la vista (`onlyWhere` en `systems.js`).
- `jugador_nombre` no entra a la vista: son usuarios de Roblox y no se exponen.
- Todavía no se usa `sesion_id`: una sesión = par usuario-día único.
- `usuarios únicos` no se deduplican entre sistemas: la ruleta usa un hash y las otras el id de Roblox.
- En Racha y Trabajo, "Costo de premios" promedia sobre todos los eventos, incluidos los de premio 0 (`auto_entregado`, `tecnico_inicio`...), así que el promedio por giro sale diluido; el costo total sí es correcto.

## Aplicar los scripts SQL

La app **no** modifica la base. Revisa y ejecuta en el SQL Editor de Supabase, en orden:

| Archivo | Qué hace |
|---|---|
| `sql/01_indices.sql` | Índices por fecha/instante |
| `sql/02_vista_eventos.sql` | Vista `analytics_events` unificada (generada, ver abajo) |
| `sql/03_funciones_rpc.sql` | RPC de agregación (KPIs, series, desgloses, top flags, heatmap, tabla paginada) |
| `sql/04_rls.sql` | Políticas RLS: rol `internal` ve todo; rol `client` solo su tenant |
| `sql/03` (v2) | Incluye costo, retención, nuevos vs recurrentes y comparación A/B. Es re-ejecutable. |
| `sql/05_permisos.sql` | `GRANT SELECT` a `authenticated` sobre la vista y las tablas (sin esto: "permission denied") |
| `sql/06_paneles_sistema.sql` | Una función por sistema (`analytics_panel_ruleta`, `_racha`, `_trabajo`) con sus KPIs y desgloses propios. Re-ejecutable |
| `sql/07_paneles_popeyes.sql` | Paneles de Popeyes (`analytics_panel_popeyes_trabajo` y `_popeyes_codigos`). Re-ejecutable |

Después asigna el rol a tu usuario (instrucciones dentro de `04_rls.sql`) y vuelve a iniciar sesión. Si el juego inserta con la anon key, esas inserciones no funcionarán con RLS sin política de INSERT; deben usar service_role o una Edge Function.

## Registrar un sistema nuevo

1. Agrega una entrada a `SYSTEMS` en `src/config/systems.js` (`id`, `label`, `table` y mapeo de columnas; opcionales para flag, valor y sesión).
2. `npm run gen:sql` regenera `sql/02_vista_eventos.sql` con una rama por sistema.
3. Aplica ese SQL, y agrega la política RLS de la tabla nueva en `04_rls.sql`.

Los filtros, KPIs, gráficos, tabla y reportes genéricos toman los sistemas de ahí; no hay que tocar la UI.

**Panel propio por sistema (opcional).** Si el sistema envía datos que merecen KPIs y gráficos distintos (como
antenas y fallas), agrega `profile: '<nombre>'` a su entrada, una función `analytics_panel_<nombre>` en
`sql/06_paneles_sistema.sql` (o 07 para Popeyes) y su definición (KPIs y widgets) en `SYSTEM_PROFILES` de
`src/components/SystemPanels.jsx`. Sin `profile` se usa el panel genérico.

## Funciones

- **Tabs por marca** (Panel y Eventos): "Resumen" con todas las marcas y una tab por cada cliente registrado. Usan el filtro `tenants` de la URL (`?tenants=entel`), así que no cambian las RPC ni las políticas. La tab de una marca cambia el reparto por cliente por el de sistemas. Una marca nueva aparece sola al agregarla a `TENANT_LABELS` o al tener filas.
- **Panel por sistema**: dentro de una marca hay una fila "Sistema" (Todos + un botón por sistema; usa el filtro `systems`). Con UN solo sistema el Panel muestra sus datos propios en vez de los genéricos:
  - **Ruleta**: giros, jugadores, costo, premio promedio y mayor, premios grandes; distribución de giros y costo por premio; giros por jugador.
  - **Racha**: reclamos, jugadores, completaron la racha (día 7), autos entregados, costo; embudo por día de racha (1 a 7) con premio por día.
  - **Trabajo**: técnicos, turnos (`sesion_id`), reparaciones pagadas y sin pago, reparaciones por turno, tiempo de reparación y de turno; reparaciones por falla y por antena, histogramas de duración, motivo de salida y reparaciones por turno.
  - **Trabajo Popeyes**: trabajadores (cocineros y repartidores), turnos (de `popeyes_minijuego_sesiones`), pedidos cocinados, entregas, rutas completadas, pedidos por turno, duración del turno y costo; comparativo por rol, combos más pedidos, pedidos por tienda, destinos del reparto, rutas completadas vs sin completar, pedidos por turno y duración de turnos.
  - **Códigos Popeyes**: códigos entregados (WEB vs SALÓN), mix de salón, jugadores del minijuego y conversión a código (jugadores del periodo que recibieron su código en el mismo rango).
  - Se mantienen los gráficos que aplican a todos (nuevos vs recurrentes, heatmap, retención, tabla de eventos). Los sistemas sin `profile` (o varios a la vez) usan el panel genérico.
- Filtros globales (fechas con presets o **Elegir días** en un calendario, clientes, sistemas, granularidad) reflejados en la URL: comparte el enlace.
- Los gráficos en el tiempo arrancan en el primer día con datos de las marcas y sistemas elegidos, aunque el rango empiece antes.
- **Línea de promedio** en los gráficos de actividad (cursor encima para ver el valor). Solo promedia periodos completos: no cuenta hoy ni semanas o meses cortados.
- KPIs con contador animado y variación vs. el periodo anterior de igual duración.
- Gráficos: eventos en el tiempo, por sistema, por cliente, ranking de flags, heatmap día × hora (hora de Perú).
- Tabla de eventos con orden, búsqueda y paginación en el servidor.
- Exportar CSV (eventos filtrados, tope de 50 000 filas) y PDF.
- Constructor de reportes: elige widgets, reordénalos (arrastrando o con flechas), ponles título, guarda y exporta a PDF/CSV. Los reportes se guardan en `localStorage` mediante `src/lib/storage.js`; para pasar a una tabla de Supabase basta con reemplazar ese objeto (misma interfaz async).

El PDF es un resumen (`src/lib/pdf.js`): cifras con su variación, promedios y récords, gráficos dibujados en el propio documento, distribuciones, retención y, si hay un solo sistema elegido, sus indicadores y desgloses. No incluye la lista de eventos: para eso está el CSV.

### Análisis para decidir sobre flags
- **Costo de premios:** total, premio promedio por giro, promedio diario y proyección mensual (ritmo diario × días del mes). Solo cuenta sistemas con `valueIsCost: true` en `systems.js`.
- **Nuevos vs recurrentes** y **retención por cohortes** (día 1/3/7/14/30 exactos). La "primera actividad" se calcula sobre todo el historial de la tabla.
- **Comparar A/B:** dos clientes, sistemas o flags lado a lado (usuarios, eventos, eventos por usuario, costo) con prueba z de dos proporciones sobre la retención a 1 día. Avisa si la muestra es pequeña (<30 usuarios).
- **Alertas** (umbrales en `src/config/alerts.js`): el script lleva más de 12 h sin enviar eventos, o un cliente cayó más de 40% ayer frente a su promedio de 7 días.
- **Vistas guardadas** de filtros (botón "Vistas"), **clic en gráficos** para filtrar por cliente o sistema, **modo TV** (`?tv=1`, se actualiza cada minuto) y línea punteada del periodo anterior.

- **Anotaciones:** en la gráfica de tiempo, "+ Anotar" marca una fecha con una nota (numerada, con línea punteada). Salen también en el PDF y el CSV. Hoy se guardan en el navegador de cada persona (`src/lib/storage.js`); para compartirlas entre el equipo hay que pasar ese almacenamiento a una tabla de Supabase.

### Modo demo con `.env` presente
`npm run dev:demo` fuerza los datos simulados aunque tengas credenciales. En demo, el cliente "Bebidas Demo" simula una caída ayer para que veas la alerta.

## Futura vista de cliente (preparada, no construida)

- Cada usuario cliente tendrá `app_metadata = {"role":"client","tenant":"<id>"}`. Las políticas de `04_rls.sql` y las RPC (`SECURITY INVOKER`, vista `security_invoker`) ya filtran por ese tenant en el servidor, así que un cliente no puede ver datos de otro aunque manipule la URL.
- La UI ya trabaja con filtros de cliente y widgets desacoplados (`src/components/widgets.jsx`): la vista de cliente será una selección fija de widgets y sistemas, sin sidebar de administración ni constructor.
- Pendiente cuando llegue el momento: leer el rol del JWT para elegir la vista y definir qué widgets ve cada cliente.

## Estructura

```
src/config/systems.js   registro de sistemas y etiquetas
src/lib/                supabase, queries (RPC), demo, aggregate, export, storage, filtros, fechas
src/hooks/hooks.js      filtros en URL, carga asíncrona
src/components/         layout, filtros, KPIs, gráficos, tabla, constructor de reportes
sql/                    scripts para revisar y aplicar a mano
scripts/gen-view.mjs    genera la vista SQL desde la config
```

## Configuración (nombres, colores, tabs, usuarios, alertas)

Página **Configuración** del menú. Solo los **admin** la editan; los lectores ven "Mi cuenta". Para activarla en Supabase, una sola vez:

1. En `sql/08_configuracion.sql` cambia `TU_CORREO` por tu correo y ejecútalo en el SQL Editor. Crea la tabla `dashboard_settings` y te hace admin. Cierra sesión y vuelve a entrar.
2. Supabase -> Edge Functions -> Deploy a new function -> Via Editor. Nómbrala `admin-users`, pega `supabase/functions/admin-users/index.ts` y despliega. Es la que crea usuarios y cambia roles (usa la clave secreta del servidor, que nunca va en la web). Si el panel muestra un error 401 de JWT, desactiva "Verify JWT with legacy secret" en la función: ella misma valida la sesión.

Ocultar el tab de un cliente o sistema no borra ni excluye sus datos. En modo demo todo se guarda en el navegador y los usuarios son ficticios.
