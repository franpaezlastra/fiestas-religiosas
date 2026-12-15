# Informe de la auditoría de integración frontend ↔ backend

15/12/2026 · Rama `revision-claude` (sin push: hacer push publica preview) · Avance paso a paso en
[AUDITORIA-PROGRESO.md](AUDITORIA-PROGRESO.md).

## 0. Resumen

- **Backend usado:** `backend-preview/`, clon de `teraclitos96/fiestas-religiosas-backend`, rama `preview`,
  commit **`d08cc28`** ("Trigger preview deployment"). Es un commit vacío, así que el código es el mismo que `b81eb7f`. Push deshabilitado (`NO_PUSH`). No se modificó.
- **Contrato:** 121 endpoints en [CONTRATO-API.md](CONTRATO-API.md) y `contrato-api.json`. `npm run contrato:verificar`
  pasó de **13 diferencias a 0**. Queda en el CI (`.github/workflows/contrato.yml`).
- **Pedidos repetidos:** 10 problemas (P1–P10). Corregidos todos menos dos casos menores (§3). Ninguna pantalla repite un GET
  al cargar en el build de producción.
- **Revisión de los 58 commits anteriores:** 49 CONSERVAR, 9 CORREGIR (7 commits de corrección), 0 REVERTIR.
- **Sin probar en vivo:** todo lo que escribe en una base de datos real. No hubo base local (§6). El checklist de la
  §7 cubre eso con tu usuario admin.
- **No hubo** push, merge, rebase, despliegues ni escrituras en preview: contra preview solo salieron GET, y un guard
  del medidor abortaba cualquier otro método. Abortó 0.

## 1. Afirmaciones de los documentos anteriores que eran falsas

El detalle, con archivo:línea, está en [VERIFICACION-AFIRMACIONES.md](VERIFICACION-AFIRMACIONES.md). Las importantes:

| Documento | Afirmación | Qué dice el código |
|---|---|---|
| CONTEXTO-REVISION §5.2 | Existe `GET /admin/books/{id}` | **Falso.** `book.routes.ts` no tiene GET por id; PATCH y DELETE sí. INFORME-NOCHE tenía razón (B22). |
| CONTEXTO-REVISION §5.2 | `POST /admin/products` lleva `stock` | **Falso.** El campo es `initialStock`; `stock` se descartaría en silencio y el stock quedaría en 0. Además `heightCm`, `widthCm` y `lengthCm` son obligatorios. El código del front ya estaba bien; el documento no. |
| AGENT_HANDOFF §5 #8 y CONTEXTO §4 | Se entra al panel con una cuenta de Comunidad que tenga `role: "ADMIN"` | **Falso.** `/users/auth/me` nunca devuelve `role`, y las cuentas de Comunidad son siempre `USER` (los repositorios filtran `role: "USER"`). Esa rama del front era código muerto y generaba un `GET /users/auth/me` de más en cada carga del panel. |
| INFORME-NOCHE §1.2 | "No hay ⛔: todo lo que el panel usa existe en el backend" | **Falso.** No existen los 4 `PUT …/reorder` (daban 404 antes del respaldo) ni ningún endpoint de conferencias. En producción `VITE_CONFERENCIAS_MOCKS=false`, así que `/conferencias` y el panel pedían rutas inexistentes. |
| INFORME-NOCHE #8 y PROGRESO | "Se podían guardar dos fotos principales" | **Parcial.** Zod lo acepta, pero la base lo rechaza con 409 por índices únicos parciales (`*_one_primary`, `migration.sql:764-766`). El arreglo del front sigue siendo necesario: sin él, guardar fallaba. |
| AGENT_HANDOFF §2 #7 | `INITIAL_STOCK` y `RETURN` se muestran con número de pedido | **Parcial.** `INITIAL_STOCK` no trae pedido, y `RETURN` está en el enum pero ningún código lo asigna (un reintegro no devuelve stock). |
| CONTEXTO §5.1 | Todos los errores son `{ error: { code, message } }` | **Parcial.** El 429 del limitador de `POST /auth/login` llega en texto plano. |
| PROGRESO "Falta en el backend" | "Sesión de admin en la simulación" | No es un pedido al backend: es del mock del front (el mismo INFORME-NOCHE lo dice). |
| `docs/AGENT_HANDOFF.md` (raíz) | Todo el documento | **Histórico.** Describe la fase 1 con otro deploy (Vercel) y sin tienda, comunidad ni novedades. El vigente es `frontend/docs/AGENT_HANDOFF.md`. |
| Revisión nocturna (método) | "22/22 pasos OK" contra el backend falso | Cierto pero insuficiente. El backend falso valida con los Zod reales, pero no modela UNIQUE ni SmallInt. Así se escapó, por ejemplo, el desborde de SmallInt al intercambiar números de personas de un libro (§4). |

Lo que reportaste:
- **Media llama tres veces:** ya estaba arreglado en `4f0f6d1`; hoy es una vez. Seguía pidiendo de nuevo después de guardar, y eso se corrigió.
- **Redes llama a `/admin/social-links`:** ya estaba arreglado en `4f0f6d1`.
- **Métodos equivocados:** **confirmado**. Eran los 4 `PUT …/reorder` y se corrigieron.
- **Novedades repite:** dentro de una misma pantalla no se reprodujo. Sí se pedía de nuevo en cada visita, y eso no se pudo medir contra datos reales (§6).

Una contradicción interna de esta misma auditoría: el revisor de la fase 5 escribió que no había índice para la foto principal. Se comprobó en las migraciones que sí lo hay y se corrigió el documento (`73caad7`).

## 2. Qué estaba mal, con ejemplos

| Qué | Antes | Después | Commit |
|---|---|---|---|
| Reordenar videos (igual en cronologías y fotos de una fiesta) | `PUT /admin/videos/reorder {ids}` daba 404, y recién ahí n × PATCH con base fija 10000 (si se cortaba a mitad, el próximo chocaba con el UNIQUE) | 2n × `PATCH /admin/videos/{id} {displayOrder}`: primero a provisorios por encima del orden más alto actual, después a 0…n-1; si falla, recarga el listado | `6705c3f`, `0e63acf` |
| Reordenar fiestas | `PUT /admin/celebrations/reorder` daba 404 y después iba a los PATCH | n × `PATCH /admin/celebrations/{id} {displayOrder}` en una pasada (ese orden no es único) | `6705c3f` |
| Conferencias | `GET /public/conferences?locale=es` daba 404 en cada visita; el panel hacía `GET/POST/PATCH/DELETE /admin/conferences` | Sin pedidos: la sección está escondida con `CONFERENCIAS_CAPS` y `/conferencias` redirige a `/novedades` | `fc8b3f0` |
| Detalle público de una novedad | `GET /public/books/{id}/news/{slug}?locale=es` y se leían `status`, `createdAt` y `updatedAt`, que no vienen | Sin `?locale` (lo ignoraba); status = PUBLISHED y fecha = `publishedAt` | `bfdf98e` |
| Entrar al panel | `GET /auth/me` + `GET /users/auth/me` en cada carga | Solo `GET /auth/me` | `04019fc` |
| Guardar una fiesta o una persona | `PATCH /admin/celebrations/{id}` + `GET /admin/celebrations` + `GET /admin/media` | Solo el `PATCH` | `979f152` |
| Intercambiar números de personas de un libro | Provisorio `100000+i` en `PATCH /admin/books/{id}/people/{personId} {displayNumber}`. La columna es SmallInt (máx. 32767): fallaba en la base después de haber hecho las bajas | Provisorios desde 32767 hacia abajo; el front no acepta números de más de 32767 | `13b4063` |
| Traducciones | Al abrir otra fiesta, persona o cronología se reenviaba el inglés del registro anterior (el PATCH reemplaza todas las traducciones) | Se limpian al abrir; si falla el detalle, se usan las del listado | `94e52d8` |
| Filtro "Pago rechazado" en Pedidos | No filtraba nada | `GET /admin/orders?paymentStatus=REJECTED`; un pedido CANCELLED con pago REJECTED se muestra como "Pago rechazado" | `1c526d5` |
| Reintegro reintentado | Con la misma `Idempotency-Key`, el backend devuelve el reintegro guardado aunque haya quedado FAILED, y el panel lo daba por bueno | Se mira el `status` que devuelve el backend | `8bda7de` |
| Subir fotos | Control de 4 MB sobre la suma de los archivos; el backend mide el pedido entero | Margen de 64 KB | `70b75f6` |
| Login de admin con 429 | La respuesta en texto plano rompía el armado del error y se mostraba "contraseña incorrecta" | `RATE_LIMIT_EXCEEDED`, con mensaje en castellano | `19d8056` |
| Archivar | El ítem desaparecía del listado aunque el backend lo sigue devolviendo y existe el filtro "Archivadas"; "Deshacer" fallaba sin avisar | Queda como ARCHIVED; "Deshacer" muestra el error si lo hay | `47726d1`, `3bfe901` |

## 3. Pedidos repetidos eliminados

Medidos con Playwright sobre el build de producción (`scripts/pedidos/medir.mjs`). El detalle y los JSON crudos
están en [PEDIDOS-REPETIDOS.md](PEDIDOS-REPETIDOS.md) y en `pedidos/`.

| Caso | Antes | Después |
|---|---|---|
| `/comunidad`, carga completa: fiestas, santos y provincias | 2 + 2 + 2 | 1 + 1 + 1 |
| `/comunidad` por navegación interna, viniendo de /mapa y /santos | 5 | 2 |
| Tienda → producto → Tienda: `/public/products` | 3 | 1 |
| Conferencias (lista, detalle y vuelta) | 3 + 1 (404) | 0 |
| Panel: volver por el menú a una sección de contenido | 1 | 0 (caché de 60 s; cualquier escritura en `/admin` la invalida) |
| Panel › Comunidad, clic en una pestaña | 4 | 1 |
| Panel › Comunidad › Denuncias (`reports`) | 2 | 1 |
| Panel › Pedidos, por visita | 5 | 3 (al paginar: 1) |
| Panel › Tienda, por visita | 2 | 1 |
| Guardar en Fiestas o Personas | 3 | 1 |
| Guardar en Imágenes, Cronologías o Videos | 2 | 1 |
| `/admin`, carga completa | 13 | 12 (sin `/users/auth/me`) |

Quedan dos casos, a propósito:
- `/novedades/{slug}` en carga directa pide también el listado, para "relacionadas".
- Novedades pide una vez por sesión `GET /public/books` para saber el id del libro.

El Inicio del panel sigue bajando 7 listados para los contadores (una vez por minuto). La solución real es un `GET /admin/stats` (§5).

## 4. Revisión de los commits anteriores

Tabla completa, con evidencia: [REVISION-COMMITS.md](REVISION-COMMITS.md). La hizo un revisor que no participó en las fases 2 a 4.

- **CONSERVAR (49):** los arreglos de la revisión nocturna, en general:
  - reenviar los otros idiomas;
  - personas del libro por `/books/:id/people`;
  - `displayOrder` en Redes;
  - no usar `GET /admin/books/:id`;
  - una sola foto principal;
  - la hora del video;
  - vaciar textos de media.

  También los de la fase 4 y el workflow de deploy de preview.
- **CORREGIR (9 commits → 7 correcciones):**

  | Corrección | Corrige | Qué |
  |---|---|---|
  | `13b4063` | `144e37a`, `69a184a` | SmallInt de los números de personas del libro |
  | `94e52d8` | `e6b55ae` | Traducciones de otro registro |
  | `0e63acf` | `b9b2215`, `6705c3f`, `4f0f6d1` | Base provisoria del reordenar |
  | `3bfe901` | `725617a` | "Deshacer" archivar |
  | `70b75f6` | `642be40` | Límite de 4 MB |
  | `1c526d5` | `9276813` | "Pago rechazado" |
  | `8bda7de` | `aeda952` | Reintegro FAILED |
- **REVERTIR:** ninguno.
- **Problemas que ya estaban en `fase-2`, anotados y sin corregir:**
  - con el backend real, cada novedad del panel dice "0 fotos";
  - al editar un video se reenvía el orden que hay en Redux;
  - reordenar fiestas con un filtro puesto deja números repetidos;
  - al cambiar a una persona de libro, primero se quita el vínculo viejo, y si el alta falla se pierde;
  - la clave de respaldo de `Idempotency-Key` no es un UUID (solo importa fuera de HTTPS o localhost).
- **Modo simulación:** el panel ya no se puede abrir solo con los mocks, sin ningún backend. Antes se entraba con una cuenta de Comunidad "ADMIN" falsa que en el backend real no puede existir, y todo `/admin` daba 401. Ahora se entra con `admin@prueba.com` levantando el backend falso (`scripts/e2e/README.md`).

## 5. Qué falta en el backend (para tu socio)

La lista completa, con pantalla y prioridad, está en [FALTA-EN-BACKEND.md](FALTA-EN-BACKEND.md). Todo eso está escondido o resuelto de otra forma en el frontend: ninguna pantalla llama a un endpoint que no existe. Lo urgente:

1. **`PATCH /admin/products/{id}` desactiva el producto si no se manda `isActive`.** `updateProductSchema = base.partial()` hereda `isActive: z.boolean().default(false)`, y en Zod 4 el default se aplica también dentro de `.partial()`. Pedido: quitar los `.default()` del esquema de update (`product.schemas.ts`). El front de hoy siempre manda `isActive`, pero es una trampa.
2. **Conferencias:** no existe el módulo (`/public/conferences`, `/admin/conferences`). Falta además escribir el contrato para el socio: `docs/CONFERENCIAS_API_CONTRATO.md`, citado en el código, no existe.
3. **Dirección de envío en el checkout** (y cotización y sucursales) para la tienda.
4. **Topes en Zod para las columnas SmallInt** (`displayNumber`, `mapNumber`, páginas): hoy la base devuelve un `DATABASE_ERROR` genérico a mitad del guardado.
5. **`PUT …/reorder` en bloque y en una transacción** (fiestas, fotos, cronologías, videos, redes): hoy son 2n PATCH.
6. **`GET /admin/stats`:** contadores del Inicio del panel.
7. **Formato JSON en el 429 de `POST /auth/login`.**

## 6. Qué quedó sin probar en vivo y por qué

**No hubo base de datos local.** Docker Desktop está instalado pero su motor no corría, no hay servidor Postgres, y la instalación de Postgres embebido por npm fue rechazada por el control de permisos. Tampoco hay usuario admin de preview. Por eso, todo lo siguiente se verificó **leyendo** los services, repositories, `schema.prisma` y las migraciones de backend-preview:

- Reemplazo de listas anidadas: traducciones, horarios, hitos e imágenes.
- Los UNIQUE de `displayOrder`, los SmallInt y los índices de foto principal.
- El upsert de redes por `platform` y su reordenamiento en dos fases.
- El corte de 4 MB sobre el pedido entero.
- Tienda y pedidos contra Mercado Pago:
  - `Idempotency-Key`;
  - cancelaciones;
  - reintegros;
  - estados.
- Comunidad y Novedades con datos reales. Preview no tiene publicaciones ni novedades, y el backend falso no implementa esos módulos. Por eso no se midió el "después" de los pedidos de esas pantallas sin mocks.
- El checkout de punta a punta. Sigue bloqueado por `CHECKOUT_FRONTEND_NOT_CONFIGURED` (handoff, problema #1).
- El cambio de FTPS en `deploy-donweb.yml`, que solo se comprueba en un deploy real.

Contra el backend falso, que valida con los Zod de backend-preview, sí corrieron `panel-contenido.mjs` (22/22) y `panel-simulacion.mjs` (5/5).

## 7. Checklist para probar con tu usuario admin en preview

**Importante:** preview (`preview.fiestasreligiosas.com`) todavía tiene el build viejo (`4f0f6d1`). Estos cambios no están publicados. Probalos en local contra la API de preview:

```bash
cd frontend
git switch revision-claude
# En Git Bash: MSYS_NO_PATHCONV=1 evita que convierta /api/v1 en una ruta de Windows.
# VITE_API_URL=/api/v1 es OBLIGATORIO: sin eso el build usa .env.production, que apunta a la API de PRODUCCIÓN.
MSYS_NO_PATHCONV=1 VITE_API_URL=/api/v1 npm run build
npm run preview -- --port 4173      # el proxy /api va a api-preview
```

Abrí `http://localhost:4173` con DevTools → Network, filtro `api/v1` y "Preserve log". Lo que crees, nombralo con `[PRUEBA]`.

| # | Qué tocar | Qué debería pasar | ¿Escribe en preview? |
|---|---|---|---|
| 1 | `/ingresar` con tu usuario admin | `POST /users/auth/login` da 401 y después `POST /auth/login` da 200. Entra a `/admin`. Hay **un** `GET /auth/me` y **ningún** `GET /users/auth/me`. | No (solo abre sesión) |
| 2 | `/admin` (Inicio). Después andá a Fiestas y volvé a Inicio antes de un minuto | Cada GET aparece una vez. Al volver no se repiten los listados. | No |
| 3 | Panel › Redes | Un solo `GET /public/social-links`; ningún `/admin/social-links` ni 404. | No |
| 4 | Panel › Imágenes | Un solo `GET /admin/media`. Si hay fotos rotas, son las que se borraron de Cloudinary (handoff #8). | No |
| 5 | Sitio: menú sin "Conferencias"; entrá a `/conferencias`. Después andá a `/tienda` → un producto → `/tienda` | Redirige a `/novedades` sin pedir `/public/conferences`. `/public/products` se pide una sola vez en todo el recorrido. | No |
| 6 | Panel › Fiestas › "+ Cargar una fiesta": `[PRUEBA] Fiesta auditoría`, provincia, día y mes → Crear | `POST /admin/celebrations` da 201. Aparece en el listado sin un GET de listado después. | **Sí** (crea una fiesta en borrador) |
| 7 | Editá esa fiesta: cambiá la localidad → Guardar | Solo `PATCH /admin/celebrations/{id}`, sin GET después. La dirección web no cambia. | **Sí** |
| 8 | En esa fiesta: Fotos → agregá 2 de la biblioteca, hacé principal la segunda, reordenalas → Guardar | `POST …/images` y `PATCH …/images/{imageId}`; ningún `PUT …/images/reorder`. Una sola principal. Al recargar, el orden se mantiene. | **Sí** |
| 9 | Panel › Personas: abrí una persona que tenga inglés (en el GET del detalle, `translations` trae `en`). Agregá un punto al final de la bio corta → Guardar. Después sacalo y guardá de nuevo | En el Payload del PATCH, `translations` lleva `es` **y** el `en` igual que antes. Después del guardado, el inglés sigue estando. | **Sí** (reversible) |
| 10 | Panel › Videos → modo ordenar: mové un video → Guardar. Después dejalo como estaba | Solo `PATCH /admin/videos/{id}` (dos por video: provisorio y final). Ningún `PUT /admin/videos/reorder` ni 404. Al recargar, el orden se mantiene. | **Sí** (reversible) |
| 11 | Panel › Libros: intercambiá el número de dos personas del libro → Guardar. Después volvé a dejarlos como estaban | `PATCH /admin/books/{id}/people/{personId}` con un número provisorio de 32767 o menos. Sin error. | **Sí** (reversible) |
| 12 | Panel › Fiestas: archivá la `[PRUEBA]` y tocá "Deshacer" en el aviso. Después archivala de nuevo | `DELETE /admin/celebrations/{id}`. La fiesta sigue visible con el filtro "Archivadas". "Deshacer" la recupera, o muestra el error. | **Sí** |
| 13 | Panel › Tienda: abrí `CHECKOUT-PRUEBA-LOCAL` y guardá sin cambiar nada. Mirá "Historial de stock" | En el Payload del PATCH va `"isActive": true` y el producto sigue activo. Los movimientos están en castellano, y el de stock inicial aparece sin `(FR-…)`. | **Sí** (no cambia valores) |
| 14 | Panel › Pedidos: filtro "Pago rechazado" | `GET /admin/orders?…paymentStatus=REJECTED`. No aparecen tarjetas ni filtro de En preparación, Enviado ni Entregado. | No |
| 15 | Panel › Comunidad: pasá por todas las pestañas y abrí Denuncias | Las estadísticas se piden una vez al entrar, no en cada clic. Denuncias hace **un** `GET /admin/community/reports`. | No |

Si algo falla, anotá el pedido (método, URL, status y respuesta) y el paso. Al terminar, la fiesta `[PRUEBA]` queda archivada.

## 8. Commits de esta auditoría

```
git log --reverse --format='%h %s' 9f22834..revision-claude
```

- **Fases 0 a 3:** `711fb3b` … `637737a`.
- **Fase 4:** `fc8b3f0` … `65b8853`, 15 commits.
- **Fase 6:** `21b1aaf` y `10dba21`.
- **Fase 5:** `13b4063` … `33ee9c7`.
- **Correcciones de documentos:** `73caad7`.
- **Este informe:** el último commit.

Cómo actualizar el contrato cuando cambia el backend: [COMO-ACTUALIZAR-CONTRATO.md](COMO-ACTUALIZAR-CONTRATO.md).
