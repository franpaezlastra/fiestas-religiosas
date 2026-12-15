# Verificación de afirmaciones sobre el backend

- **Backend usado:** `backend-preview/`, rama `preview`, commit `d08cc28` ("Trigger preview deployment"). Tiene el mismo código que `b81eb7f`, que es el que citan los documentos. Árbol limpio.
- **Método:** lectura de código (routes, schemas, services, repositories, `prisma/schema.prisma`, migraciones, `.github/workflows`). **No hay base de datos local ni backend corriendo.** Todo lo que depende de la base real (transacciones, `deleteMany` + `create`, índices UNIQUE, `upsert`) está **verificado leyendo el código, sin probar en vivo**.
- **Pruebas aisladas de Zod:** para confirmar cómo Zod trata `.partial()`, `.default()`, `.optional()` sin `.nullable()` y las claves desconocidas, instalé `zod@4.4.3`, la misma versión del `package.json` del backend, en una carpeta temporal fuera del repo. Corrí los esquemas tal como están en el código. En la tabla figura como "Zod aislado". En `backend-preview` no se instaló nada.
- **En vivo:** solo GET públicos a `api-preview` (`/public/social-links`, `/public/celebrations`, `/public/provinces` con `Origin: https://preview.fiestasreligiosas.com`).
- Rutas de evidencia relativas a `backend-preview/`. Si no se dice otra cosa, `src/modules/...`.
- Los esquemas que usa el backend falso del front (`../referencia-backend-fase2`) son **idénticos** a los de preview en celebraciones, personas, cronologías, videos, libros, redes y media (comparados con `diff`). El backend falso valida solo con Zod. **No** reproduce los índices de la base ni las validaciones de los services. Eso explica el veredicto PARCIAL del #8 de INFORME-NOCHE.

---

## 1. `frontend/docs/AGENT_HANDOFF.md` (vigente)

### Tabla §2 y detalles

| # | Afirmación | Veredicto | Evidencia | En vivo |
|---|---|---|---|---|
| 2.1 | `CHECKOUT_FRONTEND_NOT_CONFIGURED` (502) sale de `mercado-pago.client.ts` `createOrder` cuando falta `CHECKOUT_FRONTEND_URL` | VERDADERA | `commerce/mercado-pago.client.ts:113-118`. `ExternalSourceError` responde 502 (`shared/errors/app-error.ts:49-53`). El JSON `{"error":{"code":"CHECKOUT_FRONTEND_NOT_CONFIGURED","message":"Checkout frontend URL is not configured"}}` mide exactamente 105 bytes, igual que el `content-length` informado | no |
| 2.2 | 409 "El pago venció" (`CHECKOUT_EXPIRED`) al reusar la `Idempotency-Key` de una orden vencida | VERDADERA | `commerce/commerce.service.ts:141-150` (`CHECKOUT_EXPIRED` y `CHECKOUT_NOT_ACTIVE`) | no |
| 2.5a | El backend solo tiene POST y DELETE en `/admin/social-links` y GET en `/public/social-links` | VERDADERA | `social/social.routes.ts:16,25,34`; montaje en `app.ts:149-153,178`. `GET /admin/social-links` con sesión de admin da 404 `ROUTE_NOT_FOUND` (`shared/http/error-handler.ts:7-8`); sin sesión da 401, porque `socialRouter.use(authenticate)` corre antes | no |
| 2.5b | `PUT /admin/social-links/reorder` no existe | VERDADERA | No hay ruta PUT en `social.routes.ts` | no |
| 2.5c | Reordenar en dos fases con POST (upsert) | VERDADERA (premisas) | `upsert` por `platform`: `social/social.repository.ts:7-16`. `platform @unique` y `displayOrder @unique`: `prisma/schema.prisma:820,822` y `migrations/20260909000000_initial/migration.sql:606,609`. `displayOrder` es obligatorio en el POST (`social/social.schemas.ts:6`) | no (GET público sí: devuelve `displayOrder`) |
| 2.7a | Enum `INITIAL_STOCK, RESTOCK, RESERVATION, RELEASE, MANUAL_ADJUSTMENT, RETURN` | VERDADERA | `prisma/schema.prisma:110-117` | no |
| 2.7b | Textos "Reserved for order …", "Released reservation for order …", "Initial stock" | VERDADERA | `commerce/commerce.repository.ts:138,222`; `products/product.repository.ts:57` | no |
| 2.7c | Número de pedido `FR-YYYY-XXXXXXXX` (la regex `/FR-\d{4}-[A-Z0-9]+/` lo encuentra) | VERDADERA | `commerce/commerce.service.ts:166-168`: año UTC y 8 caracteres hex en mayúsculas | no |
| 2.7d | "Para los tipos automáticos (`INITIAL_STOCK`, `RESERVATION`, `RELEASE`, `RETURN`) se muestra … con el número de pedido" | PARCIAL | `INITIAL_STOCK` trae el texto fijo "Initial stock", sin pedido. **Ningún código crea movimientos `RETURN`**: aparece solo en el enum, y un reintegro no devuelve stock. Ajuste manual: `RESTOCK` si es positivo y `MANUAL_ADJUSTMENT` si es negativo, con el motivo del admin (`products/product.repository.ts:90-93`) | no |

### §5 Suposiciones no verificadas

| # | Afirmación | Veredicto | Evidencia | En vivo |
|---|---|---|---|---|
| 1 | Variables de Vercel (`CHECKOUT_FRONTEND_URL`, token y secreto de MP); que falte `CHECKOUT_FRONTEND_URL` se deduce del código de error; que el token sea de prueba | NO VERIFICABLE EN CÓDIGO | El código sí confirma que ese error **solo** sale cuando `getEnv().CHECKOUT_FRONTEND_URL` es `undefined` (`mercado-pago.client.ts:113-118`); la variable es opcional (`config/env.ts:17`). Dato útil: si faltara `MERCADO_PAGO_ACCESS_TOKEN`, el error **no** sería `MERCADO_PAGO_NOT_CONFIGURED`. `accessToken()` se evalúa dentro del `try` del `fetch`, y el `catch` lo convierte en `MERCADO_PAGO_ERROR` "Mercado Pago could not be reached" (`mercado-pago.client.ts:45-80`) | no |
| 2 | La variable no se toma por falta de redeploy o por estar en otro ambiente | NO VERIFICABLE EN CÓDIGO | El código es compatible con esa hipótesis: el env se lee una vez y queda en memoria por instancia (`config/env.ts:56-57`), así que sin una instancia nueva no cambia | no |
| 3a | Cron `expire-orders`: existe `.github/workflows/expire-orders.yml` | VERDADERA | Corre `cron: "7,22,37,52 * * * *"` (cada 15 min) contra `https://api-preview.../internal/jobs/expire-orders` con `CRON_SECRET`. Que se ejecute de verdad no es verificable: GitHub solo corre los `schedule` del branch por defecto y necesita el secreto | no |
| 3b | `ORDER_EXPIRATION_MINUTES` desconocido | PARCIAL | El valor de Vercel no se ve. En el código el default es **30** (máx. 1440) (`config/env.ts:18-23`) | no |
| 3c | Con `ExternalSourceError` (como `CHECKOUT_FRONTEND_NOT_CONFIGURED`) no se libera la reserva; solo con `MercadoPagoRequestError` `definite` | VERDADERA | `commerce/commerce.service.ts:122-131`. `definite` = 4xx que no sea 429 (`mercado-pago.client.ts:93-99`). Las reservas que quedan se liberan con el job (`commerce.service.ts:456-479`, solo si la orden no tiene `providerOrderId`) | no |
| 4 | MP "puede rechazar" `localhost` con `auto_return: "all"` / URL de vuelta = `new URL("/compra/resultado", CHECKOUT_FRONTEND_URL)` | Lo de MP: NO VERIFICABLE EN CÓDIGO. La URL: VERDADERA | `mercado-pago.client.ts:119,140-145` (la misma URL para success, pending y failure, con `auto_return: "all"`) | no |
| 5 | `/users/auth/register` siempre crea `role USER` y ningún endpoint crea admins ni cambia roles | VERDADERA | `auth/community-auth.repository.ts:79-82` (`role: "USER"`). `updateCommunityUserSchema` es `strictObject` y solo admite `canPublishDirectly` (`users/community-admin.schemas.ts:20-22`). Los admins solo se crean con `prisma/seed.ts:46-51` | no |
| 6 | `/public/community/users/:username` no tiene límite de pedidos | VERDADERA | `app.ts:160-164` (solo `preventSharedCache`); `users/profile.routes.ts:49-57` no tiene `rateLimit`. No hay limitador global | no |
| 7 | Registro: 10 intentos cada 15 min por IP (`byIp(10, 15*60_000)`), y cómo arma la clave `loginRateLimitKey` | VERDADERA | `auth/auth.routes.ts:45-58,130-138`. Clave: con `VERCEL=1` usa el primer IP de `x-vercel-forwarded-for`, si no `req.ip`, pasado por `ipKeyGenerator` (IPv6 agrupado por subred) (`auth/auth-rate-limit.ts:4-13`). Ojo: el contador queda en memoria de cada instancia; en Vercel el límite es por instancia, no global | no |
| 8 | Dos logins: con `/auth/login`, o con una cuenta de `/users/auth/login` cuyo `/users/auth/me` traiga `role: "ADMIN"` | **FALSA** (la segunda vía no existe) | `/users/auth/me` **nunca devuelve `role`**: `sessionUser` no lo selecciona (`shared/auth/session.ts:13-22`; `auth/community-profile-response.ts:5-13`). Además, el login de Comunidad filtra `role: "USER"` (`auth/community-auth.repository.ts:12-31`) y `me` también (`community-auth.service.ts:60-66`). Una cuenta ADMIN que entra por `/users/auth/login` recibe `INVALID_CREDENTIALS`. El admin usa otra cookie y otro middleware (`shared/auth/middleware.ts:6-15`) | no |
| 9a | No existen `GET /admin/social-links` ni `PUT /admin/social-links/reorder` | VERDADERA | ver 2.5a y 2.5b | no |
| 9b | `POST /admin/social-links` hace upsert por plataforma y `displayOrder` es UNIQUE | VERDADERA | `social/social.repository.ts:7-16`; `schema.prisma:820,822`; migración inicial `:606,609`. Con `CHECK display_order >= 0` (migración inicial). La fase 10000+i no choca con nada. Verificado leyendo código, sin probar en vivo | no |
| 10a | Textos de movimientos y formato del pedido | VERDADERA | ver 2.7b y 2.7c | no |
| 10b | Que `RETURN` exista "en la base" | PARCIAL | Existe en el enum (`schema.prisma:116`). **Ningún código lo escribe**, así que no va a aparecer | no |
| 10c | `inventory-movements` devuelve `type`, `quantityDelta`, `stockAfter`, `createdAt` | VERDADERA | Devuelve la fila completa más `admin {id,email}` y `orderId`, `reason`, con orden `createdAt desc`. Respuesta `{ data, pagination:{page,pageSize,total} }`, `pageSize` máx. 100 (`products/product.repository.ts:104-121`; `product.schemas.ts` `inventoryMovementQuerySchema`) | no |
| 11 | CORS acepta `https://preview.fiestasreligiosas.com` | VERDADERA en vivo. La configuración: NO VERIFICABLE EN CÓDIGO | Código: `cors({ origin: CORS_ORIGIN.split(","), credentials: true, exposedHeaders: ["Retry-After"] })` (`app.ts:91-97`); el default es `http://localhost:5173` (`config/env.ts:9`). En vivo: un GET con ese `Origin` devolvió `Access-Control-Allow-Origin: https://preview.fiestasreligiosas.com` | **sí** |
| 12 | La cuenta de Federico "no existe en preview", deducido de `INVALID_CREDENTIALS` | NO VERIFICABLE EN CÓDIGO | Los dos logins responden **el mismo** `INVALID_CREDENTIALS` si el email no existe, si la contraseña está mal, si el rol no corresponde y (en admin) si no está `ACTIVE` (`auth/auth.service.ts:8-19`; `community-auth.service.ts:25-28`). No se puede distinguir. Sin verificar el email, Comunidad responde `EMAIL_NOT_VERIFIED` (403) | no |
| 13 | Secreto `FTP_SERVER_DIR` | NO VERIFICABLE EN CÓDIGO | Es del front y no tiene relación con el backend | no |

---

## 2. `frontend/docs/revision/INFORME-NOCHE.md`

### §1.1 Los 11 errores: ¿la premisa sobre el backend es cierta?

| # | Afirmación | Veredicto | Evidencia | En vivo |
|---|---|---|---|---|
| 1 | "El PATCH con `translations` reemplaza todos los idiomas" (todas las pantallas de contenido) | VERDADERA (con excepción de Imágenes) | `Boolean(input.translations)` lleva a `deleteMany` de **todas** las traducciones y `create` de las enviadas, en una transacción: celebraciones (`celebrations/celebration.repository.ts:133-150`, `celebration.service.ts:221-224`), personas (`people/people.repository.ts:79-90`), cronologías (`timelines/timeline.repository.ts:46-65`), videos (`videos/video.repository.ts:18-25`), libros (`books/book.repository.ts:86-95`). Lo mismo pasa con las traducciones de una imagen de fiesta (`celebration.repository.ts:186-189`). **Excepción:** `PATCH /admin/media/:id` hace upsert solo de `es` y no toca `en` (`media/media.repository.ts:56-90`). Verificado leyendo código, sin probar en vivo | no |
| 2 | Redes: "faltaba `displayOrder`" (400) | VERDADERA | `social/social.schemas.ts:3-7`: `displayOrder: nonNegativeOrder`, sin `optional` (`shared/http/schemas.ts:12`) | no |
| 3 | "El esquema de update de libros saca las personas del PATCH sin avisar" | VERDADERA | `updateBookSchema = base.omit({ people: true }).partial()` (`books/book.schemas.ts:85-91`). `z.object` descarta en silencio las claves desconocidas (Zod aislado: `{title, people}` queda en `{title}`). Las personas van por `POST/PATCH/DELETE /admin/books/:bookId/people[/:personId]` (`book.routes.ts:60-100`) | no |
| 4 | "`GET /admin/books/:id` no existe" | VERDADERA | `book.routes.ts` tiene GET `/`, POST `/`, PATCH/DELETE `/:id` y las rutas de `people` y `news`. **No** hay GET `/:id`. Con sesión de admin da 404 `ROUTE_NOT_FOUND`. No hay `adminGet` en `book.service.ts` | no |
| 5 | Se borraban los epígrafes de las fotos del libro; el orden de fotos y autores es único por rol | VERDADERA | Si llega `images`, se borran **todas** las `BookImage` y sus traducciones (`caption`, `altText`) se recrean solo si vienen (`book.repository.ts:89-90`; `book.service.ts:57-66`). Únicos: `@@unique([bookId, imageRole, displayOrder])` y `@@unique([bookId, role, displayOrder])` (`schema.prisma:746,777`), más los índices de una sola COVER y BACK_COVER (migración inicial `:769-770`). Sin probar en vivo | no |
| 6 | "`CelebrationTranslation` no tiene `description`" | VERDADERA | `schema.prisma:190-204`: solo `name`, `slug` y `shortDescription`. El Zod descarta `description` en silencio (`celebration.schemas.ts:4-14`). **En vivo:** `translation` de `/public/celebrations` trae `id, celebrationId, locale, name, slug, shortDescription, createdAt, updatedAt` | **sí** |
| 7 | `@@unique(celebrationId, displayOrder)` en fotos de fiesta; `displayOrder` único en cronologías | VERDADERA | `schema.prisma:291` y `:387` (`Timeline.displayOrder @unique`). Además son únicos `TimelineEvent (timelineId, displayOrder)` `:428`, `Video.displayOrder` `:485` y `SocialLink.displayOrder` `:822`. **Celebration.displayOrder NO es único**, salvo entre destacadas (índice parcial `celebrations_featured_order`, migración inicial `:773`). Sin probar en vivo | no |
| 8 | "Se podían guardar **dos fotos principales**" (Personas, Cronologías) | PARCIAL | Zod lo acepta, pero la base **lo rechaza**: hay índices únicos parciales `person_images_one_primary` y `timeline_event_images_one_primary` (`migrations/20260909000000_initial/migration.sql:764-766`, nunca borrados). El PATCH de persona o cronología con dos `isPrimary: true` termina en 409 `UNIQUE_CONSTRAINT` y la transacción se deshace. **No se guardaba: fallaba.** Solo "se guardaba" en el backend falso. En fiestas, `POST/PATCH .../images` desmarca la anterior solo (`celebration.repository.ts:158-195`). Sin probar en vivo | no |
| 9 | Personas: cada guardado borraba y recreaba el vínculo con el libro; ahora PATCH | VERDADERA (premisa) | `PATCH /admin/books/:bookId/people/:personId` existe (`book.routes.ts:72-87`; `book.service.ts:193-215`). El PATCH de persona no acepta `bookAssociations` (`people/people.schemas.ts:81-87`) | no |
| 10 | Videos: editar perdía la hora de publicación | VERDADERA (premisa) | `sourcePublishedAt` es `z.iso.datetime()` (`videos/video.schemas.ts:13-17`) y en la base es `Timestamptz` (`schema.prisma:484`): guarda la hora | no |
| 11 | Media: `takenYear` es `optional` y no `nullable` en el PATCH; lo mismo `photographer` y `rightsHolder` | VERDADERA | `media/media.schemas.ts:4-16`. Zod aislado: `takenYear: null` da 400 (coerce a 0, menor que 1800); `photographer: null` da 400; `photographer: ""` se acepta y **guarda `""`**, no `null`. Mandar vacío funciona como dice el informe, pero queda un string vacío | no |

### Códigos y límites

| Afirmación | Veredicto | Evidencia |
|---|---|---|
| `MAP_COORDINATES_REQUIRED` | VERDADERA | `celebrations/celebration.service.ts:79-83`. Se pide con `status: PUBLISHED` y `showOnMap` sin lat/lng. Con publicar también aparecen `SCHEDULE_REQUIRED`, `PRIMARY_IMAGE_REQUIRED` y `SPANISH_TRANSLATION_REQUIRED` (`:58-84`) |
| `BOOK_COVERS_REQUIRED` | VERDADERA | `books/book.service.ts:83-90` (COVER **y** BACK_COVER) |
| `MEDIA_IN_USE` | VERDADERA | `media/media.service.ts:72` (409) |
| `BOOK_NEWS_BODY_REQUIRED` | VERDADERA | `books/book-news.repository.ts:101-109` |
| Límites de media: "5 fotos, 4 MB por subida" | VERDADERA | `media/media-upload.middleware.ts:5,21,30-34`; `media.routes.ts:35-37`. Son 4 MB **en total** por pedido, además de 4 MB por archivo. Errores: `MEDIA_UPLOAD_TOO_LARGE` 413 y `MEDIA_UPLOAD_LIMIT` 400 (`shared/http/error-handler.ts:23-33`). Ojo: los tipos que no son jpeg, png o webp **se descartan en silencio** (`fileFilter` con `callback(null,false)`) y no dan error |

### §4 Pedidos al backend

| Pedido | ¿Falta de verdad? | Evidencia |
|---|---|---|
| B21 `description` en `CelebrationTranslation` | Sí, falta | `schema.prisma:190-204` |
| B22 `GET /admin/books/:id` | Sí, falta | `book.routes.ts` (sin GET `/:id`) |
| B23 aceptar `takenYear: null` (y `null` en `photographer` y `rightsHolder`) | Sí, falta | `media.schemas.ts:7-9` |
| B16 `PUT .../reorder` (fiestas, cronologías, videos, redes, fotos de fiesta) | Sí, falta | No hay ninguna ruta `PUT` en `celebration.routes.ts`, `timeline.routes.ts`, `video.routes.ts` ni `social.routes.ts` |
| B17 `GET /admin/social-links` | Sí, falta | `social.routes.ts` |
| §1.2 "No hay ⛔: todo lo que el panel usa existe en el backend" | PARCIAL | Los `PUT .../reorder` no existen (B16). El panel funciona porque cae a PATCH o POST |

---

## 3. `frontend/docs/revision/PROGRESO.md`

### Fase 0.5 (notas sobre el backend)

| Fila | Afirmación | Veredicto | Evidencia |
|---|---|---|---|
| Fiestas: crear | `description` no existe | VERDADERA | ver INFORME #6 |
| Fiestas: publicar | `MAP_COORDINATES_REQUIRED` | VERDADERA | `celebration.service.ts:79-83` |
| Fiestas: editar | El PATCH reemplaza todas las traducciones | VERDADERA | ver INFORME #1 |
| Fiestas: galería | Agregar después de quitar o el PATCH de orden chocan con `@@unique(celebrationId, displayOrder)` | VERDADERA | `schema.prisma:291`. Sin probar en vivo |
| Personas | Dos principales, inglés borrado, vínculo recreado | PARCIAL | Inglés y vínculo: VERDADERA. "Dos principales": la base las rechaza (ver INFORME #8) |
| Cronologías | Orden de hitos único; dos principales; inglés de hitos | PARCIAL | `@@unique([timelineId, displayOrder])` `:428` VERDADERA. Inglés: los hitos se recrean enteros cuando llega `events` (`timeline.repository.ts:54-59`). "Dos principales": la base las rechaza |
| Cronologías: reordenar | `displayOrder @unique` | VERDADERA | `schema.prisma:387` |
| Videos | La fecha perdía la hora | VERDADERA | ver INFORME #10 |
| Redes | Faltaba `displayOrder` | VERDADERA | `social.schemas.ts:6` |
| Libros | `GET /admin/books/:id` no existe; el update saca las personas; inglés y epígrafes; orden por rol | VERDADERA | ver INFORME #3, #4 y #5 |
| Libros: personas | Intercambiar números choca con `@@unique(bookId, displayNumber)` | VERDADERA | Primero lo frena el service con 409 `BOOK_DISPLAY_NUMBER_IN_USE` (`book.service.ts:205-213`); además está el índice (`schema.prisma:813`) |
| Imágenes | 4 MB por subida; no se puede borrar el año | VERDADERA | ver los límites y el #11 |
| Novedades | `BOOK_NEWS_BODY_REQUIRED` | VERDADERA | `book-news.repository.ts:101-109` |

### "Falta en el backend"

| Fila | Veredicto | Evidencia |
|---|---|---|
| `description` en `CelebrationTranslation` | VERDADERA (falta) | `schema.prisma:190-204` |
| `GET /admin/books/:id` | VERDADERA (falta) | `book.routes.ts` |
| `PUT .../reorder` (5) | VERDADERA (falta) | ver B16 |
| `GET /admin/social-links` | VERDADERA (falta) | ver B17 |
| Vaciar `takenYear` | VERDADERA (falta) | `media.schemas.ts:8` |
| "Sesión de admin en la simulación" | **FALSA como pedido al backend** | Es un tema del mock del front. El mismo INFORME §4 dice "No es un pedido al backend" |

---

## 4. `frontend/docs/revision/CONTEXTO-REVISION.md`

### §4 Autenticación

| Afirmación | Veredicto | Evidencia |
|---|---|---|
| Dos sesiones separadas en cookies httpOnly | VERDADERA | `auth/auth.routes.ts:66-72` (admin) y `:103-106` (Comunidad); `shared/auth/middleware.ts` usa la cookie de admin |
| Cookie admin = `SESSION_COOKIE_NAME` | VERDADERA | El default es `fiestas_admin_session` (`config/env.ts:7`). Su valor en Vercel no se ve |
| Cookie Comunidad = `fiestas_user_session` | VERDADERA | `shared/auth/session.ts:5` |
| "El perfil de Comunidad **no** devuelve `role`" | VERDADERA | `shared/auth/session.ts:13-22`; `community-profile-response.ts:5-13` |
| "El login de Comunidad solo acepta usuarios `USER`" | VERDADERA | `community-auth.repository.ts:12-31` (`findForLogin` y `eligibleCommunityUser` con `role: "USER"`) |
| Roles `USER`/`ADMIN`; estados `ACTIVE`/`SUSPENDED` con `suspendedUntil` | VERDADERA | `schema.prisma:119-127`, `User` `:829-838` |
| Paso 3 del ingreso único: con `INVALID_CREDENTIALS` cae a `/auth/login` | VERDADERA (es el único camino real para un admin) | ver HANDOFF §5 #8 |

### §5.1 Formato de error

| Afirmación | Veredicto | Evidencia |
|---|---|---|
| `{ error: { code, message, details } }`; con Zod, `details` = issues | PARCIAL | Vale para `AppError` y Zod (`shared/http/error-handler.ts:10-20`; `shared/http/validate.ts:16`). **Excepción:** el 429 de `POST /auth/login` (admin) usa el handler por defecto de `express-rate-limit` (`auth.routes.ts:30-36`, sin `handler`), que responde **texto plano**, no `{error}`. Los demás 429 sí son JSON (`RATE_LIMIT_EXCEEDED`). Los errores de Prisma no conocidos dan `UNIQUE_CONSTRAINT` 409 o `DATABASE_ERROR` 400 (`error-handler.ts:54-62`) |

### §5.2 Tablas de endpoints (columna "Existe en back" y bodies)

| Fila | Veredicto | Evidencia |
|---|---|---|
| `GET /admin/celebrations/{id}` Sí | VERDADERA | `celebration.routes.ts:34-39` |
| `GET/PATCH/DELETE /admin/people/{id}` Sí | VERDADERA | `people.routes.ts` |
| `GET/PATCH/DELETE /admin/timelines/{id}` Sí | VERDADERA | `timeline.routes.ts:26-68` (más `DELETE /:id/permanent`) |
| **`GET/PATCH/DELETE /admin/books/{id}` con `adminGet` "Sí"** | **FALSA** (la parte GET) | No hay GET `/:id` en `book.routes.ts`. PATCH y DELETE sí existen. El front ya no llama `adminGet` de libros (`frontend/src/services/index.js`, `booksService` no lo tiene) |
| `PATCH/DELETE /admin/videos/{id}` (sin GET) | VERDADERA | `video.routes.ts` |
| `PUT .../reorder` "No" | VERDADERA | ver B16 |
| Videos: fallback en dos fases por un UNIQUE | VERDADERA | `schema.prisma:485` |
| `POST /admin/social-links` "Sí (upsert por plataforma)" | VERDADERA | `social.repository.ts:7-16` |
| `GET /admin/social-links` "No: cae a `/public/social-links`" | VERDADERA (el backend). Desactualizada (el front) | Desde `4f0f6d1` el front lee la pública directo |
| `POST /admin/books/{bookId}/people` y `DELETE …/{personId}` | VERDADERA | `book.routes.ts:60-100` |
| Novedades: todas existen; `archive` = PATCH `{status:"DRAFT"}` | VERDADERA | `books/book-news.routes.ts:17-68`. No hay DELETE y `status` solo admite `DRAFT\|PUBLISHED`. Los esquemas son `strictObject`, así que **una clave de más da 400**, no se descarta (`book-news.schemas.ts:10-39`) |
| `POST /admin/products` body `{bookId,sku,price,stock,weightGrams,isActive}` | **FALSA** | El backend pide `initialStock`, no `stock`. `stock` se descartaría en silencio y el stock inicial quedaría en 0. Además son **obligatorios** `heightCm`, `widthCm` y `lengthCm` (`products/product.schemas.ts:17-36`). El código del front ya manda lo correcto (`frontend/src/admin/components/shop/ProductoLibroForm.jsx:88-98`). El documento está mal, el código no |
| `PATCH /admin/products/{id}` "parcial" | PARCIAL (trampa del backend) | `updateProductSchema = base.partial()`, y `base` tiene `isActive: z.boolean().default(false)` y `currency .default("ARS")` (`product.schemas.ts:26,38`). Zod aislado: `PATCH {weightGrams:500}` se convierte en `{isActive:false, currency:"ARS", weightGrams:500}`. **Un PATCH parcial sin `isActive` desactiva el producto.** El front hoy siempre manda `isActive` (`ProductoLibroForm.jsx:92`) |
| `GET /admin/products/{id}/inventory-movements?page=1&pageSize=100` | VERDADERA | Máximo 100; responde `{data, pagination}` |
| Checkout: body `{items, customer:{email,firstName,lastName,phone}}` + `Idempotency-Key` | VERDADERA | `commerce/commerce.schemas.ts` (`createCheckoutSchema`); no hay dirección ni DNI |
| `POST /users/auth/register` → 201 `{emailVerificationRequired:true}` | VERDADERA | `auth.routes.ts:130-138`. El body es `strictObject` (`community-auth.schemas.ts:19-27`) |
| `POST /users/auth/login` → perfil `{id,email,username,displayName,emailVerifiedAt,bio,province,avatarUrl,hasPassword}` | VERDADERA | `session.ts:13-22` + `community-profile-response.ts` (sin `role`) |
| `GET /users/auth/me` → perfil o `null` | VERDADERA | `community-auth.service.ts:60-66` |
| `PATCH /me` `{displayName?,username?,bio?,provinceSlug?}` | VERDADERA | `users/profile.schemas.ts` (`strictObject`) |
| `POST /community/posts/{id}/images` máx. 6, 4 MB | VERDADERA | `maxPostImages = 6` (`community/post.schemas.ts:75`); el límite de subida es el mismo de 4 MB |
| Moderación: `GET /admin/community/reports/{postId}` y `dismiss`/`remove-content` | VERDADERA | `community/report-moderation.routes.ts` |

### §5.3 / §5.5

| Afirmación | Veredicto | Evidencia |
|---|---|---|
| §5.3 "Editar una publicación en revisión o rechazada: el back solo edita DRAFT y PUBLISHED" | VERDADERA | `community/post.repository.ts:345` |
| §5.3 Moderación: el back solo lista PENDING | VERDADERA | `post.repository.ts:476-487` |
| §5.3 Cambiar el estado del pedido: no hay endpoint | VERDADERA | `commerce.routes.ts` solo tiene `cancel` y `refunds` |
| §5.5 "El back expone y el front no usa: `GET /public/people/{slug}`, `DELETE /admin/timelines/{id}/permanent`, `PATCH /admin/books/{bookId}/people/{personId}`, `GET /admin/products/{id}`, likes de comentarios" | PARCIAL (desactualizada) | Las rutas existen (`people.routes.ts:86`, `timeline.routes.ts:54-61`, `book.routes.ts:72`, `product.routes.ts:49`). Pero el front **ya usa** `PATCH /admin/books/{bookId}/people/{personId}` (`frontend/src/services/index.js:235`) |
| §5.5 `/public/footer-links` y `/admin/footer-links` "solo en `main`" | VERDADERA para preview | No existen en `app.ts` de preview |
| §5.5 "El front llama y el back no tiene": reorder, `GET /admin/social-links`, conferencias | VERDADERA | ver B16 y B17; no hay módulo de conferencias |

### §6 Moderación y §7 Pedidos

| Afirmación | Veredicto | Evidencia |
|---|---|---|
| Estados `DRAFT → PENDING \| PUBLISHED`, `PENDING → PUBLISHED \| REJECTED`, `PUBLISHED → REMOVED` por denuncia | VERDADERA | `post.repository.ts:306-307` (submit), `:662` (approve/reject); `report.repository.ts:124-133` |
| `HIDDEN` existe pero "NO DETERMINADO qué lo activa" | Resuelto: **nada lo activa** | Está en el enum (`schema.prisma:134-141`) y ningún archivo de `src/` lo asigna |
| `canPublishDirectly` hace que el submit pase directo a `PUBLISHED`; se cambia a mano; no hay promoción automática | VERDADERA | `post.repository.ts:306-307`; `users/community-admin.schemas.ts:20-22`; no hay otra escritura |
| Cola ordenada por `updatedAt` ascendente | VERDADERA | `post.repository.ts:487` |
| El grupo de denuncias no trae `authorId` | VERDADERA | `report.repository.ts:53-55` (`postId, postTitle, commentId, commentExcerpt, reportCount, latestReportAt`) |
| Quitar contenido: publicación → `REMOVED`; comentario → `removedAt` | VERDADERA | `report.repository.ts:124-133` |
| §7 Estados del pedido `PENDING_PAYMENT … REFUNDED` | VERDADERA (enum) | `schema.prisma:71-80`. **Ningún código asigna `PREPARING`, `SHIPPED` ni `DELIVERED`.** Solo se usan `PAID`, `CANCELLED`, `EXPIRED` y `REFUNDED` |
| §7 Los pedidos sin pagar expiran por job y liberan el stock | VERDADERA | `commerce.service.ts:456-500`. Si hay orden en MP, primero la consulta o la cancela; si no sabe el estado, **mantiene** la reserva (`deferred`) |
| §7 No hay envíos ni dirección en el back | VERDADERA | `Order` (`schema.prisma:586-610`) tiene `shippingTotal` (default 0) pero no tiene dirección |

---

## 5. `docs/AGENT_HANDOFF.md` (raíz, histórico): qué ya no aplica a backend-preview

- **Sigue igual:** P0 "PATCH con `events: []` borra todos los hitos". `Boolean([]) === true` en `timeline.service.ts` (`events: Boolean(input.events)`), y el repository borra imágenes de hitos y hitos (`timeline.repository.ts:54-59`). Lo mismo con `schedules: []` en fiestas (`celebration.service.ts:223`), `images: []` en personas y `images/contributors/celebrations: []` en libros. Las publish rules (Celebration: `es` + horario + foto principal + coordenadas si `showOnMap`; Book: `es` + COVER + BACK_COVER; Person/Timeline/Video: `es`) **siguen vigentes**. "Videos/Books sin GET /:id admin": sigue igual.
- **Ya no aplica:** "`displayOrder` de PersonRole único global por rol". La tabla `person_roles` y el enum `PersonRole` se borraron en `migrations/20260916000000_refactor_person_classification`. Ahora hay `isFeatured` + `featuredDisplayOrder @unique` (único global entre destacados, con CHECK de pareja) y `canonizationStage`. Por lo mismo, `/public/people?role=` y "Roles + images en body" ya no existen: hay `/public/people/featured`, `/holiness` y `/:slug`.
- **Falso en preview:** la tabla dice `/admin/social-links` "GET, POST upsert, DELETE", pero **no hay GET admin**.
- **Parcialmente resuelto:** P0 #3 "metadata del libro en Celebration". `Celebration` sigue sin `bookNumber/region/...`, pero existe `BookCelebration` con `mapNumber`, `chapterNumber` y `pageReference` (`schema.prisma:782-796`).

---

## Contradicciones entre documentos

| # | Tema | Qué dice cada uno | Qué dice el código | Cuál estaba mal |
|---|---|---|---|---|
| C1 | `GET /admin/books/:id` | CONTEXTO §5.2: existe (`adminGet`, "Sí"). INFORME #4 y B22, PROGRESO y el HANDOFF de la raíz: no existe | No hay ruta (`book.routes.ts:26-100`) | **CONTEXTO** |
| C2 | Body de `POST /admin/products` | CONTEXTO §5.2: `stock`. Comentario de `shopApi.js:343` y `ProductoLibroForm.jsx:9`: `initialStock` y medidas | `initialStock` + `heightCm/widthCm/lengthCm` obligatorios (`product.schemas.ts:17-36`) | **CONTEXTO** |
| C3 | Login de admin con cuenta de Comunidad | HANDOFF §5 #8: posible, "no verificado", por eso se dejaron dos `me`. CONTEXTO §4: el perfil no devuelve `role` y el login solo acepta USER | Imposible (`session.ts:13-22`, `community-auth.repository.ts:12-31`) | **HANDOFF** (la suposición), CONTEXTO tenía razón |
| C4 | `PATCH /admin/books/{bookId}/people/{personId}` | CONTEXTO §5.5: el front no lo usa. INFORME #9: el front ahora usa PATCH | Existe; el front lo usa (`services/index.js:235`) | **CONTEXTO** (desactualizado) |
| C5 | Movimiento `RETURN` | HANDOFF §2 #7: lo cuenta entre los tipos automáticos con pedido. HANDOFF §5 #10: no sabe si existe | Está en el enum y nunca se escribe | Ninguno del todo. Sobra el caso `RETURN` en la vista |
| C6 | "Sesión de admin en la simulación" | PROGRESO: "Falta en el backend". INFORME §4: "No es un pedido al backend" | Es del mock del front | **PROGRESO** |
| C7 | "Todo lo que el panel usa existe" | INFORME §1.2: sí. INFORME §4 (B16, B17) y CONTEXTO §5.5: los reorder y `GET /admin/social-links` no existen | No existen | **INFORME §1.2** (frase demasiado amplia) |
| C8 | `GET /admin/social-links` | HANDOFF raíz: existe. CONTEXTO, INFORME y HANDOFF vigente: no | No existe | **HANDOFF raíz** |
| C9 | Dos fotos principales | INFORME #8 y PROGRESO: "se podían guardar". HANDOFF raíz: no lo menciona | La base las rechaza con 409 (índices parciales) | **INFORME/PROGRESO** (exagera: fallaba, no guardaba) |

---

## Consecuencias para el frontend

1. **Ingreso de admin por cuenta de Comunidad (FALSA, HANDOFF §5 #8).** `/users/auth/me` nunca trae `role`, así que en `frontend/src/admin/components/RequireAuth.jsx:19,23` (`user?.role === "ADMIN"` y `fetchUserMe()`) y en `frontend/src/features/comunidad/cuenta/PaginasAcceso.jsx:185,203` (`cuenta?.role === "ADMIN"`) esas ramas nunca se cumplen. La llamada extra a `/users/auth/me` del panel se puede sacar. Además, cada ingreso de admin primero gasta un intento del limitador de `/users/auth/login` (10 cada 15 min por IP) antes de caer a `/auth/login`. Si se mantiene el ingreso único, conviene ir directo a `/auth/login` cuando falla con `INVALID_CREDENTIALS`, como ya se hace, y no esperar `role`.
2. **CONTEXTO §5.2 libros y productos (FALSAS).** El código del front ya está bien (no llama `GET /admin/books/:id` y manda `initialStock` con las medidas). Hay que corregir el documento para que nadie "arregle" el front según el documento.
3. **`PATCH /admin/products/:id` desactiva si falta `isActive`** (trampa del backend, no del documento). El front está a salvo porque `aBodyLibro` (`ProductoLibroForm.jsx:88-98`) siempre manda `isActive`. **Cualquier PATCH parcial nuevo** (por ejemplo, cambiar solo el precio desde una lista) tiene que incluir `isActive`. Conviene pedirle al socio que quite los `.default()` del esquema de update.
4. **Dos fotos principales (PARCIAL).** El arreglo del front ("siempre una sola") es correcto y necesario: sin él, guardar una persona o un hito daba 409 `UNIQUE_CONSTRAINT`. Conviene mapear `UNIQUE_CONSTRAINT` a un mensaje claro. El backend falso no lo detecta porque no tiene los índices de la base.
5. **Historial de stock (PARCIAL, HANDOFF §2 #7).** En `frontend/src/services/shop/shopApi.js` el caso `RETURN` nunca se va a dar, y `INITIAL_STOCK` no trae número de pedido. Tiene que mostrarse sin `(FR-…)`. Los reintegros no generan movimiento de stock.
6. **Media: vaciar textos (VERDADERA con matiz).** Mandar `""` en `photographer`, `rightsHolder` y `title` deja un string vacío, no `null`. El front y el sitio público tienen que tratar `""` como vacío. Además, los archivos que no son jpeg, png o webp se descartan sin error: el front debería filtrarlos antes de subir para que no "desaparezcan".
7. **El 429 del login de admin no es JSON (PARCIAL, §5.1).** `apiClient.js` arma `ApiError` con `body.error`. Ante un 429 de `/auth/login` va a recibir texto. Conviene tratar `status === 429` aparte.
8. **Pedidos: `PREPARING/SHIPPED/DELIVERED` existen en el enum pero nunca se asignan.** Los filtros por esos estados en Admin › Pedidos van a estar siempre vacíos. No es un error, pero sirve para no prometer esos estados en la interfaz.
9. **Checkout (HANDOFF §5 #1-3).** Después de un `CHECKOUT_FRONTEND_NOT_CONFIGURED`, cada intento deja 1 unidad reservada hasta que pasan `ORDER_EXPIRATION_MINUTES` (30 por default) **y** corre el job (cada 15 min, si el workflow está activo). Eso explica el 5 → 2. Si después de cargar la URL aparece `MERCADO_PAGO_ERROR` "could not be reached", lo más probable es que falte el **token** (ver §5 #1), no que haya un problema de red.
