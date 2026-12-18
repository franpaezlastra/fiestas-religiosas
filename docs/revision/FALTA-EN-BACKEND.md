# Lo que el frontend necesita y el backend no tiene

Contra `backend-preview` (rama `preview`, commit `d08cc28`). Fase 4 de la auditoría, 15/12/2026.

Todo lo de esta lista está **escondido o resuelto de otra forma en el frontend**: ninguna pantalla llama a
un endpoint que no existe. Cada fila dice qué capacidad (`*_CAPS` / `capacidades` en el `*Api.js`) hay que
prender cuando el socio lo agregue.

Prioridad: **alta** = hoy falta una sección entera o hay un riesgo de perder datos; **media** = el panel
o el sitio funcionan, pero con un rodeo caro o una función menos; **baja** = comodidad.

## Contenido del panel

| Endpoint | Para qué | Pantalla | Prioridad |
|---|---|---|---|
| `GET /public/conferences`, `GET /public/conferences/{slug}` | Listado y detalle públicos de "Conferencias y recorridos". Hoy no hay ningún módulo de conferencias (`src/app.ts:116-181`). El contrato que espera el front está en las firmas de `conferenciasApi.js`/`conferenciasMock.js` (el `docs/CONFERENCIAS_API_CONTRATO.md` que citan no está en este repo: falta escribirlo para el socio). Al tenerlo: `capacidades.disponible = true` en `src/services/conferencias/conferenciasApi.js`. | Sitio `/conferencias`, `/conferencias/:slug` (hoy redirigen a `/novedades`) | alta |
| `GET/POST /admin/conferences`, `PATCH/DELETE /admin/conferences/{id}` | Cargar, editar y quitar conferencias. Misma capacidad que la fila anterior. | Panel › Conferencias (hoy fuera del menú; la ruta vuelve a Inicio) | alta |
| `PATCH /admin/products/{id}` sin `.default()` en el esquema de update | `updateProductSchema = base.partial()` hereda `isActive: z.boolean().default(false)` (y `currency .default("ARS")`): un PATCH que no manda `isActive` **desactiva el producto** sin avisar. El front de hoy siempre manda `isActive` (`ProductoLibroForm.jsx`, `aBodyLibro`), pero cualquier PATCH parcial nuevo (por ejemplo, cambiar solo el precio) lo apagaría. Pedido: quitar los `.default()` del esquema de update (`src/modules/products/product.schemas.ts:17-42`). | Panel › Tienda | alta |
| `PUT /admin/{celebrations,timelines,videos}/reorder` y `PUT /admin/celebrations/{id}/images/reorder` (body `{ ids }`) | Reordenar en un solo pedido y en una transacción. Hoy el front manda un PATCH de `displayOrder` por fila, y donde el orden es UNIQUE (fotos de una fiesta, cronologías, videos, redes) dos pasadas (primero a números provisorios por encima del orden más alto actual y después a 0…n-1): 2·n pedidos, y si uno falla a mitad queda un orden provisorio. | Panel › Fiestas, Cronologías, Videos, Redes y fotos de una fiesta (modo ordenar) | media |
| `GET /admin/books/{id}` | Detalle de un libro para editar. Hoy el panel usa el listado completo `GET /admin/books` (que ya trae todo), así que funciona; el pedido es para no bajar todos los libros cuando crezca el catálogo. | Panel › Libros | baja |
| `GET /admin/social-links` | Listar redes con la sesión del panel. Hoy se leen por `GET /public/social-links` (misma tabla, `src/services/index.js`, `socialService.adminList`). Funciona; falta si alguna vez hay redes no publicadas. | Panel › Redes | baja |
| `GET /admin/videos/{id}` | Detalle de un video para editar. Hoy se edita con la fila del listado `GET /admin/videos`. | Panel › Videos | baja |
| `GET /admin/stats` (conteos por sección, pendientes de moderación, denuncias abiertas, pedidos por estado) | Inicio del panel muestra contadores bajando 7 listados completos, 3 listados de comunidad y un conteo de pedidos. Con caché (fase 4, P5) pasa una vez por minuto, pero sigue siendo caro. | Panel › Inicio | media |
| `GET /admin/orders` con totales por estado en la respuesta | Las tarjetas de Pedidos hacen un `GET /admin/orders?page=1&pageSize=1&status=X` por estado. | Panel › Pedidos | baja |
| `GET /admin/books/{bookId}/news` sin conocer el id del libro, o `bookId` en la configuración | Novedades pide `GET /public/books` solo para averiguar el id del libro (una vez por sesión; se puede fijar con `VITE_NOVEDADES_BOOK_ID`). | Panel › Novedades, sitio `/novedades` | baja |

## Novedades del libro (`NOVEDADES_CAPS`, `src/services/novedades/novedadesApi.js`)

| Endpoint | Para qué | Pantalla | Prioridad |
|---|---|---|---|
| Campos `type`, `eventDate`, `place`/`provinceId`, `summary`, `externalUrl` en `POST/PATCH /admin/books/{bookId}/news` y en las respuestas públicas | Tipo (presentación, muestra, prensa), fecha y lugar del evento, resumen de la tarjeta y link a la nota. Capacidades `tipo`, `fechaEvento`, `lugar`, `resumen`, `linkExterno`. Hoy la fecha que se muestra es la de publicación. | Panel › Novedades, sitio `/novedades` | media |
| Texto alternativo por foto en `gallery` | Capacidad `descripcionFotos`. Hoy todas las fotos usan el título como `alt`. | Panel › Novedades | media |
| Portada y cantidad de fotos (`coverImage`, `imagesCount`) en `GET /admin/books/{bookId}/news` | El listado del panel usa `newsSummary` (`book-news.repository.ts:16-25`: id, bookId, title, slug, status, fechas), sin `images`. El panel decía «0 fotos» en cada novedad (prueba en preview, etapa 3: `[PRUEBA] Novedad auditoría` con 2 fotos → «Novedad · 0 fotos»). Desde la etapa 3 el panel no muestra el número ni la tarjeta «Fotos» cuando no lo sabe (sin pedir el detalle de cada una); las fotos se ven al abrir la novedad. | Panel › Novedades | baja |
| `DELETE /admin/books/{bookId}/news/{newsId}` (o estado `ARCHIVED`) | Capacidad `archivar`. Hoy "quitar" pasa la novedad a borrador. | Panel › Novedades | baja |

## Tienda y pedidos (`SHOP_CAPS`, `src/services/shop/shopApi.js`)

| Endpoint | Para qué | Pantalla | Prioridad |
|---|---|---|---|
| Dirección de envío en `POST /checkout` (y `GET /shipping/quote`, `GET /shipping/branches`) | Capacidades `envio`, `enviosAndreani`. Hoy el checkout solo lleva `items` y `customer` y la entrega queda "a coordinar". | Sitio `/checkout`, Panel › Pedidos | alta |
| `PATCH /admin/orders/{id}/status` (y que alguien asigne PREPARING/SHIPPED/DELIVERED) | Capacidad `cambioDeEstado`. Los estados existen en el enum pero nada los pone; sin esto el panel esconde las tarjetas y el filtro de esos estados. | Panel › Pedidos | media |
| `POST /admin/orders/{id}/shipment`, etiqueta de envío | Capacidad `enviosAndreani`. | Panel › Pedidos | media |
| `dni` en `customer` del checkout | Capacidad `dni` (lo pide Andreani). | Sitio `/checkout` | media |
| `GET /public/orders/{publicToken}` con artículos | Capacidad `detallePedidoPublico`. Hoy solo hay `/public/orders/{id}/status`. | Sitio `/pedido/:publicToken` | baja |
| `POST /public/orders/{id}/withdrawal` | Capacidad `arrepentimiento` (botón de arrepentimiento, ley 24.240). | Sitio `/arrepentimiento` | media |
| Categorías (`GET/POST /admin/categories`), configuración de tienda (`GET/PATCH /admin/shop/settings`), opciones y combos | Capacidades `categorias`, `configuracion`, `opcionesYCombos`. | Panel › Tienda | baja |
| `GET /public/products/{slug}` | Ficha de un producto. Hoy `getProduct` baja todo el catálogo y busca por id (con caché en Redux desde la fase 4). | Sitio `/tienda/:slug` | baja |
| Revalidar carrito (`POST /public/cart/validate`) | Hoy `validateCart` compara con el catálogo público completo. | Sitio `/carrito`, `/checkout` | baja |

## Comunidad (`COMMUNITY_CAPS`, `src/services/community/communityApi.js`)

| Endpoint | Para qué | Pantalla | Prioridad |
|---|---|---|---|
| `DELETE /community/comments/{id}` y desde el panel | Capacidades `borrarComentario`, `moderarComentariosSueltos`. | Sitio (publicación), Panel › Comunidad | media |
| Moderar publicaciones en cualquier estado: `GET /admin/community/posts?status=`, quitar y restaurar | Capacidades `moderarTodosLosEstados`, `quitarYRestaurarPublicaciones`. Hoy la cola solo trae `PENDING`. | Panel › Comunidad › Cola | media |
| Denunciar perfiles (`targetType: USER`) e historial de denuncias resueltas | Capacidades `denunciarUsuarios`, `historialDenuncias`. | Sitio `/comunidad/u/:username`, Panel › Denuncias | baja |
| Suspender desde una denuncia y guardar el motivo (`POST /admin/community/users/{id}/suspend` con `reason`) | Capacidades `suspenderDesdeDenuncia`, `motivoSuspension`. | Panel › Comunidad | media |
| `GET /admin/community/users?status=` y `GET /admin/community/users/{id}` con publicaciones y denuncias | Capacidades `filtrarUsuariosPorEstado`, `detalleCompletoUsuario`. | Panel › Comunidad › Usuarios | baja |
| Palabras bloqueadas (`GET/PUT /admin/community/blocked-words`) | Capacidad `palabrasBloqueadas`. | Panel › Comunidad | baja |
| `GET /admin/community/stats` | Ver "GET /admin/stats" arriba: hoy se cuentan con 3 listados. | Panel › Comunidad, Inicio | baja |
| `commentsCount` en publicaciones, estadísticas de perfil (`posts`, `likesReceived`), `createdAt` e `id` en `GET /public/community/users/{username}` | Capacidades `contadorComentarios`, `estadisticasPerfil`. Sin `createdAt` el perfil no dice "en la comunidad desde". | Sitio `/comunidad`, `/comunidad/u/:username` | baja |
| `likesCount` y `author` en `GET /community/posts/{id}` (publicación propia) | La vista de la publicación propia (borrador o en revisión) muestra 0 "me gusta"; hoy es correcto porque no publicadas no reciben likes. | Sitio (mi publicación) | baja |
| Editar mientras está en revisión | Capacidad `editarEnRevision`. | Sitio `/comunidad/publicar` | baja |
| Exportar mis datos (`GET /me/export`) | Capacidad `exportarDatos`. | Sitio `/comunidad/mi-cuenta` | baja |
| Disponibilidad de username (`GET /public/community/usernames/{u}/available`) | Hoy se usa `GET /public/community/users/{username}` y se mira el 404. | Sitio `/comunidad/registro` | baja |

## Otros detalles de transporte

| Endpoint | Para qué | Pantalla | Prioridad |
|---|---|---|---|
| Tope en Zod para los números que van a columnas `SmallInt` (`displayNumber`, `mapNumber`, páginas, capítulo; máximo 32767, `prisma/schema.prisma`) | Hoy Zod no limita y la base rechaza con un 400 `DATABASE_ERROR` genérico, a veces después de haber hecho otros cambios en el mismo guardado. El front ya limita a 32767 (fase 5, `13b4063`). | Panel › Libros, Personas | media |
| Handler JSON para el limitador de `POST /auth/login` (`{ error: { code: "RATE_LIMIT_EXCEEDED" } }`) | Hoy responde 429 en texto plano. El front ya lo trata (fase 4), pero conviene el mismo formato que el resto. | `/ingresar` | baja |

## Datos de preview (prueba de punta a punta, etapa 1, 15/12/2026)

| Qué | Evidencia | Efecto | Prioridad |
|---|---|---|---|
| Los archivos de las fotos de preview no están en Cloudinary | `GET /admin/media` devuelve 424 registros (`storageProvider: CLOUDINARY`); para 423, `GET https://res.cloudinary.com/{duuwqmpmn\|m6cqtqba}/image/upload/<storageKey>` da **404 en las dos cuentas** (también con la transformación que usa el sitio, `c_limit,w_640,q_auto,f_auto/`). Ej.: `fiestas-marianas/nqfhmaixsut55ewweno1` (portada de Nuestra Señora de Belén), `fiestas-marianas/yv3tdfilfcvqbvhivdog` (vitral de Maradona). La cuenta responde bien (`/demo/image/upload/sample.jpg` → 200). Es el handoff #8 (se borraron de Cloudinary), o quedaron como privadas. | Preview casi sin fotos: Panel › Imágenes con miniaturas rotas, `/galeria` sin portadas, 16 fotos rotas en `/francisco` y 3 en `/tres-argentinos`. El front ya no se cuelga con esto (`5265b35`, `64fc174`), pero no se puede probar nada visual de fotos hasta volver a subirlas o restaurarlas. | alta (para probar en preview) |
| Fotos subidas en la etapa 2 sí existen | Las fotos `[PRUEBA]` subidas el 15/12 (`POST /admin/media` 201) dan 200 en `res.cloudinary.com/duuwqmpmn/…`. El problema de arriba es solo de los datos viejos. | — | — |
| Dos fiestas con el mismo `displayOrder` (83) | `GET /admin/celebrations`: `99fc2fae…` (Virgen del Güer Aike) y `412a8bcc…` (Virgen del valle) tienen 83; ninguna tiene 0. `Celebration.displayOrder` no es UNIQUE. | Si se reordena con un filtro que incluya a las dos, el front (`28a7faa`) numera el listado entero 0, 1, 2… y manda solo las que cambian (muchas). No se probó en vivo para no mover fiestas reales. | baja |

## Prueba de punta a punta, etapa 2 (15/12/2026)

| Qué | Evidencia | Efecto en el front | Prioridad |
|---|---|---|---|
| Subidas de más de ~4,5 MB: las corta Vercel con texto plano, no el backend | `POST /admin/media` multipart con un PNG de 5,3 MB → **413** `Request Entity Too Large FUNCTION_PAYLOAD_TOO_LARGE gru1::…` (texto, no JSON). El `MEDIA_UPLOAD_TOO_LARGE` de `media-upload.middleware.ts` solo llega a responder entre 4 y 4,5 MB. | Ninguno: el front avisa antes de mandar («La foto pesa 5,3 MB y el máximo es 4 MB…», sin POST) y si llegara un 413 lo traduce por status («Lo que intentás guardar es demasiado grande.», `errores.js`). | baja |
| Dos fotos principales en una persona → 409 genérico | `PATCH /admin/people/{id}` con `images` de 2 elementos `isPrimary: true` → **409** `{"code":"UNIQUE_CONSTRAINT","message":"A record with those values already exists"}` (índice parcial `person_images_one_primary`); la persona queda como estaba. | Ninguno: el front manda siempre una sola principal (`serializeImages`). Un código propio (`PRIMARY_IMAGE_DUPLICATED`) sería más claro si otro cliente lo manda. En fiestas no pasa: `POST/PATCH …/images` con `isPrimary: true` desmarca la anterior. | baja |
| `PATCH /admin/celebrations/{id}` con `schedules` reemplaza la lista entera | `celebration.repository.ts:143` borra todos los horarios y crea los que vienen. En preview, editar `[PRUEBA] Fiesta bilingüe` (2 horarios) mandaba 1 y borraba el otro. | Arreglado en el front (`de754ab`): se reenvían los demás horarios tal cual. El panel edita solo el primer horario; agregar o quitar otros no se puede desde la pantalla. | — (documentado) |

## Prueba de punta a punta, etapa 3 (16/12/2026)

| Qué | Evidencia | Efecto en el front | Prioridad |
|---|---|---|---|
| Confirmar que Mercado Pago de preview está en modo prueba | El checkout ya anda (handoff #1 resuelto: `POST /public/checkout` 201). Pero `checkoutUrl` es `https://www.mercadopago.com.ar/checkout/v1/redirect?order_id=ORDTST…&pref_id=3817736822-…`: no es `sandbox.mercadopago.com.ar` y `mercado-pago.client.ts` usa la API de Orders sin distinguir ambiente. El prefijo `ORDTST` sugiere credenciales de prueba, sin certeza. | Ninguno. No se pagó en la prueba. Falta que el socio confirme el token de prueba y que haya un comprador de prueba para probar pago aprobado, `/compra/resultado` y reintegros. | alta (para probar pagos) |
| Producto de un libro archivado | `POST /admin/products` con `bookId` de un libro ARCHIVED → 201 (`product.service.ts` solo verifica que el libro exista); con `isActive:true` aparece en `GET /public/products` y en `/tienda`. | El panel ofrece todos los libros en el selector. Si se quiere evitar, que el backend rechace libros no publicados (o el panel los marque). | baja |
| Sin borrado definitivo salvo cronologías | Solo existe `DELETE /admin/timelines/{id}/permanent`. Fiestas, personas, videos y libros solo se archivan; novedades solo pasan a borrador; productos solo `isActive:false`. Lo `[PRUEBA]` archivado de la prueba sigue en la base (lista en `docs/revision/preview/etapa3.md`). | Ninguno. | baja (limpieza a mano en la base) |

## Encontrado probando Comunidad como usuario (17/12/2026, preview)

| # | Qué falta | Dónde | Qué hace hoy el front |
|---|---|---|---|
| C1 | **Borrar una publicación propia** enviada (en revisión, publicada o rechazada). `DELETE /community/posts/:id` solo descarta borradores (`deleteDraft`). Es un derecho del usuario (ley de datos personales). | `post.repository.ts` `deleteDraft` | Esconde "Borrar" (`borrarPublicaciones: false`). |
| C2 | **Editar** una publicación rechazada para reenviarla (y opcionalmente una en revisión). `lockEditablePost` solo acepta `DRAFT` y `PUBLISHED`. | `post.repository.ts` `lockEditablePost` | Muestra "Editar" solo en publicadas (`editarEnRevision: false`). |
| C3 | **Email al aprobar o rechazar** una publicación. Hoy solo se mandan los emails de cuenta. | módulo de moderación | Se sacó "te avisamos por email" (`avisoPorEmail: false`). |
| C4 | **Nombres de usuario reservados** (admin, moderador, soporte, fiestasreligiosas…). `PATCH /me` aceptó `admin`. | validación de `username` | El formulario los frena (`USUARIOS_RESERVADOS` en `utils/comunidad.js`), pero la API no. |
| C5 | **Tapa en `GET /me/posts`**: no trae `images`/`coverImage`, así que Mis publicaciones muestra la miniatura vacía. | `listOwnPosts` | Recuadro gris. |
| C6 | `/public/people/holiness` trae también siervos de Dios, pero la comunidad solo acepta santos y beatos (`COMMUNITY_PEOPLE_INVALID`). No es un error, pero conviene un filtro `?canonizationStage=SAINT,BLESSED`. | `people.repository.ts` | El front filtra por `canonizationStage`. |

## Envío con Andreani vía Envia (18/12/2026, backend `bdb02c9`)

| # | Qué falta | Dónde | Qué hace hoy el front |
|---|---|---|---|
| E1 | **Piso / depto** en el domicilio. `shippingAddressSchema` solo tiene `street`, `number`, `city`, `state` y `postalCode`; sin el depto, Andreani no puede entregar en un edificio. Envia acepta `reference` en la dirección. | `commerce.schemas.ts` `shippingAddressSchema` | Lo agrega a la calle entre paréntesis: `Av. Corrientes (Piso 3 B)` + altura `1234`. |
| E2 | Un pedido viejo (sin `shippingDetails`) no se puede despachar desde el panel (`ORDER_SHIPPING_DETAILS_MISSING`). | `shipment.service.ts` | El panel dice "coordiná la entrega con el comprador". |
| E3 | `DELIVERED` no lo asigna nada (no hay webhook de seguimiento de Envia). | — | El panel no ofrece ese estado. |
| E4 | **`PATCH /admin/products/:id` parcial desactiva el producto.** `updateProductSchema = base.partial()`, pero `isActive` tiene `.default(false)` y en Zod 4 el default se aplica aunque el campo sea opcional. Un PATCH solo con `{ weightGrams, …medidas }` dejó el libro oculto de la tienda (`PRODUCT_NOT_FOUND` al cotizar). Pasa lo mismo con `currency`. Arreglo: sacar los `.default()` del esquema de edición. | `product.schemas.ts` | El panel siempre manda `isActive`, así que no le pasa. Se reactivó el producto a mano en preview (18/12). |
