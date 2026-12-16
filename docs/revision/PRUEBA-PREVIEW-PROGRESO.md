# Prueba de punta a punta contra preview — avance

Si la sesión se corta: leer este archivo y seguir desde el primer casillero sin marcar.

## Reglas
- Solo preview. Build: `MSYS_NO_PATHCONV=1 VITE_API_URL=/api/v1 npm run build` + `npm run preview` (proxy `/api` → api-preview). Los scripts de Playwright abortan y frenan todo ante cualquier request a `api.fiestasreligiosas.com` o `fiestasreligiosas.com/api`.
- Credenciales solo desde `process.env` (`E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`). Nunca en archivos, commits, logs ni capturas.
- Solo se crea/modifica lo propio con prefijo `[PRUEBA]`. Lo existente: solo cambios reversibles, guardando el estado original antes.
- Sin pagos reales; pago de prueba solo si se confirma que Mercado Pago está en modo prueba.
- Sin push, merge, rebase ni despliegues. Backend solo lectura.
- Arreglos: un commit por arreglo, "Preview: <qué>", con lint + build + contrato:verificar OK.

## Estado inicial (15/12/2026)
- [x] Credenciales de admin visibles en el proceso (sin mostrar valores). **No hay usuario de comunidad** → el lado del usuario de comunidad se prueba en simulación; con el admin solo lectura de la moderación.
- [x] `GET https://api-preview.fiestasreligiosas.com/api/v1/public/provinces` → 200.
- [x] Frontend en `ad4ae34` (Informe de la auditoría), árbol limpio.

## Etapa 1 — avance
- [x] Preview server `npm run preview -- --port 4173 --strictPort`; proxy → api-preview (vite.config.js `PREVIEW_API`, sin `API_PROXY_TARGET` en `.env`/`.env.production`); `GET /public/provinces` 200 (24).
- [x] Arnés `scripts/preview/arnes.mjs` + `scripts/preview/etapa1.mjs` (guard de producción, sesión en storageState fuera del repo, red redactada).
- [x] A · 15 pasos de la §7 — todos ✅ (ver `docs/revision/preview/etapa1.md`). Logins usados: 2 (el primero no guardó la sesión por un fallo del script).
- [x] E · sesión (login, logout, sesión vencida por acción y por recarga) — ✅
- [x] F · sitio público — ✅ después de 4 arreglos (🔧 `5265b35`, `ece177b`, `8a8689a`, `64fc174`); fotos sin archivo en Cloudinary anotadas como datos (⛔)
- [x] Evidencia: `docs/revision/preview/etapa1.md`
- [x] Commits: `5265b35`, `ece177b`, `8a8689a`, `64fc174` (arreglos) y `3337233` (arnés). Lint 0/0, `contrato:verificar` exit 0 y build de preview antes de cada uno.
- [x] Cierre: preview server apagado por PID; storageState borrado; logins totales de la etapa: 4 (cada uno = `POST /users/auth/login` 401 + `POST /auth/login` 200). El guard de producción no se disparó nunca.
- Para la etapa 2: hace falta un login nuevo (el storageState se borró). `SESION_PATH=<scratchpad>/sesion.json node scripts/preview/etapa1.mjs login` lo guarda.

## Etapa 2 — avance
- [x] Build de preview + `npm run preview` (PID anotado y apagado al final); `GET /public/provinces` 200 (24) antes de loguear.
- [x] Login: 1 (`SESION_PATH` en el scratchpad); todas las corridas reusaron esa sesión. Guard de producción: nunca se disparó.
- [x] Script `scripts/preview/etapa2.mjs` (bloques `fotos`, `ordenFiltro`, `ordenRestaurar`, `fiestas`, `fiestaBilingue`, `personas`, `cronologias`, `videos`, `libros`, `redes`, `limpieza`).
- [x] C · CRUD de Fiestas, Personas, Cronologías (con hitos), Videos, Libros, Imágenes; Redes solo leer + reorden reversible — todo ✅ (ver `docs/revision/preview/etapa2.md`).
- [x] B · traducciones, horarios (🔧 `de754ab`), hitos, fotos, UNIQUE de orden, SmallInt, principal única, 4 MB — ✅ / 🔧 / ⛔ menores en FALTA-EN-BACKEND.md.
- [x] G · reordenar fiestas con filtro (🔧 `28a7faa`), reproducido solo con fiestas `[PRUEBA]` y orden de las 97 reales comparado una por una con el original.
- [x] Limpieza de la etapa (ver registro): todo lo `[PRUEBA]` de contenido quedó ARCHIVED; quedan 4 fotos `[PRUEBA]` (en uso por contenido archivado, sirven para Novedades/Tienda en la etapa 3).
- Nota para la etapa 3: en localhost el front pide las fotos a la nube de producción (elige por hostname); `etapa2.mjs` redirige `m6cqtqba → duuwqmpmn` (`comoEnPreview`). `etapa1.mjs videos` ya no sirve tal cual: espera 2 PATCH por video y ahora solo se mandan los que cambian.

## Etapa 3 — avance
- [x] Build de preview + `npm run preview` (PID anotado y apagado por PID al final; reiniciado después de cada arreglo); `GET /public/provinces` 200 (24) antes de loguear y en cada corrida.
- [x] Login: 1 (`SESION_PATH` en el scratchpad); todas las corridas reusaron esa sesión. Guard de producción: nunca se disparó.
- [x] Script `scripts/preview/etapa3.mjs` (bloques `estado`, `novedades`, `tienda`, `pedido`, `textosEnvio`, `comunidad`, `simulacion`, `limpieza`).
- [x] Novedades: crear borrador con 2 fotos y portada, editar, publicar, `/novedades` + detalle, despublicar — ✅; G «0 fotos» 🔧 `fd9d2e4`.
- [x] Tienda: producto `[PRUEBA]` (libro archivado), activar, precio con `isActive` sin apagarlo, stock ±, historial, `/tienda` + ficha, sacar de la venta — ✅; textos de envío 🔧 `b48faea`, `4919167`.
- [x] Pedidos: checkout **201** (handoff #1 resuelto), URL de pago `www.mercadopago.com.ar` (no sandbox) → **no se pagó**; búsqueda y filtros ✅; cancelación del pedido `[PRUEBA]` con stock liberado ✅; `/compra/resultado` y `/pedido` ✅.
- [x] D · Comunidad: panel real solo lectura ✅ (preview sin usuarios, publicaciones ni denuncias); simulación (build `dist-comunidad` + backend falso, sin preview) publicar/comentar/me gusta/denunciar + aprobar/rechazar/descartar denuncia/suspender/reactivar ✅.
- [x] Limpieza final ✅ (ver registro y `docs/revision/preview/etapa3.md`).
- [x] Evidencia: `docs/revision/preview/etapa3.md`. Commits: `fd9d2e4`, `b48faea`, `4919167` (arreglos) + evidencia.
- [x] Cierre: servidores (preview 4173, simulación 4174, backend falso 8787) apagados por PID; storageState, capturas, fotos generadas, salidas y `dist-comunidad` borrados.

## Plan
- [x] Etapa 1: arnés de Playwright (guards, login una vez, registro de red) + A (15 pasos de la §7) + E (sesión) + F (sitio público)
- [x] Etapa 2: B + C contenido: Fiestas, Personas, Cronologías, Videos, Libros, Imágenes, Redes (+ G reordenar con filtro, adelantado)
- [x] Etapa 3: Novedades, Tienda, Pedidos (+ Mercado Pago según seguridad), Comunidad (D), otros bugs viejos
- [x] Limpieza de todo lo `[PRUEBA]` y listado de lo que quedó (etapa 3)
- [ ] `INFORME-PRUEBA-PREVIEW.md` + commit "Informe de la prueba en preview"

## Registro de lo creado en preview
(cada etapa agrega: tipo, id, nombre, estado final)

| Etapa | Tipo | id | Nombre | Estado al cerrar la etapa | ¿Limpio? |
|---|---|---|---|---|---|
| 1 | Fiesta | `e8a1d56f-9d23-4db1-8711-03ff67096da3` | [PRUEBA] Fiesta auditoría (Salta, 15 de agosto, localidad Cachi) | ARCHIVED (paso 12) | Etapa 3: fotos desvinculadas; queda ARCHIVED (no hay borrado definitivo) |
| 1 | Fotos de la fiesta [PRUEBA] | `5322be6d-…`, `fcdcd5dd-…` | 2 fotos de la biblioteca (mediaId `261726e5…`, `a904926b…`) | desvinculadas en la etapa 3 (`DELETE …/images/{id}` 204 ×2; las 2 fotos reales siguen en la biblioteca) | ✅ limpio |
| 1 | Persona | `682b2e63-f42d-46d2-b702-3f503824b475` | [PRUEBA] Persona bilingüe (es + en, creada por API para el paso 9) | DRAFT (en la etapa 2 se editó y volvió igual; vinculada al libro [PRUEBA] archivado, nº 32767) | Etapa 3: ARCHIVED (`DELETE` 204) |
| 2 | Media | `35dacd3b-336b-439e-bbb8-7fe1ba9f4597` | [PRUEBA] Foto 1 (PNG 7 KB) | en uso: fiesta etapa 2 (archivada) | Etapa 3: desvinculada y borrada (`DELETE` 204) ✅ |
| 2 | Media | `fcd9cd07-b4a7-47bf-826c-ecb78d8d84d3` | [PRUEBA] Foto 2 | en uso: persona etapa 2 (archivada) | Etapa 3: desvinculada y borrada ✅ |
| 2 | Media | `1505813f-2c20-42e0-ac63-9f689a3547cf` | [PRUEBA] Foto 3 | en uso: fiesta etapa 2, hito de cronología A, tapa del libro (todos archivados) | Etapa 3: desvinculada y borrada ✅ |
| 2 | Media | `04a494b9-3942-46c7-867f-9e3280489323` | [PRUEBA] Foto 4 | en uso: contratapa del libro (archivado) | Etapa 3: desvinculada y borrada ✅ |
| 2 | Media | `8ab142dc-2f67-49ad-a746-402725cfacde` | [PRUEBA] Foto para borrar | borrada (`DELETE` 204) | ✅ limpio |
| 2 | Fiesta | `b0f8ef84-2e75-4efd-9bfb-bc298de5cc53` | [PRUEBA] Fiesta etapa 2 (Jujuy, 12/12, en el mapa; fotos 1 y 3) | ARCHIVED, orden 99 | Etapa 3: sin fotos; queda ARCHIVED |
| 2 | Fiesta | `c692528c-d2d4-4539-978e-c39fc9fb9590` | [PRUEBA] Orden A | ARCHIVED, orden 97 | Queda ARCHIVED |
| 2 | Fiesta | `fcd47455-6a01-4f83-b70a-b12e7e603204` | [PRUEBA] Orden B | ARCHIVED, orden 98 | Queda ARCHIVED |
| 2 | Fiesta | `36cb61a8-64c0-46e1-8743-cedda2b1988f` | [PRUEBA] Fiesta bilingüe (es + en, 2 horarios; creada por API) | ARCHIVED, orden 100 | Queda ARCHIVED |
| 2 | Persona | `4120c74a-0a88-4bf9-b5d5-44d892ea7eab` | [PRUEBA] Persona etapa 2 (santa, foto 2) | ARCHIVED | Etapa 3: sin fotos; queda ARCHIVED |
| 2 | Cronología | `41ae4893-3334-4d2e-8d95-0b21b9d664d9` | [PRUEBA] Cronología A (`PRUEBA_CRONOLOGIA_A`, 3 hitos) | ARCHIVED, orden 27 | Etapa 3: `DELETE /permanent` 204 ✅ borrada |
| 2 | Cronología | `d5156e55-c5b7-4c8e-b6bf-fe2bcdf36794` | [PRUEBA] Cronología B (`PRUEBA_CRONOLOGIA_B`, 1 hito) | ARCHIVED, orden 26 | Etapa 3: `DELETE /permanent` 204 ✅ borrada |
| 2 | Video | `173df112-ec0f-47bc-afd4-e760d9271ccf` | [PRUEBA] Video A (YouTube `jNQXAC9IVRw`) | ARCHIVED, orden 3 | Queda ARCHIVED |
| 2 | Video | `e5066e22-c296-4c3c-a1d8-534e0ca0149d` | [PRUEBA] Video B (YouTube `aqz-KE-bpKQ`) | ARCHIVED, orden 2 | Queda ARCHIVED |
| 2 | Libro | `0afaf9c3-8f29-45de-8c53-a7cbf6d00d4c` | [PRUEBA] Libro etapa 2 (ISBN `PRUEBA-0000002`; personas [PRUEBA] nº 1 y 32767) | ARCHIVED | Etapa 3: sin tapa ni contratapa; queda ARCHIVED (con el producto [PRUEBA]) |
| 3 | Media | `155e0085-de48-41a6-b6ac-035975f945d4` | [PRUEBA] Foto novedad 1 | borrada (`DELETE` 204) | ✅ limpio |
| 3 | Media | `a58f8dee-f66d-475e-af24-da4417ef2fc7` | [PRUEBA] Foto novedad 2 (portada) | borrada (`DELETE` 204) | ✅ limpio |
| 3 | Novedad | `2fb574cb-edef-4d1f-9906-c59837773b10` | [PRUEBA] Novedad auditoría (libro `91332c0c…`) | DRAFT, sin fotos | Queda en borrador (no hay DELETE) |
| 3 | Producto | `78e99054-f6e5-4e24-ba53-be5f0e6eddba` | `PRUEBA-ETAPA3` (libro [PRUEBA] etapa 2) | `isActive:false`, stock 5 | Queda inactivo (no hay DELETE) |
| 3 | Pedido | `ab72e4e1-b9f9-4fd3-90ca-689af53b5a5c` | FR-2026-34F1A3BF (`prueba+auditoria@example.com`, 1 × PRUEBA-ETAPA3) | CANCELLED, pago CANCELLED, stock liberado | ✅ cerrado |

Cambios reversibles sobre lo existente (estado original guardado en el log de la corrida y comparado con GET después):
- Videos `790c51b0…` (orden 0) y `083e0be6…` (orden 1): movidos y restaurados → iguales al original salvo `updatedAt`.
- Libro `91332c0c…`: personas `59d0d123…` (nº 1) y `86b24629…` (nº 2) intercambiadas y restauradas → libro igual al original salvo `updatedAt` (y ids de las filas de `translations`, que el backend recrea en cada PATCH del libro).
- Producto `947a1a81…` (CHECKOUT-PRUEBA-LOCAL): guardado sin cambios → igual salvo `updatedAt`.
- Etapa 2 · Redes INSTAGRAM `551870d5…` (orden 0) y FACEBOOK `d03578cb…` (orden 1): reordenadas por el panel y vueltas → id, plataforma, url y orden de cada una iguales al original (`GET /public/social-links`).
- Etapa 2 · Fiestas reales: no se tocó ninguna. El `displayOrder` de las 97 que había (96 reales + la `[PRUEBA]` de la etapa 1) se guardó antes (fuera del repo) y se comparó una por una al final: iguales.
- Etapa 2 · Cronologías y videos reales: no se tocaron (el reorden ahora manda solo los que cambian); comparados con el original: iguales.
- Etapa 3 · Nada real se modificó. `CHECKOUT-PRUEBA-LOCAL` solo se leyó (y se agregó al carrito en el navegador): stock 19, activo, `updatedAt` sin cambios. Comunidad real: solo GET (el script abortaba cualquier otra cosa). La novedad `[PRUEBA]` cuelga del libro real «Peregrinos» (es el que usa el sitio); estuvo publicada unos minutos y quedó en borrador.

## Hallazgos
(paso, método, URL, status, body enviado, respuesta resumida; nunca credenciales ni cookies)

### Etapa 1
1. **F · `/tres-argentinos`, `/francisco` — bucle de imágenes (front, 🔧 `5265b35`).** `GET https://res.cloudinary.com/duuwqmpmn/image/upload/c_limit,w_480,q_auto,f_auto/fiestas-marianas/yv3tdfilfcvqbvhivdog` → 404, luego la misma en `m6cqtqba` → falla, y así sin fin: 2416 GET 404 en ~5 s en `/tres-argentinos`. Causa: `SoftImage` probaba "la otra cuenta" en cada error. Ahora prueba una sola vez. Re-probado: 2 pedidos por foto.
2. **F · `/pedido/{id}` (front, 🔧 `ece177b`).** `GET /public/orders/00000000-0000-4000-8000-000000000000/status` → 404 `{"error":{"code":"ORDER_NOT_FOUND"}}`; `GET /public/orders/token-que-no-existe/status` → 400 `INVALID_REQUEST` (`orderId` no es UUID). La página mostraba "No pudimos cargar el pedido" + "Reintentar". Ahora: "No encontramos ese pedido".
3. **F · `/comunidad/u/{username}` (front, 🔧 `8a8689a`).** `GET /public/community/users/usuario-que-no-existe` → 400 `INVALID_REQUEST` (regex `^[a-z0-9_]{3,30}$`). La página decía "Revisá los datos marcados". Ahora: "Este perfil no existe".
4. **Paso 4 y F — fotos sin archivo en Cloudinary (datos de preview, ⛔).** De 424 registros de `GET /admin/media`, 423 dan 404 en `res.cloudinary.com/{duuwqmpmn,m6cqtqba}/image/upload/<storageKey>` (la cuenta responde: `demo/…/sample.jpg` 200). Panel › Imágenes con miniaturas rotas, `/galeria` sin portadas, 16 fotos rotas en `/francisco` y 3 en `/tres-argentinos`. Handoff #8. Anotado en FALTA-EN-BACKEND.md › Datos de preview.
4b. **F · `/galeria` — precarga cuadrática (front, 🔧 `64fc174`).** 2445 pedidos a Cloudinary en 3 s con 77 portadas rotas: cada portada rota cambiaba `filtradas` y re-disparaba la precarga de todas y el montaje de la grilla. Ahora `preloadUrls` devuelve las fallidas y se descartan juntas: 77 pedidos.
5. **Paso 9 — no hay ninguna persona con inglés en preview.** Se creó `[PRUEBA] Persona bilingüe` por API (`POST /admin/people` 201, body con `translations` es + en) para poder probarlo.
6. **Observación (no es fallo):** cada PATCH que trae `translations` hace que el backend borre y vuelva a crear las filas de traducción (ids nuevos, mismos valores). Pasa al guardar personas, fiestas y libros. Lo restaurado queda igual en valores.
7. **Paso 13 — sin movimiento `INITIAL_STOCK`** en `CHECKOUT-PRUEBA-LOCAL`: "stock inicial sin (FR-…)" no se pudo ver en vivo.
8. **Script (no es fallo de la app):** las primeras corridas de los pasos 6, 8 y 13 fallaron por selectores del script (listado paginado, `innerText` en mayúsculas por CSS, nombre del producto = título del libro). Corregidos en `etapa1.mjs`; los pasos se repitieron sin volver a escribir (la fiesta se creó una sola vez).

### Etapa 2
1. **G · reordenar fiestas con un filtro (front, 🔧 `28a7faa`).** Filtro «Borradores» (solo `[PRUEBA] Orden A` 97 y `[PRUEBA] Orden B` 98) → arrastrar B arriba → `PATCH /admin/celebrations/fcd47455…` `{"displayOrder":0}` 200 y `PATCH /admin/celebrations/c692528c…` `{"displayOrder":1}` 200 → A quedó con 1 igual que `853fda19` (Nuestra Señora de Belén). Después del arreglo: `{"displayOrder":97}` / `{"displayOrder":98}`, sin repetidos nuevos ni otras fiestas tocadas.
2. **B · horarios (front, 🔧 `de754ab`).** Editar la ficha de `[PRUEBA] Fiesta bilingüe` (2 horarios, creada por `POST /admin/celebrations` 201): `PATCH /admin/celebrations/36cb61a8…` 200 con `schedules` ×1 → el backend reemplaza la lista y borró «8 de septiembre (segunda fecha)». Después del arreglo: `schedules` ×2, el 2.º igual con su inglés.
3. **Imágenes de más de 4,5 MB (⛔ menor, backend/infra).** `POST /admin/media` (multipart, PNG 5,3 MB) → 413 texto plano `FUNCTION_PAYLOAD_TOO_LARGE` de Vercel. El front avisa antes y no manda nada.
4. **Dos principales en una persona (⛔ menor).** `PATCH /admin/people/4120c74a…` con `images` [Foto 2 `isPrimary:true`, Foto 3 `isPrimary:true`] → 409 `UNIQUE_CONSTRAINT` genérico; la persona quedó igual. El front no lo permite.
5. **Observación (local):** en `localhost` las fotos nuevas salen rotas porque el front elige la nube de producción por hostname; en `preview.fiestasreligiosas.com` no pasa. No es fallo del sitio desplegado.
6. **Observación:** el panel edita un solo horario por fiesta y no edita inglés: al cambiar la fecha en castellano, el inglés del horario queda con la fecha vieja («March 5» con «6 de marzo»).
7. **Script (no es fallo de la app):** primeras corridas con selectores mal (campo «Nombre» con asterisco, «Duración» dentro de opciones avanzadas) y la respuesta del `POST /admin/books` cortada a 4000 caracteres en el registro; corregidos. No se repitió ninguna escritura.

### Etapa 3
1. **G · Novedades «0 fotos» (front, 🔧 `fd9d2e4`).** `GET /admin/books/91332c0c…/news` 200 trae `id,bookId,title,slug,status,publishedAt,createdAt,updatedAt` (sin `images`) → la fila de `[PRUEBA] Novedad auditoría` (2 fotos) decía «Novedad · 0 fotos» y la tarjeta «Fotos 0». Ahora no se muestra un número desconocido. Pedido al backend en FALTA-EN-BACKEND.md.
2. **Tienda · ficha, carrito y Pedidos prometían envío por Andreani (front, 🔧 `b48faea`, `4919167`).** Con `SHOP_CAPS.envio` apagado (el checkout no pide dirección), `/tienda/{id}` decía «Envíos a todo el país por Andreani… Calculás el costo en el checkout», el carrito «El envío y el total final se calculan en el checkout» y Pedidos «…envío por Andreani». Ahora dicen que la entrega se coordina.
3. **Checkout: handoff #1 resuelto en preview.** `POST /public/checkout` 201 → pedido `FR-2026-34F1A3BF` PENDING_PAYMENT, `checkoutUrl` `https://www.mercadopago.com.ar/checkout/v1/redirect?order_id=ORDTST01M9Y4Z1V9NKRK660TACPCCMZN&pref_id=3817736822-…`. **No es sandbox → no se pagó** (⛔ confirmar modo prueba con el socio). Cancelado desde el panel: `POST /admin/orders/{id}/cancel` 200, stock liberado, MP `canceled`.
4. **Producto de un libro archivado (⛔ menor).** `POST /admin/products` con el libro `[PRUEBA]` ARCHIVED → 201 y, activo, aparece en `/tienda`.
5. **Comunidad real vacía.** `GET /admin/community/{reports,users}` 200 sin filas; cola vacía. Moderar se probó solo en simulación.
6. **Script (no es fallo de la app):** primeras corridas con la aserción del precio (`"1500.00"` vs `"1500"`), el botón de confirmar de «Cancelar pedido» (el diálogo de confirmación está antes en el DOM que el modal del pedido), el botón «Me gusta» (el usuario simulado ya lo había marcado) y el selector de la tarjeta de denuncia. Corregidos; ninguna escritura se repitió (el checkout se hizo una sola vez).
