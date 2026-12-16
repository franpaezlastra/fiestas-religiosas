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

## Plan
- [x] Etapa 1: arnés de Playwright (guards, login una vez, registro de red) + A (15 pasos de la §7) + E (sesión) + F (sitio público)
- [ ] Etapa 2: B + C contenido: Fiestas, Personas, Cronologías, Videos, Libros, Imágenes, Redes
- [ ] Etapa 3: Novedades, Tienda, Pedidos (+ Mercado Pago según seguridad), Comunidad (D), bugs viejos (G)
- [ ] Limpieza de todo lo `[PRUEBA]` y listado de lo que quedó
- [ ] `INFORME-PRUEBA-PREVIEW.md` + commit "Informe de la prueba en preview"

## Registro de lo creado en preview
(cada etapa agrega: tipo, id, nombre, estado final)

| Etapa | Tipo | id | Nombre | Estado al cerrar la etapa | ¿Limpio? |
|---|---|---|---|---|---|
| 1 | Fiesta | `e8a1d56f-9d23-4db1-8711-03ff67096da3` | [PRUEBA] Fiesta auditoría (Salta, 15 de agosto, localidad Cachi) | ARCHIVED (paso 12) | Pendiente de limpieza final (el backend solo archiva) |
| 1 | Fotos de la fiesta [PRUEBA] | `5322be6d-…`, `fcdcd5dd-…` | 2 fotos de la biblioteca (mediaId `261726e5…`, `a904926b…`) | dentro de la fiesta archivada | Pendiente (se van con la fiesta) |
| 1 | Persona | `682b2e63-f42d-46d2-b702-3f503824b475` | [PRUEBA] Persona bilingüe (es + en, creada por API para el paso 9) | DRAFT | Pendiente de limpieza final |

Cambios reversibles sobre lo existente (estado original guardado en el log de la corrida y comparado con GET después):
- Videos `790c51b0…` (orden 0) y `083e0be6…` (orden 1): movidos y restaurados → iguales al original salvo `updatedAt`.
- Libro `91332c0c…`: personas `59d0d123…` (nº 1) y `86b24629…` (nº 2) intercambiadas y restauradas → libro igual al original salvo `updatedAt` (y ids de las filas de `translations`, que el backend recrea en cada PATCH del libro).
- Producto `947a1a81…` (CHECKOUT-PRUEBA-LOCAL): guardado sin cambios → igual salvo `updatedAt`.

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
