# Prueba contra preview — Etapa 3 (15-16/12/2026)

Novedades (con el bug viejo de «0 fotos»), Tienda, Pedidos (con Mercado Pago según las reglas de seguridad), Comunidad
(solo lectura con el admin + simulación del lado del usuario y del panel) y la **limpieza final** de todo lo `[PRUEBA]`.

Build local `MSYS_NO_PATHCONV=1 VITE_API_URL=/api/v1 npm run build` servido con `npm run preview -- --port 4173 --strictPort`
(proxy `/api` → `https://api-preview.fiestasreligiosas.com`). Antes de cada corrida `GET /api/v1/public/provinces` → 200 (24).
Usuario: admin real de preview. **Logins en toda la etapa: 1** (`POST /users/auth/login` 401 + `POST /auth/login` 200); todas
las corridas reusaron esa sesión (storageState fuera del repo, borrado al final). **El guard de producción no se disparó nunca.**
Como en la etapa 2, el script redirige las imágenes de `m6cqtqba → duuwqmpmn` para ver en localhost lo mismo que en
`preview.fiestasreligiosas.com`.

Script: `scripts/preview/etapa3.mjs <bloque>` (reusa `arnes.mjs`). Bloques: `estado`, `novedades`, `tienda`, `pedido`,
`textosEnvio`, `comunidad`, `simulacion`, `limpieza` (con `LIMPIEZA_SECO=1` solo muestra la tabla). Cada paso mira la red
(método, path, status, body), la pantalla y, después de recargar, el estado por `GET` del admin y de la API pública.

Leyenda: ✅ anda · 🔧 arreglado en el front (commit) · ⛔ backend/datos (con evidencia) · ℹ️ límite documentado.

## Novedades (panel `/admin/novedades` y sitio `/novedades`)

Las novedades cuelgan del primer libro publicado (`91332c0c…`, «Peregrinos»). No hay `DELETE` de novedades: la `[PRUEBA]` queda en borrador.

| Flujo | Resultado | Evidencia |
|---|---|---|
| Crear borrador `[PRUEBA] Novedad auditoría` con texto y 2 fotos nuevas (PNG chicos generados en el navegador), portada la 2.ª | ✅ | Cargador del formulario: `POST /admin/media` 201 ×2 (`155e0085…`, `a58f8dee…`; después se les puso título `[PRUEBA] Foto novedad 1/2` por `PATCH /admin/media/{id}` 200 para poder encontrarlas). `POST /admin/books/91332c0c…/news` 201, id `2fb574cb-edef-4d1f-9906-c59837773b10`, body `{"title":"[PRUEBA] Novedad auditoría","body":"…","status":"DRAFT","gallery":{"mediaIds":[155e0085…,a58f8dee…],"coverMediaId":"a58f8dee…"}}`; respuesta `images` `[[155e0085,0,false],[a58f8dee,1,true]]`. |
| G · «0 fotos» en el listado | 🔧 `fd9d2e4` | **Antes:** fila «[PRUEBA] Novedad auditoría Novedad · **0 fotos** 16 de diciembre de 2026 BORRADOR» y tarjeta «Fotos 0», con 2 fotos en el detalle. Causa: `GET /admin/books/{id}/news` trae solo `id,bookId,title,slug,status,publishedAt,createdAt,updatedAt` (sin `images`). **Después:** la fila no muestra un número que no conoce («Novedad · 16 de diciembre de 2026 · BORRADOR») y la tarjeta pasa a «Total» con la ayuda «Las fotos se ven al abrir cada novedad»; sin pedir el detalle de cada una. Pedido al backend en FALTA-EN-BACKEND.md. |
| Editar el texto | ✅ | Al abrir: `GET /admin/books/…/news/{id}` 200 (2 miniaturas, portada 2.ª marcada). `PATCH …/news/{id}` 200 con `gallery` igual; al recargar: texto editado, 2 fotos, portada la 2.ª, DRAFT. |
| Publicar y verla en el sitio | ✅ | `PATCH` 200 `status:"PUBLISHED"`, `publishedAt` puesto. `GET /public/books/{id}/news` la incluye con `coverImage`. `/novedades`: tarjeta con la portada cargada (`…/duuwqmpmn/…/epv67vt5znffeqpr8zk5`, naturalWidth > 0). `/novedades/prueba-novedad-auditoria-2fb574cb-…`: título, texto y las 3 imágenes de la página cargadas; al recargar igual; sin errores de red. |
| Despublicar (pasar a borrador) | ✅ | «Quitar» → «Pasar a borrador» → `PATCH {"status":"DRAFT"}` 200; al recargar BORRADOR; fuera de `GET /public/…/news` y el detalle público da 404. |
| Repetición después del arreglo | ✅ | Mismo flujo completo (editar, publicar, sitio, despublicar) con el build nuevo: todo ✅, sin «0 fotos». |

## Tienda (panel)

| Flujo | Resultado | Evidencia |
|---|---|---|
| Crear producto `[PRUEBA]` del libro `[PRUEBA] Libro etapa 2` (archivado) | ✅ ℹ️ | El selector ofrece el libro archivado y el backend lo acepta (solo verifica que exista). `POST /admin/products` 201, id `78e99054-f6e5-4e24-ba53-be5f0e6eddba`, body `{"bookId":"0afaf9c3…","initialStock":3,"currency":"ARS","sku":"PRUEBA-ETAPA3","price":"1234.00","isActive":false,"weightGrams":400,"heightCm":"2","widthCm":"15","lengthCm":"22"}`. Al recargar: $1234, stock 3, inactivo. |
| Ponerlo a la venta | ✅ | `PATCH /admin/products/78e99054…` 200 `{…"isActive":true…}`; GET `isActive:true`. |
| Editar el precio: el PATCH lleva `isActive` y no lo apaga | ✅ | `PATCH` 200 body `{"sku":"PRUEBA-ETAPA3","price":"1500.00","isActive":true,…}` (y en la repetición 1600); al recargar GET: precio nuevo, `isActive:true`. |
| Stock +2 / −1 con motivo `[PRUEBA]` e historial | ✅ | `POST …/inventory-adjustments` 201 ×2 (`{"quantityDelta":2,"reason":"[PRUEBA] reposición auditoría"}`, `{"quantityDelta":-1,"reason":"[PRUEBA] ajuste auditoría"}`); stock 3 → 4. Historial en castellano: «-1 [PRUEBA] ajuste auditoría 4 · +2 [PRUEBA] reposición auditoría 5 · +3 Stock inicial 3». **Stock inicial sin «(FR-…)» verificado en vivo** (pendiente de la etapa 1, hallazgo 7). API: `MANUAL_ADJUSTMENT -1, RESTOCK 2, INITIAL_STOCK 3`. |
| A la venta en `/tienda` y su ficha | ✅ 🔧 `b48faea` | `/tienda` → `/tienda/78e99054…`: «[PRUEBA] Libro etapa 2 $ 1.500,00 Últimas 4 unidades…»; al recargar igual. **La ficha decía «Envíos a todo el país por Andreani, a domicilio o a sucursal. Calculás el costo en el checkout.»**, pero sin envío en el backend (`SHOP_CAPS.envio` apagado) el checkout no pide dirección. Ahora: «Después del pago te escribimos para coordinar la entrega.». |
| Textos de envío en carrito y Pedidos | 🔧 `4919167` | Carrito: «El envío y el total final se calculan en el checkout» → «La entrega se coordina después del pago.»; Pedidos: «…preparación y envío por Andreani» → «Compras de la tienda: estado del pago. La entrega se coordina con el comprador.». Verificado sin escribir nada (carrito armado solo en el navegador con `CHECKOUT-PRUEBA-LOCAL`, que no se tocó). |
| Sacar de la venta (al final) | ✅ | «Sacar de la venta» → `PATCH {"isActive":false}` 200; GET `isActive:false`; fuera de `GET /public/products`. |

## Pedidos y Mercado Pago

| Flujo | Resultado | Evidencia |
|---|---|---|
| Carrito → checkout como invitado (datos `[PRUEBA]`, `prueba+auditoria@example.com`) | ✅ | **Ya no da 502 `CHECKOUT_FRONTEND_NOT_CONFIGURED` (handoff #1 resuelto en preview).** `POST /public/checkout` **201** (body `{"items":[{"productId":"78e99054…","quantity":1}],"customer":{"email":"prueba+auditoria@example.com","firstName":"[PRUEBA] Auditoría","lastName":"[PRUEBA] Etapa 3","phone":"1100000000"}}`, `Idempotency-Key` en el header). Pedido `FR-2026-34F1A3BF` (`ab72e4e1-b9f9-4fd3-90ca-689af53b5a5c`), PENDING_PAYMENT, inventario RESERVED, pago PENDING, `providerOrderId` `ORDTST01M9Y4Z1V9NKRK660TACPCCMZN`. El front redirigió a la URL de pago (el script bloqueó la navegación a Mercado Pago). Stock 4 → 3 (reserva). |
| Mercado Pago: ¿pago de prueba? | ℹ️ **no se pagó** | `checkoutUrl` = `https://www.mercadopago.com.ar/checkout/v1/redirect?order_id=ORDTST…&pref_id=3817736822-…`: host **www**, no `sandbox.mercadopago.com.ar` ni `sandbox_init_point`. El backend usa la API de Orders (`POST /v1/orders`, `mercado-pago.client.ts`) y devuelve `checkout_url` tal cual, sin distinguir ambiente. El prefijo `ORDTST` sugiere credenciales de prueba, pero no es una confirmación con certeza y no hay un usuario comprador de prueba de MP. Por la regla de seguridad, no se pagó. Hay un pedido PAID de otra persona en preview (`FR-2026-A2420695`, también `ORDTST…`): no se tocó. |
| Buscar por número y por email; filtrar por estado | ✅ | «34F1A3BF» → `GET /admin/orders?page=1&pageSize=20&orderNumber=34F1A3BF` 200 → 1 fila; email → `…&customerEmail=prueba%2Bauditoria%40example.com` 200 → 1 fila, todas `[PRUEBA]`; «Esperando el pago» → `…&status=PENDING_PAYMENT&customerEmail=…` 200. Opciones del filtro: Todos, Esperando el pago, Pago rechazado, Pago aprobado, Cancelado, Vencido sin pagar, Reintegrado (sin preparación/envío, correcto). |
| Cancelar el pedido `[PRUEBA]` pendiente desde el panel | ✅ | Detalle «Esperando el pago · Pago en Mercado Pago: pendiente · Comprador [PRUEBA]…» → «Cancelar pedido» → confirmar → `POST /admin/orders/ab72e4e1…/cancel` **200** (body `{}`, `Idempotency-Key` en el header). GET: CANCELLED, pago CANCELLED (`providerStatus: canceled`: el backend también canceló la orden en MP), inventario RELEASED; **stock 4 → 5** (liberado). Público `/public/orders/{id}/status` → CANCELLED. |
| `/compra/resultado` y `/pedido/:id` (vuelta simulada de MP con el pedido cancelado) | ✅ | `/compra/resultado?external_reference=ab72e4e1…`: `GET /public/orders/{id}/status` 200 → «El pedido se cerró. Este pedido fue cancelado y no se hizo ningún cobro. Pedido FR-2026-34F1A3BF Cancelado $ 1.600,00». `/pedido/ab72e4e1…`: «Pedido FR-2026-34F1A3BF Cancelado». |
| Reintegro parcial/total | ℹ️ no probado | Solo hay reintegros sobre pedidos pagados; no se pagó (fila de Mercado Pago). |

## D · Comunidad

| Flujo | Resultado | Evidencia |
|---|---|---|
| Panel con el admin real, **solo lectura** (red de seguridad: el script abortaba cualquier pedido que no fuera GET; no hubo ninguno) | ✅ | Cola: «No hay publicaciones esperando revisión» (el filtro por estado está escondido: `moderarTodosLosEstados` apagado). Denuncias: `GET /admin/community/reports?page=1&pageSize=100` 200 «No hay denuncias abiertas»; tipo Publicaciones/Comentarios: 0. Usuarios: `GET /admin/community/users?page=1&pageSize=20` 200, «No hay usuarios con esos filtros»; Activos/Suspendidos: 0 (el filtro es sobre la página: `filtrarUsuariosPorEstado` apagado). Palabras bloqueadas: escondida. **Preview no tiene publicaciones, denuncias ni usuarios de comunidad**: no hubo detalle que abrir. |
| Simulación, lado del usuario (build aparte `dist-comunidad` con `VITE_COMMUNITY_MOCKS=true` y `VITE_API_URL=/api/v1`, servido en 4174 con `API_PROXY_TARGET=http://localhost:8787` y el backend falso: sin conexión a preview; 25 pedidos `/api`, todos al falso) | ✅ | Entró como «Juan Pérez» (cuenta nueva: publica con revisión). Publicó `[PRUEBA] Publicación simulada A` y `B` → «¡Gracias por compartir! Tu publicación está en revisión…». En «La fiesta del Milagro…»: me gusta (pressed true → false, «3 → 2 me gusta»), comentario `[PRUEBA]` publicado, denuncia con detalle `[PRUEBA]` → «Gracias por avisarnos…»; al recargar siguen el me gusta y el comentario. |
| Simulación, panel | ✅ | `POST /auth/login` (backend falso) 200 → `/admin/comunidad` «Modo simulación…». Cola: A «Aprobar y publicar» → sale de la cola y aparece en `/comunidad`; B «Rechazar» con motivo → no aparece. Denuncias: la denuncia `[PRUEBA]` → «Descartar» → sale de Abiertas y aparece en Descartadas. Usuarios: Juan Pérez → Suspender (7 días) → SUSPENDIDA → Reactivar → ACTIVA. |

## Limpieza final (todo lo `[PRUEBA]` de las etapas 1, 2 y 3)

Por API con la sesión del admin, solo sobre lo que tiene `[PRUEBA]` (y el pedido propio). Antes, una pasada en seco
(`LIMPIEZA_SECO=1`) para ver la lista; coincidió con el registro de PRUEBA-PREVIEW-PROGRESO.md.

| Qué | Pedido | Resultado |
|---|---|---|
| Fotos de `[PRUEBA] Fiesta etapa 2` (Foto 1 y Foto 3) | `DELETE /admin/celebrations/b0f8ef84…/images/{07aa43ff,2e3a47f3}` | 204 ×2 |
| Fotos de `[PRUEBA] Fiesta auditoría` (etapa 1: eran 2 fotos **reales** de la biblioteca, `261726e5…`, `a904926b…`) | `DELETE /admin/celebrations/e8a1d56f…/images/{5322be6d,fcdcd5dd}` | 204 ×2 (se quitó solo el vínculo; las fotos reales siguen en la biblioteca y ya no quedan «en uso» por contenido de prueba) |
| `[PRUEBA] Persona etapa 2` sin fotos | `PATCH /admin/people/4120c74a… {"images":[]}` | 200 |
| `[PRUEBA] Persona bilingüe` (DRAFT) | `DELETE /admin/people/682b2e63…` | 204 → ARCHIVED |
| Cronologías `[PRUEBA]` A y B | `DELETE /admin/timelines/{41ae4893,d5156e55}/permanent` | 204 ×2 (borradas del todo, con sus hitos) |
| `[PRUEBA] Libro etapa 2` sin tapa/contratapa | `PATCH /admin/books/0afaf9c3… {"images":[]}` | 200 |
| `[PRUEBA] Novedad auditoría` | `PATCH …/news/2fb574cb… {"status":"DRAFT","gallery":{"mediaIds":[]}}` | 200 |
| 6 fotos `[PRUEBA]` (Foto 1–4, Foto novedad 1–2) | `DELETE /admin/media/{id}` | 204 ×6 |
| Producto `PRUEBA-ETAPA3` | ya `isActive:false` | — |
| Pedido `FR-2026-34F1A3BF` | ya CANCELLED | — |

Además: `GET` público sin sesión de `/public/celebrations`, `/public/products`, `/public/books/…/news`, `/public/videos`,
`/public/timelines`, `/public/people/holiness`, `/public/books`: **0 apariciones de `[PRUEBA]`**. `CHECKOUT-PRUEBA-LOCAL`
igual que antes (stock 19, activo, `updatedAt` sin cambios).

### Lo `[PRUEBA]` que queda en preview (verificado con GET)

| Tipo | id | Nombre | Estado |
|---|---|---|---|
| Fiesta | `e8a1d56f-9d23-4db1-8711-03ff67096da3` | [PRUEBA] Fiesta auditoría | ARCHIVED, 0 fotos |
| Fiesta | `b0f8ef84-2e75-4efd-9bfb-bc298de5cc53` | [PRUEBA] Fiesta etapa 2 | ARCHIVED, 0 fotos |
| Fiesta | `c692528c-d2d4-4539-978e-c39fc9fb9590` | [PRUEBA] Orden A | ARCHIVED, 0 fotos |
| Fiesta | `fcd47455-6a01-4f83-b70a-b12e7e603204` | [PRUEBA] Orden B | ARCHIVED, 0 fotos |
| Fiesta | `36cb61a8-64c0-46e1-8743-cedda2b1988f` | [PRUEBA] Fiesta bilingüe | ARCHIVED, 0 fotos |
| Persona | `4120c74a-0a88-4bf9-b5d5-44d892ea7eab` | [PRUEBA] Persona etapa 2 | ARCHIVED, 0 fotos |
| Persona | `682b2e63-f42d-46d2-b702-3f503824b475` | [PRUEBA] Persona bilingüe | ARCHIVED, 0 fotos |
| Video | `173df112-ec0f-47bc-afd4-e760d9271ccf` | [PRUEBA] Video A | ARCHIVED |
| Video | `e5066e22-c296-4c3c-a1d8-534e0ca0149d` | [PRUEBA] Video B | ARCHIVED |
| Libro | `0afaf9c3-8f29-45de-8c53-a7cbf6d00d4c` | [PRUEBA] Libro etapa 2 | ARCHIVED, 0 fotos (sigue con las 2 personas [PRUEBA] y el producto) |
| Novedad | `2fb574cb-edef-4d1f-9906-c59837773b10` | [PRUEBA] Novedad auditoría | DRAFT, 0 fotos (no hay DELETE de novedades) |
| Producto | `78e99054-f6e5-4e24-ba53-be5f0e6eddba` | PRUEBA-ETAPA3 | `isActive:false`, stock 5 (no hay DELETE de productos) |
| Pedido | `ab72e4e1-b9f9-4fd3-90ca-689af53b5a5c` | FR-2026-34F1A3BF | CANCELLED, pago CANCELLED, inventario RELEASED |

Borrado del todo: las 2 cronologías `[PRUEBA]` y las 7 fotos `[PRUEBA]` (6 en esta etapa + 1 en la etapa 2). No quedó
ninguna foto `[PRUEBA]`. Para borrar lo archivado hace falta que el socio lo haga en la base (no hay borrado definitivo de
fiestas, personas, videos, libros, novedades ni productos).

## Arreglos (commits)

| Commit | Qué |
|---|---|
| `fd9d2e4` | Novedades del panel sin «0 fotos» falso: si el listado no trae fotos, la fila no muestra el número y la tarjeta «Fotos» pasa a «Total». |
| `b48faea` | La ficha del producto no promete envíos por Andreani cuando `SHOP_CAPS.envio` está apagado. |
| `4919167` | Carrito y Pedidos sin prometer envío por Andreani (mismo criterio). |

Antes de cada commit: `npm run lint` 0/0, `npm run contrato:verificar` exit 0 (en `fd9d2e4` el inventario y
`DIFERENCIAS-CONTRATO.md` cambiaron solo números de línea, commiteados), build con las variables de preview, reinicio del
preview y repetición del flujo (Novedades completo; Tienda completo; textos de envío).

## Lo que no se pudo probar (solo el usuario)

- **Pago de prueba en Mercado Pago, `/compra/resultado` con un pago aprobado, pedido PAID y reintegros parcial/total**:
  la URL de pago no es de sandbox y no hay usuario comprador de prueba. Hace falta que el socio confirme que el token de
  preview es de prueba y que el usuario pague con un comprador de prueba de MP; después se puede reintegrar desde el panel.
- **Comunidad real**: preview no tiene usuarios, publicaciones ni denuncias de comunidad y no se registraron cuentas.
  Publicar, comentar, me gusta, denunciar y moderar se probaron solo en simulación.
- Moderar con el admin real (aprobar, rechazar, suspender): sin filas en preview, y no se debía tocar nada real.
