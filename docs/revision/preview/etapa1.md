# Prueba contra preview — Etapa 1 (15/12/2026)

Build local `MSYS_NO_PATHCONV=1 VITE_API_URL=/api/v1 npm run build` servido con `npm run preview -- --port 4173 --strictPort`
(proxy `/api` → `https://api-preview.fiestasreligiosas.com`, `vite.config.js` `PREVIEW_API`; sin `API_PROXY_TARGET`).
Antes de cada corrida, `GET /api/v1/public/provinces` → 200 (24 provincias). Usuario: admin real de preview.

Re-prueba después de los arreglos: rebuild con las mismas variables, reinicio del preview y F completo de nuevo (todas ✅).

Scripts: `scripts/preview/arnes.mjs` (guard que aborta cualquier pedido a `api.fiestasreligiosas.com` o
`(www.)fiestasreligiosas.com/api`; sesión en un storageState fuera del repo; red redactada) y
`scripts/preview/etapa1.mjs <bloque>`. **El guard no se disparó en ninguna corrida.**

Logins en toda la etapa: **4** (cada uno es 1 intento de comunidad `POST /users/auth/login` 401 + 1 `POST /auth/login` 200).
El 1.º no guardó la sesión por un fallo del script; el 2.º quedó guardado y lo usaron todas las corridas; el 3.º y el 4.º son los de E1/E2.

Leyenda: ✅ anda · 🔧 arreglado en el front (commit) · ⛔ backend/datos (con evidencia).

## A · Los 15 pasos de la §7 de INFORME-AUDITORIA.md

| # | Flujo | Resultado | Evidencia (red y pantalla) |
|---|---|---|---|
| 1 | `/ingresar` con el admin | ✅ | `POST /users/auth/login` 401 → `POST /auth/login` 200 → `/admin`. Después del login: 0 `GET /auth/me` (el login ya trae el admin), 0 `GET /users/auth/me`, sin GET repetidos (13 pedidos). El único `GET /users/auth/me` (200 `{data:null}`) es de la carga pública de `/ingresar`, antes del login. |
| 2 | Inicio → Fiestas → Inicio | ✅ | Carga de Inicio: 12 GET, ninguno repetido. Fiestas: 0 pedidos (ya en Redux). Vuelta a Inicio: solo `GET /admin/orders?page=1&pageSize=1&status=PAID` (el conteo de pedidos se pide en cada visita por diseño, PEDIDOS-REPETIDOS.md P5); ningún listado. |
| 3 | Redes | ✅ | Un `GET /public/social-links` 200; ningún `/admin/social-links`. |
| 4 | Imágenes | ✅ (⛔ datos) | Un `GET /admin/media` 200. 12 miniaturas rotas: fotos borradas de Cloudinary (handoff #8, ver FALTA-EN-BACKEND.md › Datos de preview). |
| 5 | Menú sin Conferencias; `/conferencias`; tienda → producto → tienda | ✅ | No hay enlace "Conferencias". `/conferencias` → `/novedades` sin pedir `/public/conferences`. `/public/products?locale=es` ×1 en todo el recorrido (la ficha usa el catálogo en Redux). |
| 6 | Crear `[PRUEBA] Fiesta auditoría` (Salta, 15 de agosto) | ✅ | `POST /admin/celebrations` 201 (id `e8a1d56f-9d23-4db1-8711-03ff67096da3`, slug `prueba-fiesta-auditoria`, DRAFT). Sin GET de listado después; aparece en el listado (buscándola: el listado está paginado). |
| 7 | Editar la localidad | ✅ | Un solo pedido: `PATCH /admin/celebrations/{id}` 200, slug enviado igual al anterior. Al recargar: localidad guardada, slug igual. |
| 8 | Fotos: 2 de la biblioteca, principal la 2.ª, reordenar | ✅ | `POST …/images` 201 ×2; `PATCH …/images/{id}` `{isPrimary:true}` 200; reorden por arrastre: 4 `PATCH …/images/{id}` (10000, 10001, 0, 1); ningún `PUT …/reorder`. Al recargar: orden mantenido, una sola principal y es la primera en pantalla. |
| 9 | Personas: punto al final del resumen y sacarlo | ✅ | Ninguna persona de preview tiene inglés: se creó `[PRUEBA] Persona bilingüe` (es + en) por API para probarlo. `PATCH /admin/people/{id}` 200 ×2, `translations` lleva `es` **y** `en` igual que antes; después de guardar el inglés sigue igual. Al final, igual al original (salvo `updatedAt` e ids de las filas de traducción, que el backend recrea en cada PATCH). |
| 10 | Videos: mover uno y volver | ✅ | Solo `PATCH /admin/videos/{id}` 200: 4 por movimiento (provisorio 10000/10001 y final 0/1). Sin `PUT` ni 404. Persiste al recargar. Restaurado: igual al original (`790c51b0…` = 0, `083e0be6…` = 1). |
| 11 | Libros: intercambiar el número de dos personas y volver | ✅ | `PATCH /admin/books/{id}` 200 + `PATCH /admin/books/{id}/people/{personId}` 200 ×4 con provisorios 32767 y 32766 (≤ 32767) y finales 2/1. Restaurado: libro igual al original (salvo `updatedAt`). |
| 12 | Archivar, Deshacer, archivar de nuevo | ✅ | `DELETE /admin/celebrations/{id}` 204; Deshacer → `PATCH` `{"status":"DRAFT"}` 200 (vuelve a borrador); `DELETE` 204. Visible con el filtro «Archivadas». **Queda ARCHIVED.** |
| 13 | Tienda: guardar `CHECKOUT-PRUEBA-LOCAL` sin cambios + historial | ✅ | `PATCH /admin/products/947a1a81…` 200 con `"isActive": true`; producto igual al original (salvo `updatedAt`) y activo. Historial: 21 movimientos, todos en castellano ("Reserva por compra (FR-…)", "Reserva liberada (FR-…)", "Reposición"). Este producto **no tiene** movimiento `INITIAL_STOCK`: "stock inicial sin (FR-…)" no se pudo ver en vivo (sí está en el código, `shopApi.js:329-342`). |
| 14 | Pedidos: filtro «Pago rechazado» | ✅ | `GET /admin/orders?page=1&pageSize=20&paymentStatus=REJECTED` 200. No hay tarjetas ni filtro de En preparación, Enviado ni Entregado. |
| 15 | Comunidad: pestañas y Denuncias | ✅ | Estadísticas una vez al entrar (`posts?pageSize=1` + `reports?pageSize=100` + `users?pageSize=100`), ninguna en los clics. La pestaña Denuncias hace **un** `GET /admin/community/reports?page=1&pageSize=100` (el otro de la visita es el de las estadísticas, al entrar). Pestañas: Cola de moderación / Denuncias / Usuarios. |

## E · Sesión

| Flujo | Resultado | Evidencia |
|---|---|---|
| Login | ✅ | Paso 1. |
| Sesión vencida + acción (en `/admin/personas`, se borran las cookies y se abre "Editar") | ✅ | `GET /admin/media` 401 → `/ingresar` → login → vuelve a `/admin/personas`. |
| Sesión vencida + recargar (en `/admin/videos`) | ✅ | `GET /auth/me` 401 → `/ingresar` → login → vuelve a `/admin/videos`. |
| Logout | ✅ | "Salir" → `POST /auth/logout` 204 y `POST /users/auth/logout` 204 → `/ingresar`. Después `/admin` → `GET /auth/me` 401 → `/ingresar`, sin pedir datos del panel. |

## F · Sitio público (cada ruta con contexto nuevo, sin sesión)

| Ruta | Resultado | Nota |
|---|---|---|
| `/`, `/mapa`, `/escritores`, `/santos`, `/autor`, `/video`, `/creditos`, `/el-libro` (→ `/creditos`), `/novedades`, `/conferencias` y `/conferencias/algo` (→ `/novedades`), `/tienda`, `/tienda/947a1a81…`, `/carrito`, `/checkout` (→ `/carrito`, carrito vacío), `/checkout/resultado`, `/compra/resultado`, `/terminos`, `/cambios-y-devoluciones`, `/arrepentimiento`, `/privacidad`, `/comunidad`, `/comunidad/normas`, `/ingresar`, `/comunidad/ingresar`, `/comunidad/registro`, `/comunidad/verificar`, `/comunidad/recuperar`, `/comunidad/restablecer`, `/comunidad/publicar` y `/comunidad/mi-cuenta` (→ `/ingresar`), `/admin/login` (→ `/ingresar`), ruta inexistente (→ `/`) | ✅ | Sin 4xx/5xx en red ni errores en consola; ningún GET a la API repetido en la carga. |
| `/francisco`, `/tres-argentinos` | 🔧 + ⛔ datos | Antes: `SoftImage` alternaba sin fin entre las dos cuentas de Cloudinary con una foto que no está en ninguna (2416 GET 404 en segundos en `/tres-argentinos`). Arreglado en `5265b35`: a lo sumo 3 pedidos por foto (precarga + cuenta del hostname + la otra) y se oculta. Medido después: 16 fotos / 48 pedidos y 3 fotos / 6 pedidos. Las fotos no existen en Cloudinary (datos de preview). |
| `/galeria` | 🔧 + ⛔ datos | Antes: 2445 pedidos a Cloudinary en 3 s: la precarga de portadas dependía de la lista sin las rotas y cada portada rota volvía a precargar todas y a montar la grilla. Arreglado en `64fc174`: 77 portadas → 77 pedidos. Sin API repetida ni errores. Las portadas no existen en Cloudinary (datos de preview). |
| `/pedido/<id inexistente>` | 🔧 | Antes: "No pudimos cargar el pedido" + "Reintentar" (404 `ORDER_NOT_FOUND`, o 400 si el id no es UUID). Arreglado en `ece177b`: "No encontramos ese pedido". |
| `/comunidad/u/<usuario con guiones>` | 🔧 | Antes: 400 (el backend valida `^[a-z0-9_]{3,30}$`) y "Revisá los datos marcados". Arreglado en `8a8689a`: "Este perfil no existe". Con un nombre válido inexistente ya daba 404 → "Este perfil no existe". |
| `/tienda/slug-que-no-existe` | ✅ | Sin pedidos extra (usa el catálogo); "Este producto no está disponible". |
| `/novedades/slug-que-no-existe` | ✅ | 404 esperado de `/public/books/{id}/news/{slug}`; "Esta novedad no está disponible". Preview no tiene novedades: no hay detalle real para probar. |
| `/comunidad/p/slug-que-no-existe` | ✅ | 404 esperado; "Esta publicación no está disponible". Preview no tiene publicaciones. |

Recursos repetidos que **no** son de la API (informativo): en `localhost` cada foto de preview se pide primero a la
cuenta de Cloudinary de producción (`cloudinaryCloudName()` elige por hostname; falla con `ERR_BLOCKED_BY_ORB`) y
después a la de preview, así que aparecen ×2; algunas fotos se usan en dos lugares de la misma página (×3/×4).
En `preview.fiestasreligiosas.com` la primera prueba ya va a la cuenta de preview. YouTube repite sus propios scripts en `/video`.

## Commits de la etapa

- `5265b35` Preview: foto borrada en las dos cuentas de Cloudinary no se pide sin fin
- `ece177b` Preview: link de pedido inexistente muestra "No encontramos ese pedido"
- `8a8689a` Preview: perfil con nombre de usuario imposible muestra "Este perfil no existe"
- `64fc174` Preview: galería sin precargas repetidas cuando hay portadas rotas
- `3337233` Preview: arnés de pruebas contra preview (`scripts/preview/arnes.mjs`, `scripts/preview/etapa1.mjs`)
- Este documento y el avance: commit "Preview: evidencia de la etapa 1".

## Sin probar en esta etapa

- Fotos en el sitio y el panel: 423 de los 424 registros de media de preview no tienen archivo en ninguna cuenta de Cloudinary (FALTA-EN-BACKEND.md › Datos de preview); solo se pudo verificar que el front no se cuelga ni repite pedidos.

- "Stock inicial sin (FR-…)" en el historial: no hay movimiento `INITIAL_STOCK` en preview.
- Detalle real de una novedad o de una publicación de comunidad: preview no tiene ninguna.
- Lado del usuario de comunidad: no hay usuario de comunidad (solo se vio la moderación con el admin).
