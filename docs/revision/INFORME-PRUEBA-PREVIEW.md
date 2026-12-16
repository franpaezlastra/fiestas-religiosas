# Informe de la prueba de punta a punta contra preview

15 y 16/12/2026 · Rama `revision-claude`, sin push: hacer push publica preview · Avance y registro de lo creado en
[PRUEBA-PREVIEW-PROGRESO.md](PRUEBA-PREVIEW-PROGRESO.md) · Evidencia por etapa en [preview/etapa1.md](preview/etapa1.md),
[preview/etapa2.md](preview/etapa2.md) y [preview/etapa3.md](preview/etapa3.md).

## Cómo se probó

- **Contra qué:** el frontend de la rama, construido con `MSYS_NO_PATHCONV=1 VITE_API_URL=/api/v1 npm run build` y servido con
  `npm run preview`, con el proxy `/api` hacia `api-preview.fiestasreligiosas.com`. Antes de cada login se comprobó con un GET que
  respondía preview. El bundle no contiene la URL de la API de producción.
- **Herramienta:** Playwright con Chrome, con los scripts reutilizables de `scripts/preview/` (`arnes.mjs` y `etapa1.mjs` a
  `etapa3.mjs`). Cada flujo se verificó en la red (método, path, status y body), en pantalla, y de nuevo después de recargar.
- **Guard:** cualquier pedido a `api.fiestasreligiosas.com` o a `fiestasreligiosas.com/api` aborta la corrida. **Nunca se disparó.**
- **Credenciales:** se usó el admin de preview, leído solo de variables de entorno. Se comprobó al final de cada etapa
  que las credenciales no aparecen en el repo, en el historial ni en los archivos temporales. Hubo 6 logins en total.
- **Usuario de comunidad:** no había, así que su lado se probó en simulación (backend falso, sin conexión a preview).
- **Seguridad:** no hubo pagos, push, merge, rebase ni despliegues, y el backend no se tocó.

## Resultados

✅ funciona · 🔧 arreglado en el frontend (commit) · ⛔ backend o datos de preview

| Flujo | Resultado | Evidencia |
|---|---|---|
| **A. Los 15 pasos de la §7 de INFORME-AUDITORIA** | ✅ | etapa1.md. Ingreso `/users/auth/login` 401 → `/auth/login` 200, sin `/users/auth/me`; Redes e Imágenes con un GET cada una; conferencias sin pedidos; fiesta [PRUEBA] creada con 201 y editada con un solo PATCH; 2 fotos con una sola principal y sin `PUT …/reorder`; persona con `es` y `en` en el PATCH; videos y libro restaurados al original; archivar y Deshacer; producto con `isActive:true`; filtro `paymentStatus=REJECTED`; Comunidad con estadísticas una vez y un solo GET de denuncias |
| **E. Sesión** | ✅ | Ingreso; "Salir" cierra las dos sesiones (204) y `/admin` vuelve a pedir ingreso; sesión vencida (cookie borrada), con una acción y con recarga → `/ingresar` → vuelve a la misma pantalla |
| **F. Sitio público** (35 rutas, ficha de producto, 5 direcciones inexistentes) | 🔧 `5265b35`, `64fc174`, `ece177b`, `8a8689a` | Sin errores 4xx/5xx de la API ni GET repetidos. Antes, una foto inexistente se pedía sin fin (2416 GET 404 en `/tres-argentinos`) y la galería precargaba todas las portadas cada vez que una fallaba (2445 pedidos en 3 s) |
| **C. Fiestas:** crear, editar, publicar, ver en el sitio y archivar | ✅ | Sin foto ni ubicación el front no deja publicar; con todo, POST 201 PUBLISHED. Se ve en `/mapa` (calendario) y en `/galeria`. Al archivar, DELETE 204 y sale del sitio |
| **B. Horarios de una fiesta** (lista anidada) | 🔧 `de754ab` | Editar una fiesta con 2 horarios mandaba uno solo y el backend borraba el otro (el PATCH reemplaza la lista entera) |
| **B. Traducciones** (fiesta y persona) | ✅ | El PATCH lleva `es` y `en`, y el inglés queda intacto después de recargar |
| **B. Imágenes de una fiesta:** agregar, cambiar la principal, reordenar, quitar | ✅ | Una sola principal y ningún orden repetido después de recargar |
| **B. Foto principal única** | ✅ / ⛔ menor | El front no permite dos. Mandado directo por API, el backend da 409 `UNIQUE_CONSTRAINT` genérico |
| **B. Límite de 4 MB** | ✅ / ⛔ menor | Con 5,3 MB el front avisa y no manda nada. Mandado directo, Vercel corta con un 413 en texto plano (`FUNCTION_PAYLOAD_TOO_LARGE`) |
| **C. Personas:** crear santa publicada, ver en `/santos`, editar, quitar foto, archivar y Deshacer | ✅ | etapa2.md |
| **C/B. Cronologías con hitos** | ✅ | Editar, quitar y agregar hitos conserva los demás; reordenar hitos y cronologías no repite números. `/francisco` solo muestra los códigos fijos `FRANCISCO_*`, así que una cronología nueva no se ve en el sitio |
| **C. Videos** | ✅ | El título se trae de YouTube; se ve en `/video`; editar, reordenar y archivar funcionan |
| **C/B. Libros y SmallInt** | ✅ | Sin tapa y contratapa el front no deja publicar. El número 32767 se acepta y 32768 lo frena el front; el intercambio usa provisorios ≤ 32767. El sitio no tiene página de libros (`/creditos` es fija) |
| **C. Imágenes** (media) | ✅ | Subir 201, editar 200, borrar 204. Borrar una en uso da 409 `MEDIA_IN_USE`, con aviso en castellano |
| **B. Redes: reordenar con upsert** | ✅ | Se reordenó y se volvió al original; cada red quedó con su id, url y orden, verificado con GET |
| **G. Reordenar fiestas con un filtro puesto** | 🔧 `28a7faa` | Reproducido solo con fiestas [PRUEBA]: dejaba un orden repetido con una fiesta real. Ahora solo se mandan los ítems que cambian de lugar, con los números que ya tenían. Aplica también a cronologías, videos, fotos y redes |
| **C. Novedades:** crear con 2 fotos y portada, editar, publicar, ver en `/novedades` y su detalle, pasar a borrador | ✅ | POST 201 con `gallery.coverMediaId`, PATCH 200. En borrador, el detalle público da 404 |
| **G. «0 fotos» en Novedades** | 🔧 `fd9d2e4` | `GET /admin/books/{id}/news` no trae `images`, y la fila decía «0 fotos» con 2 cargadas. Ahora no muestra un número que no conoce (pedido al backend) |
| **C. Tienda:** producto `PRUEBA-ETAPA3` | ✅ | Crear 201; el PATCH de precio lleva `isActive:true` y sigue activo; stock +2 y −1 con motivo; historial en castellano y «Stock inicial» sin «(FR-…)»; se ve en `/tienda` y en su ficha; al final queda inactivo |
| **Textos de envío** | 🔧 `b48faea`, `4919167` | Con el envío apagado, la ficha, el carrito y Pedidos prometían «envío por Andreani» y que el costo se calculaba en el checkout. Ahora dicen que la entrega se coordina |
| **Pedidos: checkout como invitado** | ✅ | `POST /public/checkout` **201**: el error `CHECKOUT_FRONTEND_NOT_CONFIGURED` del handoff ya **no pasa** en preview. Pedido `FR-2026-34F1A3BF`, en espera de pago, con stock reservado |
| **Pedidos: búsqueda y filtros** | ✅ | `orderNumber`, `customerEmail` y `status`, todos con 200 |
| **Pedidos: cancelar** el pedido [PRUEBA] | ✅ | `POST /admin/orders/{id}/cancel` 200 con `Idempotency-Key`. El pedido y el pago quedan cancelados y Mercado Pago `canceled`. El stock volvió de 4 a 5. `/compra/resultado` y `/pedido/:id` dicen que se canceló sin cobro |
| **Pagos y reintegros** | ⛔ sin confirmar el modo prueba | No se pagó (ver «Lo que solo vos podés probar») |
| **D. Moderación con el admin** (solo lectura) | ✅ | Cola, Denuncias y Usuarios cargan con 200. Preview no tiene usuarios, publicaciones ni denuncias de comunidad, así que no hubo detalle que abrir |
| **D. Comunidad en simulación** | ✅ | Del lado del usuario: publicar [PRUEBA], comentar, me gusta y denunciar, y todo persiste. Del lado del panel: aprobar, rechazar con motivo, descartar la denuncia, y suspender y reactivar al usuario |

## Qué se arregló en el frontend (9 commits)

| Commit | Qué |
|---|---|
| `5265b35` | Una foto que no existe en ninguna de las dos cuentas de Cloudinary se pedía sin fin. Ahora son como máximo 3 pedidos por foto |
| `64fc174` | La galería volvía a precargar todas las portadas cada vez que una fallaba. Ahora es una precarga por portada |
| `ece177b` | `/pedido/<id inexistente>` dice «No encontramos ese pedido» en vez de «No pudimos cargar» con «Reintentar» |
| `8a8689a` | Un perfil de comunidad con un nombre imposible dice «Este perfil no existe» en vez de «Revisá los datos» |
| `28a7faa` | Reordenar con un filtro puesto ya no repite números ni pisa los de los ítems que no se ven |
| `de754ab` | Editar una fiesta ya no borra sus otros horarios |
| `fd9d2e4` | Novedades del panel sin «0 fotos» falso |
| `b48faea`, `4919167` | La ficha, el carrito y Pedidos no prometen envío por Andreani mientras el envío no exista |

Además: `3337233` (arnés de pruebas) y `5f727f4`, `9859373` y `76ecb93` (evidencia). Antes de cada arreglo se corrieron lint (0/0),
`contrato:verificar` (0 diferencias) y el build de preview. Después se repitió el flujo con el build nuevo.

## Qué le falta al backend (para el socio, por prioridad)

El detalle, con los pedidos y respuestas de evidencia, está en [FALTA-EN-BACKEND.md](FALTA-EN-BACKEND.md), secciones «Datos de preview» y
«Prueba de punta a punta». Lo que sigue suma lo de la auditoría.

**Alta**
1. **Fotos de preview sin archivo.** 423 de los 424 registros de `GET /admin/media` apuntan a archivos que no existen en ninguna de las dos
   cuentas de Cloudinary. Por eso preview casi no muestra fotos. Las fotos nuevas sí se guardan bien, así que el problema son los datos viejos:
   hay que volver a subirlas o limpiar esos registros.
2. **Mercado Pago:** confirmar que el token de preview es de **prueba** y crear un comprador de prueba. El checkout devuelve
   `https://www.mercadopago.com.ar/checkout/v1/redirect?order_id=ORDTST…`. El prefijo `ORDTST` sugiere ambiente de prueba, pero
   `mercado-pago.client.ts` usa la URL tal cual, sin distinguir ambiente.
3. **`PATCH /admin/products/{id}` sin `isActive` desactiva el producto,** por el `.default(false)` del esquema de update (auditoría).
4. **Dirección de envío en el checkout** (y la cotización), y el módulo de **conferencias** (auditoría).

**Media**
5. **Se puede crear un producto de un libro archivado,** y si está activo aparece en `/tienda`. El backend solo verifica que el libro exista.
6. **El listado admin de novedades no trae ni portada ni cantidad de fotos** (`newsSummary`, `book-news.repository.ts:16-25`).
7. **Topes en Zod para las columnas SmallInt** y un `PUT …/reorder` en bloque (auditoría).
8. **Borrado definitivo solo existe para cronologías.** Lo `[PRUEBA]` archivado de fiestas, personas, videos, libros, novedades,
   productos y pedidos queda en la base.

**Baja**
9. Códigos propios en vez de un 409 `UNIQUE_CONSTRAINT` genérico (dos fotos principales) y en vez del 413 en texto plano de Vercel para
   subidas grandes.
10. Datos: dos fiestas reales comparten el orden 83 (`99fc2fae…` y `412a8bcc…`).
11. Observación: cada PATCH con `translations` borra y recrea esas filas con ids nuevos. Funciona, pero los ids no son estables.

## Qué quedó en la base de preview después de la limpieza

Verificado con GET. Los listados públicos no muestran nada `[PRUEBA]`. `CHECKOUT-PRUEBA-LOCAL` sigue igual (precio 1000, stock 19).

| Tipo | id | Nombre | Estado |
|---|---|---|---|
| Fiesta | `e8a1d56f…` | [PRUEBA] Fiesta auditoría | Archivada, sin fotos |
| Fiesta | `b0f8ef84…` | [PRUEBA] Fiesta etapa 2 | Archivada, sin fotos |
| Fiesta | `c692528c…`, `fcd47455…` | [PRUEBA] Orden A / B | Archivadas |
| Fiesta | `36cb61a8…` | [PRUEBA] Fiesta bilingüe | Archivada |
| Persona | `4120c74a…` | [PRUEBA] Persona etapa 2 | Archivada, sin fotos |
| Persona | `682b2e63…` | [PRUEBA] Persona bilingüe | Archivada |
| Video | `173df112…`, `e5066e22…` | [PRUEBA] Video A / B | Archivados |
| Libro | `0afaf9c3…` | [PRUEBA] Libro etapa 2 | Archivado, sin fotos |
| Novedad | `2fb574cb…` | [PRUEBA] Novedad auditoría | Borrador, sin fotos (no existe DELETE de novedades) |
| Producto | `78e99054…` | PRUEBA-ETAPA3 | Inactivo, stock 5 |
| Pedido | `ab72e4e1…` | FR-2026-34F1A3BF | Cancelado, pago cancelado, stock liberado |

Quedaron **borradas del todo**:
- las 6 fotos `[PRUEBA]` subidas;
- las 2 cronologías `[PRUEBA]`, con `DELETE …/permanent`.

A la fiesta `[PRUEBA] Fiesta auditoría` se le quitó solo el vínculo con 2 fotos reales de la biblioteca; las fotos siguen en Imágenes.

**Cambios sobre lo existente, todos restaurados y comparados con GET:**
- el orden de dos videos;
- el número de dos personas del libro real;
- el orden de Instagram y Facebook;
- el producto `CHECKOUT-PRUEBA-LOCAL` (guardado sin cambios).

Quedaron iguales salvo `updatedAt`, y en el libro, los ids de sus traducciones. Las 96 fiestas reales se compararon una por una con su orden
original: iguales. Hay un pedido pagado de otra persona (`FR-2026-A2420695`) que no se tocó.

Para que lo archivado desaparezca de la base, el socio tiene que borrarlo directamente, porque el backend no tiene borrado definitivo para eso.

## Lo que solo vos podés probar

1. **Pago y reintegros con Mercado Pago.** No se pagó porque no se pudo confirmar que preview está en modo prueba (la URL no es la de sandbox).
   Cuando el socio confirme que el token es de prueba:
   1. Pedile un **comprador de prueba** de Mercado Pago.
   2. Levantá el build como en la §7 de INFORME-AUDITORIA.
   3. Activá un producto `[PRUEBA]`, comprá 1 unidad como invitado y pagá en Mercado Pago con el comprador de prueba y una
      tarjeta de prueba oficial (documentación de Mercado Pago para desarrolladores, Checkout Pro → tarjetas de prueba;
      titular `APRO` = aprobado).
   4. Revisá:
      - `/compra/resultado`: tiene que pasar a «Pago aprobado»;
      - Panel › Pedidos: el pedido aparece **PAID**;
      - un **reintegro parcial** y después el **total**: el estado de cada reintegro tiene que ser el que muestra el panel.

   Si el pago queda en `PENDING_PAYMENT`, revisá con el socio el webhook de Mercado Pago hacia preview.
2. **Comunidad con usuarios reales.** Hace falta una cuenta de comunidad en preview. Con el registro se prueba además Turnstile y el
   email de confirmación. Después:
   - publicar `[PRUEBA]`, comentar, dar me gusta y denunciar;
   - con el admin: aprobar o rechazar en la cola, resolver la denuncia, y suspender y reactivar a **esa** cuenta.

   Acá solo se probó en simulación.
3. **Ver en el sitio cronologías y libros nuevos:** el sitio no tiene dónde mostrarlos. Es una decisión de producto, no un fallo.
