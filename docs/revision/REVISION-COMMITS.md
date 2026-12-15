# Revisión de commits anteriores (fase 5, revisor independiente)

Rango: `fase-2..revision-claude` en `9f22834`… `10dba21` (58 commits), juzgados contra **backend-preview `d08cc28`**
(`../backend-preview`), no contra los documentos ni los mensajes de commit. Fecha: 15/12/2026.

Rutas del backend abreviadas: `celebration.repository.ts` = `backend-preview/src/modules/celebrations/celebration.repository.ts`, etc.
`schema.prisma` = `backend-preview/prisma/schema.prisma`.

**Resultado: 49 CONSERVAR · 9 CORREGIR · 0 REVERTIR.** Siete commits de corrección (`0e63acf` corrige tres commits y también completa a 725617a):
`13b4063`, `94e52d8`, `0e63acf`, `3bfe901`, `70b75f6`, `1c526d5`, `8bda7de`.

Antes de cada corrección: `npm run lint` (0/0), `npm run build` OK y `npm run contrato:verificar` con exit 0 (0 diferencias).
Al final: `scripts/e2e/panel-contenido.mjs` dio 22/22 y `panel-simulacion.mjs` 5/5 contra el backend falso, sin errores de consola.

## Tabla

| commit | qué hizo | ¿correcto según backend-preview? (evidencia) | decisión | acción |
|---|---|---|---|---|
| aeda952 | Etapa 1: FTPS en el deploy, proxy de desarrollo, sesión del panel vencida (401 → /ingresar), Idempotency-Key por intención en cancelar y reintegrar, borrador por usuario y seguimiento del pago | La clave va en el header `Idempotency-Key` y tiene que ser UUID (`commerce.routes.ts:94-96, 108-110`; `commerce.service.ts:30-40`). Con la misma clave, el reintegro ya guardado vuelve con 201 (`commerce.service.ts:366-368`), **aunque esté FAILED** (`:411-418`). El panel mostraba éxito igual. | CORREGIR | `8bda7de` |
| 248b831 | Etapa 2: paginación en el servidor (pedidos, cola, usuarios), denuncias sin N+1, CommunityTabs partido, errores en castellano | `adminOrderQuerySchema` page/pageSize≤100/status (`commerce.schemas.ts:31-68`); cola (`post.schemas.ts:67-68`); usuarios con `search` min 1 (`community-admin.schemas.ts:3-7`; el front manda undefined si está vacío); denuncias con `hasMore` (`report-moderation.routes.ts:24-34`) | CONSERVAR | — |
| 973d964 | Documentación de la revisión | Solo docs | CONSERVAR | — |
| 20071be | Componentes compartidos del panel; los thunks guardan code/status/details | El sobre de error es `{error:{code,message,details}}` (`shared/http/validate.ts:13-17`) | CONSERVAR | — |
| b9b2215 | Reordenar cronologías y fotos de una fiesta en dos pasadas | Lo de las dos pasadas es correcto: `@@unique([celebrationId, displayOrder])` en `schema.prisma:291` y `displayOrder @unique` en `:387`. Pero la base era **fija en 10000**: si un intento se cortaba a mitad, el siguiente chocaba (409) | CORREGIR | `0e63acf` |
| 01a433e | Mensajes en castellano por código de error | Todos los códigos existen en el backend. Nota: en cronologías, un `UNIQUE_CONSTRAINT` también puede venir de `code` o `displayOrder` y se muestra como slug repetido (menor) | CONSERVAR | — |
| 642be40 | Selector de fotos, subida con arrastrar y soltar, Borrador/Publicado | Los límites de 5 fotos y jpeg/png/webp coinciden (`media-upload.middleware.ts:19-28`). Pero el backend corta por el **Content-Length de todo el multipart**, no por la suma de archivos (`:12-17`): entre ~3,95 y 4 MB el front dejaba subir y volvía un 413 | CORREGIR | `70b75f6` |
| 0711d3d | Formulario de Fiestas más simple, con autocompletado | Los tipos de fecha cumplen el superRefine (`celebration.schemas.ts:37-55`); las fechas van `YYYY-MM-DD` (`shared/http/schemas.ts:7-11`); fotos y libros por sus rutas (`celebration.routes.ts:70-124`) | CONSERVAR | — |
| 69a184a | Personas: el vínculo con el libro se cambia con PATCH, sin borrar y recrear | `PATCH /admin/books/{id}/people/{personId}` existe (`book.routes.ts:72-87`); el UNIQUE de número se revisa solo si cambia (`book.service.ts:197-210`). No validaba el tope SmallInt: se agregó en `13b4063` | CONSERVAR | (tope en `13b4063`) |
| 8c9c961 | Cronologías sin código técnico y con fechas automáticas | Hitos con `YYYY-MM-DD`; `dateDescription` ≤100 caracteres; `code` que cumple `^[A-Z0-9_]+$`. Los hitos se reemplazan enteros (`timeline.repository.ts:53-58`) y el front solo los manda si se tocaron | CONSERVAR | — |
| 1e77295 | Videos: se pega el link y el título sale de YouTube (oEmbed) | `sourcePublishedAt` es `z.iso.datetime()` sin offset (`video.schemas.ts:13-17`): verificado con Zod 4.5, acepta `…Z` y rechaza `-03:00`. El front siempre manda `…Z`. Reenvía las traducciones en inglés | CONSERVAR | — |
| e6b55ae | Guardar ya no borra las traducciones al inglés | El PATCH con `translations` las reemplaza todas: hace deleteMany y después create (`celebration.repository.ts:139-146`, `people.repository.ts:88-89`, `timeline.repository.ts:53-58`, `video.repository.ts:25`, `book.repository.ts:95-96`). Bug: el estado con las originales no se limpiaba al abrir otro registro ni se llenaba si fallaba el GET del detalle | CORREGIR | `94e52d8` |
| 0b6d92e | Etiqueta del campo con `htmlFor` y aria | Sin impacto en el backend | CONSERVAR | — |
| 2fb840e | Backend falso y recorrido automático del panel (solo pruebas) | Script de pruebas; no toca `src/` | CONSERVAR | — |
| 06593f7 | Redes: editar manda `displayOrder` y la URL normalizada | `displayOrder` es obligatorio en el upsert (`social.schemas.ts:6`), así que antes daba 400 siempre | CONSERVAR | — |
| 6eb6523 | Prueba de redes: acepta la URL sin www | Solo el script | CONSERVAR | — |
| a1bd25b | Progreso (docs) | Solo docs | CONSERVAR | — |
| 144e37a | Formulario de Libros (autores, personas, fiestas, fotos) | Rutas y UNIQUE bien (`schema.prisma:746, 776-777, 794-795`). Las listas se reemplazan solo si se tocaron (`book.repository.ts:95-102`). **Bug:** el número provisorio `100000+i` no entra en `displayNumber SmallInt` (`schema.prisma:804`), y Zod no lo frena (`book.schemas.ts:49`) | CORREGIR | `13b4063` |
| faf59d8 | Formulario de Imágenes | `takenYear` 1800-2200 y no se puede borrar (`media.schemas.ts:8`). Los textos se vacían con `''` (`media.repository.ts:66-90`). DELETE devuelve 409 `MEDIA_IN_USE` si la foto está en uso (`media.service.ts:65-75`) | CONSERVAR | — |
| a5be395 | Formulario de Novedades | Body `strictObject` {title, body, status, gallery} (`book-news.schemas.ts:10-39`); `BOOK_NEWS_BODY_REQUIRED` (`book-news.repository.ts:101-110`) | CONSERVAR | — |
| 0db558e | Producto de la tienda (libro): precio y medidas en formato AR, SKU automático | El precio sale `"15000.00"`, que cumple `money` (`product.schemas.ts:3-7`). El PATCH **siempre** manda `isActive` (`ProductoLibroForm.jsx:92`), así que no lo pisa el `default(false)` (ver detalle) | CONSERVAR | — |
| 231a9e1 | Formulario de Conferencias | Inerte: no hay backend y está escondido (`fc8b3f0`) | CONSERVAR | — |
| 11093f9 | Progreso + recorrido de las pantallas simuladas | Docs y script | CONSERVAR | — |
| 2305f0e | Inicio con accesos directos; columna "Actualizado" | Lee `updatedAt`, que existe en todos los modelos de contenido | CONSERVAR | — |
| 694be7c | Celular y accesibilidad básica | Solo UI | CONSERVAR | — |
| 6a39e89 | Filtro por estado (Novedades, Conferencias), en el cliente | La lista admin de novedades no pagina (`book-news.repository.ts:112-119`) | CONSERVAR | — |
| 725617a | useAdminCrud + ModoOrdenar (Videos) | Refactor fiel. Pero "Deshacer" archivar no miraba si el PATCH se rechazaba, y ModoOrdenar no recargaba después de un error | CORREGIR | `3bfe901` (+ recarga en `0e63acf`) |
| 29265aa | Fiestas y Cronologías usan ModoOrdenar | `Celebration.displayOrder` no es único (`schema.prisma:175`): una sola pasada alcanza | CONSERVAR | — |
| d128715 | Textos del formulario de producto (simulación) | Solo texto | CONSERVAR | — |
| 67f78b9 | Informe de la noche | §5: "admin@prueba.com, cualquier contraseña" sigue valiendo con el backend falso (probado, ver Auth) | CONSERVAR | — |
| 75ab8fd | Workflow: publicar `revision-claude` en preview | Se dispara con push a esa rama (en esta auditoría no se hizo push). No toca `src/` | CONSERVAR | — |
| 222942b | Registro: el usuario se valida recién al crear la cuenta | El backend responde 409 `USERNAME_TAKEN` (`shared/http/error-handler.ts:39-46`) y el front marca el campo | CONSERVAR | — |
| 4f0f6d1 | /auth/me una sola vez; Redes sin GET /admin ni /reorder; carga perezosa; stock en castellano | No hay GET admin de redes ni /reorder (`social.routes.ts:16-32`). El upsert es por `platform` (`social.repository.ts:12-15`). La lista pública se invalida en el CDN al escribir (`social.routes.ts:11-12`, `cache-invalidation.ts`). La reordenación de redes repetía la base fija 10000 | CORREGIR | `0e63acf` |
| 9f22834 | Traspaso (docs) | Solo docs | CONSERVAR | — |
| 711fb3b | Backend falso toma los esquemas de backend-preview | Script | CONSERVAR | — |
| 8272a8b, 2b7767d, 8115864, 335a666, cb05778, 637737a | Auditoría: avance, verificación de afirmaciones, medición "antes", contrato, inventario y `contrato:verificar` | Verificado: `contrato:verificar` exit 0 con 0 diferencias. Las 7 excepciones de `excepciones.json` son falsos positivos reales (`validarLibro` exige medidas y precio, `ProductoLibroForm.jsx:63-85`). Afirmaciones comprobadas en el código: cuentas de comunidad siempre USER (`community-auth.repository.ts:14, 24`); no hay `PUT …/reorder`; PREPARING/SHIPPED/DELIVERED nunca se asignan; el 429 del login de admin sale en texto plano (`auth.routes.ts:30-35`, sin handler) | CONSERVAR | — |
| fc8b3f0 | Conferencias detrás de `CONFERENCIAS_CAPS` | No existe nada en el backend (`app.ts:154-182`). Quedan escondidas en rutas públicas, panel, menú y `NAV_LIBRO` | CONSERVAR | — |
| 6705c3f | Reordenar con PATCH de displayOrder (sin `PUT …/reorder`) | Correcto: los PATCH son parciales (`celebration.schemas.ts:85-91, 132-138`, `timeline.schemas.ts:56-61`, `video.schemas.ts:26-31`). Pero arrastraba la base fija 10000 | CORREGIR | `0e63acf` |
| bfdf98e | Detalle público de novedades sin `status`/fechas ni `?locale` | Lista pública `id,title,slug,publishedAt,coverImage`; detalle `+body,images` (`book-news.repository.ts:45-50, 151-162`) | CONSERVAR | — |
| 04019fc | RequireAuth solo con /auth/me; fuera la rama "cuenta de comunidad ADMIN" | La comunidad solo crea y autentica `role: "USER"` (`community-auth.repository.ts:14, 24, 233`); el admin solo `role: "ADMIN"` (`auth.repository.ts:4-13`). Simulación: ver Auth | CONSERVAR | — |
| 614798b | Provincias con `condition`, loading y lastFetchedAt | Mismo TTL público (5 min, `redux/stale.js:4`); si falla, se vuelve a pedir | CONSERVAR | — |
| 8e234ae | Comunidad pública: fiestas, santos y provincias una sola vez (`getCompartido`) | Si falla, la promesa se olvida (`compartidos.js:13-17`), así que no queda el error cacheado. El TTL de 5 min se suma al de Redux (peor caso ~10 min viejo); el CDN ya cachea 3 h (`cache-control.ts:24-36`) | CONSERVAR | — |
| 3aef725 | Tienda pública: catálogo una vez y filtro en el navegador | `GET /public/products` no pagina ni filtra (`product.repository.ts:34-39`, `product.schemas.ts:59-61`) | CONSERVAR | — |
| 47726d1 | Archivar marca ARCHIVED en vez de sacar el ítem | El DELETE archiva y devuelve 204 en los cinco recursos (`celebration.repository.ts:202-206`, `people.repository.ts:92-96`, `book.repository.ts:98-102`, `timeline.routes.ts:62-69`, `video.routes.ts:42-49`), y `listAdmin` no filtra | CONSERVAR | — |
| 34d4b47 | Caché de listados del panel (`condicionAdmin`) + `{force:true}` | Un pedido que falla deja `at=null` y se reintenta (`stale.js:52-56`). Cualquier escritura OK en `/admin` invalida todos los listados (`apiClient.js` `registrarEscritura`), así que lo que cambia en otra sección (libros vistos desde personas, fotos en uso) se ve al entrar | CONSERVAR | — |
| 979f152 | Sin recargar después de guardar si el reducer ya actualiza | create/update devuelven el mismo `include` que `listAdmin` (`celebration.repository.ts:27-29, 145-148`; `people.repository.ts:27-29, 89`; `timeline.repository.ts:24-26, 60-63`; `video.repository.ts:8-9, 26`; `book.repository.ts:27-29, 95`). Recarga cuando hay subrutas (personas del libro, vínculo persona-libro, galería: `refreshCelebrationDetail`) | CONSERVAR | — |
| 8b88545 | Comunidad del panel: estadísticas una vez y denuncias sin pedido doble | Comparte la promesa solo mientras está en curso (`communityApi.js` `paginaDeDenuncias`). Moderar actualiza los conteos en el reducer | CONSERVAR | — |
| f441ae8 | Tienda del panel pide los libros al abrir el formulario | Sin impacto en el contrato | CONSERVAR | — |
| 19d8056 | apiClient: 429 sin JSON → RATE_LIMIT_EXCEEDED; el ingreso no lo confunde | `adminLoginLimiter` sin handler responde texto plano (`auth.routes.ts:30-35`); los limitadores de comunidad mandan JSON (`:46-57`). Cuerpos no JSON → `message`; 204 → `null` (`apiClient.js`) | CONSERVAR | — |
| 9276813 | Pedidos: conteos solo al entrar o después de una acción; esconde PREPARING/SHIPPED/DELIVERED | Esconderlos es correcto (enum `schema.prisma:71-80`; nadie los asigna). Pero quedó "Pago rechazado", que no filtraba nada, y el backend deja un pago rechazado como **CANCELLED + REJECTED** (`commerce.service.ts:265-270`) | CORREGIR | `1c526d5` |
| 65b8853 | Auditoría: fase 4, medición "después", FALTA-EN-BACKEND | Verificado: contrato limpio (exit 0) | CONSERVAR | — |
| 21b1aaf | CI: lint, build y `contrato:verificar` en cada push o PR | Sin secretos, no despliega. Usa el contrato commiteado (no necesita backend-preview) | CONSERVAR | — |
| 10dba21 | Cómo actualizar el contrato (docs) | Solo docs | CONSERVAR | — |

(44 filas CONSERVAR, una de ellas agrupa los 6 commits de auditoría: 49 CONSERVAR. Más 9 CORREGIR: 58 commits.)

## Detalle de cada CORREGIR

### 144e37a → `13b4063`: número provisorio fuera de SmallInt
`sincronizarPersonas` usaba `displayNumber: 100000 + i` como paso intermedio cuando dos o más personas se intercambiaban el número.
- `BookPerson.displayNumber` es `@db.SmallInt` (`schema.prisma:804`, máximo 32767) y `book.schemas.ts:49` no pone tope. El PATCH pasaba Zod (verificado con Zod 4.5) y fallaba en Postgres: un 400 `DATABASE_ERROR` (`error-handler.ts:54-62`) con las bajas ya hechas.
- El backend falso no tiene SmallInt, por eso el recorrido e2e pasaba.
- **Corrección:** los provisorios van de 32767 para abajo, salteando los números en uso.
- **Tope ≤ 32767** en páginas, edición, número de la persona, número del mapa y capítulo (`schema.prisma:514-515, 786-787, 804-805`), en Libros y también en Personas (`69a184a`).

### e6b55ae → `94e52d8`: traducciones de otro registro
El backend reemplaza todas las traducciones, por eso hace bien en reenviar las de los otros idiomas. Pero en Fiestas, Personas y Cronologías el estado con las originales (`detalle` / `traduccionesOriginales`) no se limpiaba en `openEdit`, y en el `catch` (falla del `GET /admin/{x}/{id}`) no se llenaba. Eso dejaba dos casos:
- Si se había abierto antes A, se mandaba el inglés de A dentro de B (choca con `@@unique([locale, slug])` o pisa).
- Si no se había abierto nada, se borraba el inglés de B.

**Corrección:** limpiar al empezar. En el `catch`, usar el ítem del listado: `listAdmin` incluye `translations` y, en fiestas, `schedules.translations` (`celebration.repository.ts:11-15`).

### b9b2215, 6705c3f, 4f0f6d1 → `0e63acf`: base provisoria fija en 10000
Con UNIQUE en el orden (fotos de una fiesta, cronologías, videos y redes: `schema.prisma:291, 387, 485, 822`), si un reordenamiento se cortaba a mitad quedaban filas en 10000+i. El siguiente intento chocaba en la primera pasada (409) y el orden quedaba trabado. Además ni ModoOrdenar ni Redes recargaban después del error.

**Corrección:**
- La base queda por encima del mayor `displayOrder` actual (mínimo 10000). Las páginas pasan la lista completa del panel o las fotos de la fiesta.
- Si falla, se recarga.

### 725617a → `3bfe901` (y recarga en `0e63acf`)
`restaurar()` devuelve la acción de Redux, y un PATCH rechazado no tira. El deshacer de archivar fallaba en silencio: por ejemplo, volver a PUBLISHED con datos que `assertPublishable` rechaza (`celebration.service.ts:205-210`). Ahora muestra el error.

### 642be40 → `70b75f6`: margen bajo 4 MB
`MAX_BYTES_SUBIDA` pasa a 4 MB − 64 KB, porque `rejectOversizedUpload` mide el Content-Length de todo el multipart (`media-upload.middleware.ts:12-17`). El texto al usuario sigue diciendo 4 MB.

### 9276813 → `1c526d5`: "Pago rechazado"
- **Filtro:** pide `?paymentStatus=REJECTED` (acepta ese valor: `commerce.schemas.ts:44-55`).
- **`aEstado`:** CANCELLED o PENDING_PAYMENT con pago REJECTED pasa a `payment_rejected`. Así el comprador ve "El pago fue rechazado / Intentar de nuevo" en `PaginaResultado`.
- El resumen público trae `payment.status` (`commerce.repository.ts:258-268`).

### aeda952 → `8bda7de`: reintegro FAILED mostrado como éxito
Si Mercado Pago falla, el backend guarda el reintegro FAILED o PROCESSING y responde error (`commerce.service.ts:410-418`). La clave se conserva porque fue un 5xx. Al reintentar, el backend devuelve ese mismo reintegro con 201 (`:366-368`).

**Corrección:** se mira `status` en la respuesta:
- FAILED da error, y el próximo intento usa una clave nueva.
- PROCESSED muestra "Reintegro hecho".
- Cualquier otro estado muestra "queda en proceso".

(Nota: en el mensaje de `8bda7de` las líneas dicen 397-406; las correctas son 410-418.)

## Productos: la trampa de `isActive`
Está confirmada con Zod 4.5.4 (`base.partial().parse({sku:"a"})` → `{"isActive":false,"sku":"a"}`): `updateProductSchema = base.partial()` con `isActive: z.boolean().default(false)` (`product.schemas.ts:26, 38-42`). `validate` reemplaza `req.body` por lo parseado (`validate.ts:19-23`). O sea, **cualquier PATCH sin `isActive` desactiva el producto**.

Los dos PATCH de producto del front lo mandan:
- editar: `aBodyLibro` → `isActive: f.isActive`, `ProductoLibroForm.jsx:92`;
- sacar de la venta: `{ isActive: false }`, `shopApi.js` `archiveProduct`.

El stock va por `POST /:id/inventory-adjustments`, no por PATCH. Los demás `.default()` de books, news, celebrations, people, timelines y videos están solo en el `.extend()` del create y no afectan al PATCH. Si mañana se agrega otro PATCH de producto, **tiene** que mandar `isActive`.

## Auth, panel y modo simulación
- Las cuentas de la comunidad nunca son ADMIN, y `/users/auth/me` no sirve para el panel: la comunidad solo trabaja con `role: "USER"` (`community-auth.repository.ts:14, 24, 65, 233`) y el login admin solo con `role: "ADMIN"` (`auth.repository.ts:4-13`). `04019fc` es correcto.
- **Simulación (probado en vivo, 15/12):** con `backend-falso.mjs` + `VITE_*_MOCKS=true`, se abrió `/admin` → `/ingresar` y se probaron tres ingresos:

  | Ingreso | Resultado |
  |---|---|
  | `admin@prueba.com` con contraseña `x` | entra al panel |
  | `admin@prueba.com` con `peregrina2026` | entra al panel (la comunidad simulada da INVALID_CREDENTIALS y cae al login de admin) |
  | `maria@prueba.com` (cuenta de comunidad) | "Sin acceso al panel" |

  `panel-simulacion.mjs` dio 5/5 y `panel-contenido.mjs` 22/22.
- **Lo que se perdió:** antes se podía "entrar" al panel solo con los mocks, sin ningún backend, usando la cuenta simulada `admin@prueba.com` con rol ADMIN. Pero esa sesión no existía para `/admin/*`: todo daba 401 y las listas de contenido salían vacías, como decía el README anterior. Además enseñaba un contrato falso, porque una cuenta de comunidad nunca es ADMIN.
- **Decisión: no restaurarla.** Para probar el panel en simulación hay que levantar el backend falso, que no necesita base de datos (`scripts/e2e/README.md` §3, `INFORME-NOCHE.md` §5; los dos siguen siendo correctos).
- Detalle: un navegador con el `localStorage` de la simulación anterior puede conservar la cuenta vieja `u-admin`. Con la contraseña `peregrina2026` entraría como comunidad y vería "Sin acceso al panel". Se arregla con "Reiniciar datos" de la simulación o borrando el `localStorage`.

## Caché: ¿quedan datos viejos?
- **Panel:** cualquier escritura OK en `/admin` invalida todos los listados (`condicionAdmin` compara con `getUltimaEscrituraAdmin`). Por eso lo que cambia en otra sección se ve al entrar a ella: libros en personas, fotos en uso en fiestas, fiestas de un libro. Un pedido fallido no queda cacheado (`at=null`).
- **Panel con mocks:** las escrituras de la tienda, la comunidad, novedades y conferencias simuladas no pasan por `api()` y no invalidan. No importa, porque sus reducers ya aplican el cambio.
- **Público:** 5 min en Redux, más 5 min de `getCompartido` en fiestas, santos y provincias, más 3 h del CDN de Vercel, que el backend invalida por tag al escribir. Un admin que edita y abre "Ver en el sitio" en la misma pestaña puede ver datos de hasta ~10 min. Ya pasaba antes con el TTL de Redux: no se cambia.

## Fuera de los commits revisados (ya estaba en `fase-2`; se anota, no se corrige acá)
- `AdminNovedadesPage.jsx:111, 270`: con el backend real la lista admin no trae imágenes (`book-news.repository.ts:16-25`), así que cada fila dice "0 fotos" (viene de 839feb07).
- `shopApi.js:34-37` y `PaginaCheckout.jsx:94`: el respaldo de la Idempotency-Key no es UUID. Solo pasa fuera de un contexto seguro (HTTP que no sea localhost); en producción, con HTTPS, se usa `crypto.randomUUID()`.
- `AdminVideosPage.jsx:250-253`: al editar se reenvía el `displayOrder` de Redux. El PATCH es parcial y no hace falta mandarlo. Si Redux estuviera desactualizado podría chocar con el UNIQUE; es poco probable, porque después de reordenar se recarga.
- `AdminCelebrationsPage`: reordenar con un filtro de estado puesto reordena solo las filtradas. No hay UNIQUE, así que no falla, pero quedan números repetidos.
- Personas (`69a184a`): al cambiar de libro primero quita y después agrega. Si el alta falla, se pierde el vínculo viejo.
- `deploy-donweb.yml` (aeda952): ahora exige que el certificado FTPS coincida con `FTP_SERVER`. Solo se puede comprobar en un deploy real.

## Sin probar en vivo (y por qué)
No hay base de datos local (Docker sin motor, sin Postgres) ni admin de preview. Lo siguiente se juzgó leyendo services, repositories, `schema.prisma` y `migrations/`:
- **Reemplazo de traducciones y listas anidadas** (deleteMany + create) en fiestas, personas, cronologías y hitos, videos y libros.
- **UNIQUE de orden:**
  - Los provisorios de dos pasadas (`0e63acf`).
  - El SmallInt de `displayNumber` y su provisorio (`13b4063`). El backend falso no modela SmallInt ni UNIQUE de base.
- **Upsert de redes por `platform`** y la reordenación en dos fases.
- **Foto principal única:** *(corregido por el coordinador)* sí hay índices únicos parciales en la base: `celebration_images_one_primary`, `person_images_one_primary` y `timeline_event_images_one_primary` (`prisma/migrations/20260909000000_initial/migration.sql:764-766`; ninguna migración posterior los borra). Además, el repository desmarca la anterior en una transacción (`celebration.repository.ts:163-167, 181-185`). Mandar dos principales da 409; bajo concurrencia, uno de los dos guardados falla en vez de dejar dos. Sin probar en vivo.
- **Pedidos:**
  - Cancelación y reintegros con Idempotency-Key.
  - Estados CANCELLED + REJECTED.
  - El filtro `paymentStatus=REJECTED`.
  - El 201 del reintegro repetido.

  Hacen falta Mercado Pago y una base; el backend falso no tiene tienda.
- **Límite de 4 MB por Content-Length:** el backend falso aplica la suma de archivos, no el Content-Length.
- **Tienda, comunidad y novedades contra el backend real:** el backend falso no las tiene; se probaron solo con las simulaciones del front.
