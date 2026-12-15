# Fase 3: pedidos repetidos e innecesarios

Medición del 15/12/2026 sobre `revision-claude` en `8272a8b`. El backend de referencia es `backend-preview` en `d08cc28`.
Solo se midió y se diagnosticó. No se cambió nada en `src/`.

## 1. Cómo se midió

**Sobre builds de producción**, servidos con `vite preview`. No se usó `npm run dev`, porque StrictMode monta todo dos veces y duplicaría cada pedido.
`vite preview` hereda `server.proxy` de `vite.config.js`. Se comprobó: `GET http://localhost:4180/api/v1/public/celebrations` devolvió los datos de preview.

Medidor: `scripts/pedidos/medir.mjs <baseUrl> <publico|panel> <salida.json>`. Usa Playwright con el Chrome instalado (`CHROME_PATH`), porque falta el Chromium de la versión actual de Playwright.

- **Por paso**, cuenta `MÉTODO /path?query`. Quita `/api/v1`, cambia los ids (uuid, cuid, numéricos) por `{id}` y ordena la query. Anota el estado HTTP de cada respuesta.
- **Guard:** usa `context.route('**/api/**')`. Todo lo que no sea GET, HEAD u OPTIONS se **aborta** y queda en `abortados`. Va activado siempre, salvo en modo panel con `PERMITIR_ESCRITURAS=1`, y eso solo contra el backend falso.
- **Paso medido:** acción, `networkidle`, 1,2 s de espera y de nuevo `networkidle`.
- **Público:**
  - Carga completa con contexto nuevo (Redux vacío) en 23 rutas y 5 detalles.
  - Recorrido SPA en una sola pestaña con `pushState` + `popstate`, para ver si se vuelve a pedir lo que ya está en Redux.
  - Si preview da un 5xx suelto, el paso se repite (hasta 2 veces) y queda marcado `reintentos`.
- **Panel:** en cada sección se mide la carga completa, abrir "+ Nuevo…" y cerrarlo, abrir "Editar…"/"Ver" y cerrarlo, cada pestaña, ir a Inicio y volver por el menú. Al final hay un recorrido SPA completo por el menú, ida y vuelta.

Builds y comandos (Git Bash, desde `frontend/`):

```bash
export MSYS_NO_PATHCONV=1   # SIN esto Git Bash convierte VITE_API_URL=/api/v1 en "C:/Program Files/Git/api/v1"
cp dist/stats.html /tmp/stats.bak   # el visualizer escribe dist/stats.html aunque cambie --outDir

# Público y panel sin mocks (los dos builds son iguales: cambia solo el proxy al servirlos)
VITE_API_URL=/api/v1 VITE_USE_MOCKS=false VITE_COMMUNITY_MOCKS=false VITE_NOVEDADES_MOCKS=false \
VITE_CONFERENCIAS_MOCKS=false node node_modules/vite/bin/vite.js build --outDir dist-medicion-publico
# Panel con mocks (como INFORME-NOCHE §5)
VITE_API_URL=/api/v1 VITE_USE_MOCKS=true VITE_COMMUNITY_MOCKS=true VITE_NOVEDADES_MOCKS=true \
VITE_CONFERENCIAS_MOCKS=true node node_modules/vite/bin/vite.js build --outDir dist-medicion-panel
cp /tmp/stats.bak dist/stats.html

# Servidores (cada uno en su terminal)
node node_modules/vite/bin/vite.js preview --outDir dist-medicion-publico --port 4180 --strictPort   # → preview (solo GET)
node scripts/e2e/backend-falso.mjs                                                                    # :8787
API_PROXY_TARGET=http://localhost:8787 node node_modules/vite/bin/vite.js preview --outDir dist-medicion-panel   --port 4181 --strictPort
API_PROXY_TARGET=http://localhost:8787 node node_modules/vite/bin/vite.js preview --outDir dist-medicion-publico --port 4182 --strictPort

# Mediciones
export CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"
node scripts/pedidos/medir.mjs http://localhost:4180 publico docs/revision/pedidos/despues-publico.json
curl -X POST http://localhost:8787/__reset
node scripts/pedidos/medir.mjs http://localhost:4181 panel docs/revision/pedidos/despues-panel.json
curl -X POST http://localhost:8787/__reset
node scripts/pedidos/medir.mjs http://localhost:4182 panel docs/revision/pedidos/despues-panel-sin-mocks.json
curl -X POST http://localhost:8787/__reset
PERMITIR_ESCRITURAS=1 node scripts/pedidos/medir.mjs http://localhost:4181 panel docs/revision/pedidos/despues-panel-guardar.json
# Al terminar: cortar los 4 procesos por PID (netstat -ano | grep LISTEN | grep -E ':(4180|4181|4182|8787) ')
# y borrar dist-medicion-*.
```

JSON crudos del "antes", en `docs/revision/pedidos/`:

| Archivo | Qué mide |
|---|---|
| `antes-publico.json` | Sitio público contra preview |
| `antes-panel.json` | Panel con mocks de tienda, comunidad, novedades y conferencias, contra el backend falso |
| `antes-panel-sin-mocks.json` | Panel sin mocks contra el backend falso |
| `antes-panel-guardar.json` | Igual que `antes-panel.json`, más guardar una edición en 5 secciones |

### Limitaciones

- **Preview no tiene novedades, conferencias ni publicaciones de comunidad.** Los detalles (`/novedades/:slug`, `/conferencias/:slug`, `/comunidad/p/:slug`, `/comunidad/u/:username`) se midieron con slugs inventados. La página hace los mismos pedidos y termina en "no encontrado". Solo la tienda tenía un producto real.
- **Preview dio 502 sueltos** durante la primera pasada. Los pasos afectados se repitieron y la corrida final no tiene ninguno.
- **El backend falso no implementa** tienda, pedidos, comunidad, novedades (`/admin/books/:id/news`), conferencias ni `/users/auth/me`: responden 404.
  - En el panel sin mocks esas secciones se midieron solo en **cuántas veces** se pide cada endpoint, sin datos.
  - Por eso no se pudo medir "abrir editar" en Novedades, Tienda, Pedidos y Comunidad, ni los detalles de moderación: no hay filas para abrir.
- **Con mocks**, Novedades, Conferencias, Tienda, Pedidos y Comunidad no llaman al backend (0 pedidos). Sirven solo para el resto del panel.
- **Redes:** "+ Agregar red" está deshabilitado porque ya hay 3 redes, así que no se midió "abrir nuevo" ahí.
- **No hay admin de preview:** el panel nunca se probó contra preview.
- **Lo marcado "por código"** no se midió (por ejemplo, la búsqueda de la tienda tecla por tecla).

## 2. Resultado de lo que reportó el usuario

| Reporte | Resultado medido |
|---|---|
| Media llama 3 veces al mismo endpoint al cargar | **Refutado en el código actual.** `/admin/media` carga 1 vez. Antes de `4f0f6d1`, Inicio, Fiestas, Personas y Libros la pedían al entrar; ahora solo se pide al abrir un formulario (`useCargarAlAbrir`). Sigue habiendo recargas de media **después de guardar** (ver P7). |
| Redes llama a `/admin/social-links` (404) | **Refutado, ya está arreglado.** Hoy hace un solo `GET /public/social-links` (200) (`services/index.js:241-244`). Ojo: Inicio también lo pide (P5). |
| Novedades repite llamadas | **No se reprodujo dentro de una pantalla.** Público: `/public/books` + `/public/books/{id}/news`, 1 vez cada uno, y la vuelta por SPA no pide nada. Panel sin mocks: `/admin/books/{id}/news` 1 vez, pero **se vuelve a pedir en cada visita** (P5). El detalle público pide además el listado (P9). |
| Hay métodos equivocados | **Sí, 4 casos:** `PUT …/reorder` a rutas que el backend no tiene. Fallan con 404 y recién después se hace el PATCH que sí existe (P6). El resto de los métodos coincide con los `*.routes.ts`. |
| `/auth/me` dos veces | **Arreglado.** Hay 1 `/auth/me` por carga. En el panel sin mocks se suma 1 `/users/auth/me`, que sobra cuando `/auth/me` ya dio admin (P8). |

**Guard:** se abortaron **0** pedidos no-GET contra preview. El sitio público no escribe nada al cargar ni al navegar.

## 3. Tabla de repeticiones y pedidos innecesarios

"Veces" cuenta pedidos dentro de un mismo paso, o en la vuelta a una pantalla que ya tenía los datos.

| Pantalla | Endpoint | Veces antes | Veces después |
|---|---|---|---|
| Público `/comunidad` (carga completa) | `GET /public/celebrations?locale=es` | 2 | 1 |
| Público `/comunidad` (carga completa) | `GET /public/people/holiness?locale=es` | 2 | 1 |
| Público `/comunidad` (carga completa) | `GET /public/provinces` | 2 | 1 |
| Público `/comunidad` (SPA, viniendo de /mapa y /santos) | `GET /public/provinces` | 2 | 1 (la primera vez que hacen falta) |
| Público `/comunidad` (SPA, viniendo de /mapa y /santos) | `GET /public/celebrations` + `/public/people/holiness` (ya estaban en Redux) | 1 + 1 | 0 + 0 |
| Público `/tienda` → `/tienda/{id}` → `/tienda` (SPA) | `GET /public/products?locale=es` | 3 (1 por paso) | 1 |
| Público `/conferencias` → detalle → `/conferencias` (SPA) | `GET /public/conferences?locale=es` (404: no existe en el backend) | 3 | 0 (la ruta lleva a `/novedades`) |
| Público `/conferencias/{slug}` | `GET /public/conferences/{slug}` (404: no existe) | 1 | 0 |
| Público `/novedades/{slug}` (carga completa) | `GET /public/books/{id}/news` (listado para un detalle) | 1 | 1 (sin cambios: se usa para «relacionadas»; ya sin `?locale`) |
| Panel Comunidad, pestaña Denuncias (sin mocks) | `GET /admin/community/reports?page=1&pageSize=100` | 2 | 1 |
| Panel Comunidad, cada cambio de pestaña | estadísticas: `posts?pageSize=1` + `reports?pageSize=100` + `users?pageSize=100` | 3 por clic | 0 (queda 1: el listado de la pestaña) |
| Panel Inicio (cada visita) | 7 listados completos (`/admin/celebrations`, `people`, `timelines`, `videos`, `books`, `media`, `/public/social-links`) + 3 de estadísticas de comunidad + 1 conteo de pedidos | 11 | solo lo que no está en Redux (medido: 7 a 10 viniendo de una sección cargada de cero); en una segunda visita dentro del minuto y sin escrituras, 1 (el conteo de pedidos), por código |
| Panel, cualquier sección → Inicio → sección (SPA) | el listado de la sección (`/admin/celebrations`, `people`, …, `media`, `/public/social-links`, `/admin/books/{id}/news`, `/admin/conferences`, `/admin/products`) | 1 por visita, sin cambios | 0 (Novedades sigue en 1 contra el backend falso: da 404 y lo fallido no se guarda) |
| Panel Pedidos (cada visita) | `GET /admin/orders?…&status=X` ×4 (conteos) + `GET /admin/orders?page=1&pageSize=20` | 5 | 3 (2 conteos + listado); paginar o filtrar: 1 |
| Panel Tienda (cada visita) | `GET /admin/books` (solo para el selector del formulario) | 1 | 0 (se pide al abrir el formulario) |
| Panel Fiestas, guardar edición | `GET /admin/celebrations` + `GET /admin/media` después del PATCH | 2 | 0 |
| Panel Personas, guardar edición | `GET /admin/people` + `GET /admin/media` después del PATCH | 2 | 0 (1 si cambió el vínculo con el libro) |
| Panel Imágenes / Cronologías / Videos, guardar edición | `GET /admin/media` / `timelines` / `videos` después del PATCH | 1 | 0 |
| Panel Fiestas / Cronologías / Videos / fotos de una fiesta, reordenar (por código) | `PUT /admin/…/reorder` → 404 → PATCH uno por uno | 1 (404) | 0 (PATCH directo, por código) |
| Panel, carga completa (sin mocks) | `GET /users/auth/me` además de `/auth/me` (200) | 1 | 0 |

**Medición "después"** (fase 4, 15/12/2026, mismos comandos de §1 sobre `revision-claude` con las correcciones; JSON en `docs/revision/pedidos/despues-*.json`): 0 repeticiones dentro de un paso y 0 pedidos no-GET abortados contra preview. En el recorrido SPA del panel, volver a cualquier sección de contenido pide 0 (antes 1); Comunidad 4 → 1, Pedidos 5 → 3, Tienda 2 → 1. Guardar una edición (backend falso): solo el PATCH en Imágenes, Fiestas, Personas, Cronologías y Videos (antes 1 o 2 GET extra). La carga completa de `/admin` pasa de 13 a 12 pedidos (sin `/users/auth/me`). `/conferencias` ya no pide `/public/conferences`: redirige a `/novedades`.

Lo que está bien:

- Las páginas de Fiestas, Personas, Cronologías, Videos, Libros, Imágenes y Redes piden solo su listado al entrar. Fotos, libros y provincias se piden **una sola vez** al abrir el primer formulario.
- "Abrir editar" pide el detalle `/{id}` solo donde hace falta.
- En el público, `/mapa`, `/galeria`, `/santos`, `/francisco` y `/novedades` respetan la caché de `stale.js` al volver.

## 4. Problemas, causa y corrección propuesta

### P1. Comunidad pública pide fiestas, santos y provincias dos veces
**Medido:** en la carga completa de `/comunidad` salen 2× celebrations, 2× holiness y 2× provinces. Por SPA salen 2× provinces, más celebrations y holiness aunque ya estaban en Redux.

**Causa:** hay dos cachés que no se hablan.
- `hooks/useComunidad.js:34-38` (`useOpcionesComunidad`) despacha `fetchPublicCelebrations`, `fetchPublicPeople` y `fetchProvinces` contra Redux.
- `services/community/communityApi.js:155-162` (`catalogo()`) pide **por su cuenta** `/public/celebrations`, `/public/provinces` y `/public/people/holiness`, con una promesa de módulo, para traducir slugs ↔ ids. La llaman `fetchPosts` y `getPost` (`:553`, `:560-571`).

**Corrección:** que `catalogo()` no haga sus propios GET.
- Opción a: recibir los datos desde el store. Por ejemplo, un `catalogoDesde(getState)` que lea `celebrations.publicItems`, `provinces.items` y `people.publicItems`; los thunks de `communitySlice` le pasan `getState`, y antes despachan los tres fetch con su `condition`.
- Opción b (más simple): que los thunks de Redux (`celebrationsService.publicList`, `provincesService.list`, `peopleService.publicHoliness`) usen la misma promesa memorizada que `catalogo()`.

Ojo: `catalogo` usa `/public/people/holiness?locale=es` y `fetchPublicPeople` usa `?locale=es`. Es la misma URL, así que se puede compartir.

### P2. `fetchProvinces` no tiene `condition` ni estado `loading`
**Causa:** en `redux/slices/provincesSlice.js:5-14` el thunk no tiene `condition`. Además, el slice (`:19-29`) no maneja `pending`, así que `status` queda en `"idle"` mientras el pedido está en curso. Entonces la guarda `if (provincesStatus === "idle")` de `useComunidad.js:37` no evita un segundo despacho si dos componentes montan a la vez (`PaginaComunidad` y `PaginaPublicar`/`PaginaMiCuenta`). Tampoco lo evita `AdminCelebrationsPage.jsx:275`.

**Corrección:** agregar `.addCase(fetchProvinces.pending, s => { s.status = "loading" })` y `condition: (_, {getState}) => shouldFetchPublic(getState().provinces.status, getState().provinces.lastFetchedAt)`, más `lastFetchedAt` en `fulfilled`. Así se puede quitar la guarda manual del hook.

### P3. La tienda pública vuelve a pedir todo el catálogo en cada pantalla
**Medido:** por SPA, `/tienda` → `/tienda/{id}` → `/tienda` hace 3× `GET /public/products`.

**Causa:**
- `redux/slices/shopSlice.js:28-38`: `fetchShopProducts` no tiene `condition`. Las categorías sí la tienen (`:20-25`).
- `shopSlice.js:40-49` + `services/shop/shopApi.js:184-188`: `fetchShopProduct` pide **la lista entera** (el backend no tiene ficha por slug) aunque ya esté en `state.shop`.
- `features/tienda/PaginaTienda.jsx:29-31`: el efecto depende de `q` y `categoria`, y el backend no filtra (`shopApi.js:178-182` filtra en el cliente). Por código, sin medir: cada búsqueda vuelve a pedir el catálogo completo. `validateCart` (`shopApi.js:190`) también pide la lista.

**Corrección:**
- Pedir el catálogo una sola vez: `condition` con `shouldFetchPublic(productsStatus, productsFetchedAt)` y sin parámetros.
- Filtrar `q`/`categoria` con un selector memoizado en `PaginaTienda`, sin volver a despachar.
- En `fetchShopProduct`, buscar primero en `state.shop.products` con `condition` o con `getState` dentro del thunk. Si no está, recién ahí ir a la API.

### P4. Conferencias públicas llaman a un endpoint que el backend no tiene y lo reintentan en cada visita
**Medido:** `GET /public/conferences` y `/public/conferences/{slug}` dan **404** en preview. Por SPA, la lista se pide 3 veces en 3 pasos.

**Causa:**
- `.env.production` tiene `VITE_CONFERENCIAS_MOCKS=false`, y `backend-preview` no tiene módulo de conferencias (no hay ninguna `conference` en `src/modules`).
- `shouldFetchPublic` (`redux/stale.js:16`) reintenta siempre que `status === "failed"`.
- `features/conferencias/PaginaConferencias.jsx:271-274`: el detalle despacha también `fetchConferencias()` (el listado para "relacionadas").

**Corrección:** es un tema de producto (ver memoria "Conferencias y recorridos": falta el contrato del socio). Mientras no exista el endpoint, hay dos opciones:
- dejar Conferencias detrás de una capacidad (`CONFERENCIAS_CAPS.backend = false`) que oculte la sección y no llame;
- o, en `stale.js`, no reintentar un `failed` con `status 404` hasta que pase el TTL (guardar `lastFetchedAt` también en `rejected`).

### P5. El panel vuelve a pedir los listados en cada visita, e Inicio baja todos los listados para mostrar contadores
**Medido:** Inicio hace 7 GET de listados completos más 3 de estadísticas de comunidad y 1 de pedidos, **cada vez** que se entra. Cada sección vuelve a pedir su listado al volver por el menú, aunque nada cambió.

**Causa:**
- `admin/pages/AdminHomePage.jsx:76-86` despacha 9 thunks sin condición.
- Los thunks de admin no tienen `condition`: `fetchAdminCelebrations` en `celebrationsSlice.js:25-34`, y lo mismo `fetchAdminPeople`, `fetchAdminTimelines`, `fetchAdminVideos`, `fetchAdminBooks`, `fetchAdminSocial`, `fetchAdminMedia` (`mediaSlice.js:5-14`) y `fetchAdminNovedades`.
- Cada página los despacha en un `useEffect([dispatch])` al montar: `AdminMediaPage.jsx:93-95`, `AdminSocialPage.jsx:83-85`, `AdminNovedadesPage.jsx:101-103`, `AdminCelebrationsPage.jsx:270-272`, `AdminPeoplePage.jsx:279-281`, `AdminBooksPage.jsx:283-285`.

**Corrección:** agregar una caché corta de admin, por ejemplo `ADMIN_STALE_MS = 60_000` en `stale.js`.
- `condition` en cada `fetchAdmin*` que no pida si `status === "loading"`, o si `succeeded` y fresco.
- Un argumento `{ force: true }` para el botón "Actualizar" y para después de guardar, si se mantiene.
- Inicio: mostrar contadores con lo que ya está en Redux y pedir solo lo que falta. A mediano plazo, pedirle al socio un `GET /admin/stats`.

### P6. Reordenar llama primero a `PUT …/reorder`, que no existe (método y ruta equivocados)
**Causa (por código):** el backend no tiene ninguna ruta `PUT …/reorder` (ver `celebration.routes.ts`, `timeline.routes.ts`, `video.routes.ts`). Cada reordenamiento da un 404 seguro antes del fallback:
- `services/index.js:89-104`: `PUT /admin/celebrations/reorder`.
- `services/index.js:113-128`: `PUT /admin/celebrations/{id}/images/reorder`.
- `services/index.js:173-185`: `PUT /admin/timelines/reorder`.
- `services/index.js:196-215`: `PUT /admin/videos/reorder`.

**Corrección:** hacer lo mismo que `4f0f6d1` hizo con Redes: quitar el `try { PUT /reorder }` e ir directo a `reordenarConPatch` (o al PATCH en dos fases de videos). Como hoy `displayOrder` es UNIQUE en celebrations, conviene usar también `reordenarConPatch` (a 10000+i y después a i), y no el PATCH directo a `i` de `:97-101`.

### P7. Recargas después de guardar que no hacen falta
**Medido** con `antes-panel-guardar.json`, contra el backend falso:

| Sección | Después del PATCH |
|---|---|
| Fiestas | `GET /admin/celebrations` + `GET /admin/media` |
| Personas | `GET /admin/people` + `GET /admin/media` |
| Imágenes | `GET /admin/media` |
| Cronologías | `GET /admin/timelines` |
| Videos | `GET /admin/videos` |

**Causa:** los reducers `update*.fulfilled` ya reemplazan el ítem con la respuesta del PATCH:

| Slice | Línea |
|---|---|
| `mediaSlice.js` | 67 |
| `celebrationsSlice.js` | 113 |
| `peopleSlice.js` | 160 |
| `timelinesSlice.js` | 100 |
| `videosSlice.js` | 98 |

Aun así, las páginas vuelven a despachar el listado:

| Página | Línea | Qué vuelve a pedir |
|---|---|---|
| `AdminCelebrationsPage.jsx` | 733-734 | listado y media |
| `AdminPeoplePage.jsx` | 574-575 | listado y media |
| `AdminMediaPage.jsx` | 209 | media |
| `AdminTimelinesPage.jsx` | 532 | listado |
| `AdminVideosPage.jsx` | 286 | listado |
| `AdminBooksPage.jsx` | 566 | listado |

Además, `AdminMediaPage.jsx:153` (tras subir) y `AdminSelectorMedia.jsx:161` vuelven a pedir toda la biblioteca, aunque `uploadMedia` devuelve las fotos nuevas.

**Corrección:**
- Sacar esos `dispatch(fetchAdmin…())` posteriores a guardar cuando la respuesta del PATCH/POST trae el objeto completo. Hay que confirmarlo en el contrato: el backend devuelve el recurso en PATCH.
- Media: agregar `uploadMedia.fulfilled` al slice para sumar las fotos nuevas a `items` y no recargar.
- Fiestas y Personas: no recargar media si no se subió ninguna foto.

### P8. Panel: `/users/auth/me` aunque `/auth/me` ya dio admin
**Medido (sin mocks):** `GET /auth/me` 200 + `GET /users/auth/me` en cada carga completa.

**Causa:** `admin/components/RequireAuth.jsx:21-24` despacha los dos en paralelo.

**Corrección:** despachar `fetchUserMe()` solo si `checked && !admin`, es decir, cuando la sesión del panel no existe. Hay que sumar `admin` a las dependencias. En el sitio público `/users/auth/me` va 1 vez por carga (`components/layout/Layout.jsx:22`), lo cual es correcto.

### P9. Comunidad del panel: estadísticas en cada pestaña, y Denuncias pide lo mismo dos veces
**Medido (sin mocks):** cada clic de pestaña repite los 3 GET de estadísticas. En "Denuncias", `GET /admin/community/reports?page=1&pageSize=100` sale 2 veces.

**Causa:**
- `admin/pages/AdminCommunityPage.jsx:26-28`: `useEffect(() => dispatch(fetchCommunityStats()), [dispatch, activa.id])`. Depende de la pestaña.
- `communityApi.js:711-716` (stats) y `:777` (listado de denuncias) piden **la misma URL**.

**Corrección:**
- Quitar `activa.id` de las dependencias y recargar stats solo después de una acción de moderación (aprobar, rechazar, descartar).
- Que `fetchReports` actualice `stats.openReports` con su resultado (mismo dato) en el reducer, o que stats reutilice el resultado de reports si es reciente.

### P10. Otros pedidos mejorables (prioridad baja)
- **Pedidos** (`AdminOrdersPage.jsx:108-111`, `shopApi.js:404-414`): cada carga hace 4 conteos de `pageSize=1`, uno por estado, más el listado. Además vuelven a pedirse en cada visita (P5). Se puede pedir al socio los totales por estado en la respuesta de `/admin/orders`.
- **Tienda del panel** (`AdminShopProductsPage.jsx:283`): `fetchAdminBooks()` se pide al entrar, pero solo lo usa el formulario. Conviene `useCargarAlAbrir`, como en Fiestas y Personas.
- **Novedades del panel** (`novedadesApi.js:31-48`): para saber el id del libro pide `/public/books` aunque el panel ya tenga `/admin/books`. Pasa una vez por sesión (promesa memorizada), así que es menor.
- **Detalle de novedad público** (`features/libro/PaginaNovedades.jsx:203-204`): en carga directa pide también el listado (para "relacionadas"). Es aceptable. Con caché, la navegación SPA no lo repite.
