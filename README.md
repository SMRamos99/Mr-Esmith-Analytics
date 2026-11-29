# Perú City · Analytics

Dashboard interno de Ludiq para analizar los eventos (flags) que los scripts del juego de Roblox "Perú City" envían a Supabase. Multitenant y multisistema; preparado para una futura vista limitada por cliente.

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

## Esquema real encontrado (Fase 0)

Solo existe `public.entel_ruleta_giros` (0 filas al momento de revisar): `evento_id uuid PK`, `jugador_hash text`, `premio_soles int` (250/500/1000/2000/3500/5000), `fecha_peru date`, `creado_en timestamptz`. Restricción única `(jugador_hash, fecha_peru)` = un giro por jugador al día. RLS activado y **sin políticas**.

Supuestos que de ahí salen (están en `src/config/systems.js` y en los SQL):
- No hay columna de cliente: el tenant es la constante `entel`.
- No hay columna de evento ni de flag: evento = `giro`; el "flag" mostrado es el premio (`S/ 250`...).
- No hay sesiones: una sesión = par usuario-día único.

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

Después asigna el rol a tu usuario (instrucciones dentro de `04_rls.sql`) y vuelve a iniciar sesión. Si el juego inserta con la anon key, esas inserciones no funcionarán con RLS sin política de INSERT; deben usar service_role o una Edge Function.

## Registrar un sistema nuevo

1. Agrega una entrada a `SYSTEMS` en `src/config/systems.js` (`id`, `label`, `table` y mapeo de columnas; opcionales para flag, valor y sesión).
2. `npm run gen:sql` regenera `sql/02_vista_eventos.sql` con una rama por sistema.
3. Aplica ese SQL, y agrega la política RLS de la tabla nueva en `04_rls.sql`.

Los filtros, KPIs, gráficos, tabla y reportes toman los sistemas de ahí; no hay que tocar la UI.

## Funciones

- Filtros globales (fechas con presets, clientes, sistemas, granularidad) reflejados en la URL: comparte el enlace.
- KPIs con contador animado y variación vs. el periodo anterior de igual duración.
- Gráficos: eventos en el tiempo, por sistema, por cliente, ranking de flags, heatmap día × hora (hora de Perú).
- Tabla de eventos con orden, búsqueda y paginación en el servidor.
- Exportar CSV (eventos filtrados, tope de 50 000 filas) y PDF.
- Constructor de reportes: elige widgets, reordénalos (arrastrando o con flechas), ponles título, guarda y exporta a PDF/CSV. Los reportes se guardan en `localStorage` mediante `src/lib/storage.js`; para pasar a una tabla de Supabase basta con reemplazar ese objeto (misma interfaz async).

En el PDF los gráficos principales (tiempo, nuevos vs recurrentes, costo, sistemas, clientes y heatmap) van como imagen; el resto, como tablas. Si exportas un reporte, los widgets deben estar visibles en la vista previa para capturarse como imagen.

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
