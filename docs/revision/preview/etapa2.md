# Prueba contra preview — Etapa 2 (15/12/2026)

Contenido del panel (C), lo que quedó sin probar en vivo (B) y el bug viejo de reordenar con filtro (G).
Build local `MSYS_NO_PATHCONV=1 VITE_API_URL=/api/v1 npm run build` servido con `npm run preview -- --port 4173 --strictPort`
(proxy `/api` → `https://api-preview.fiestasreligiosas.com`). Antes de cada corrida `GET /api/v1/public/provinces` → 200 (24).
Usuario: admin real de preview. **Logins en toda la etapa: 1** (`POST /users/auth/login` 401 + `POST /auth/login` 200); todas las
corridas reusaron esa sesión. **El guard de producción no se disparó nunca.**

Script: `scripts/preview/etapa2.mjs <bloque>` (reusa `arnes.mjs`). Bloques: `fotos`, `ordenFiltro`, `ordenRestaurar`, `fiestas`,
`fiestaBilingue`, `personas`, `cronologias`, `videos`, `libros`, `redes`, `limpieza`. Cada paso mira la red (método, path,
status, body), la pantalla y, después de recargar, el estado por `GET` del admin y de la API pública (sin sesión).

**Cloudinary en localhost.** El front elige la nube por hostname (`src/utils/cloudinary.js`): en `localhost` usa la de
producción (`m6cqtqba`) aunque el backend devuelva la URL de preview, y las fotos recién subidas salen rotas solo por estar en
localhost (primera corrida de `fotos`: 4 miniaturas rotas; `…/m6cqtqba/…` 404, `…/duuwqmpmn/…` 200). En
`preview.fiestasreligiosas.com` usa la de preview. El script redirige `m6cqtqba → duuwqmpmn` solo para imágenes, para ver lo
mismo que en preview. No es un fallo del sitio desplegado.

Leyenda: ✅ anda · 🔧 arreglado en el front (commit) · ⛔ backend/datos (con evidencia) · ℹ️ límite documentado.

## C · CRUD de contenido

| Flujo | Resultado | Evidencia |
|---|---|---|
| Imágenes: subir 4 fotos `[PRUEBA]` (PNG de ~7 KB generados en el navegador) y ponerles título | ✅ | `POST /admin/media` 201 ×4 (ids `35dacd3b`, `fcd9cd07`, `1505813f`, `04a494b9`), se abre «Datos de la foto» y `PATCH /admin/media/{id}` 200 con el título. Buscando «[PRUEBA] Foto»: 4 tarjetas, 0 miniaturas rotas (con la redirección de nube de arriba). |
| Imágenes: borrar una en uso / una sin uso | ✅ | En uso (contratapa del libro `[PRUEBA]`): `DELETE /admin/media/{id}` 409 `MEDIA_IN_USE` → aviso «Esa imagen se está usando en el sitio. Quitala primero de donde aparece.», la foto sigue. Sin uso (`[PRUEBA] Foto para borrar`, `8ab142dc`): `POST` 201 + `DELETE` 204, no está al recargar. |
| Fiestas: publicar sin foto ni ubicación | ✅ | Sin POST; avisa «Para publicar hace falta una foto principal…» y «…hace falta la ubicación». |
| Fiestas: crear `[PRUEBA] Fiesta etapa 2` publicada (Jujuy, 12 de diciembre, `-23.2, -65.35`, foto principal `[PRUEBA] Foto 1`) | ✅ | `POST /admin/celebrations` 201 id `b0f8ef84-2e75-4efd-9bfb-bc298de5cc53`, PUBLISHED, slug `prueba-fiesta-etapa-2`, 1 horario, 1 imagen principal. Aparece en el listado; al recargar igual. |
| Fiestas: verla en el sitio | ✅ | `GET /public/celebrations?locale=es` la incluye; `/mapa` la muestra en el calendario; `/galeria?fiesta={id}` la muestra (0 fotos rotas). |
| Fiestas: editar localidad y ficha | ✅ | Un `PATCH /admin/celebrations/{id}` 200; al recargar guardado, sigue PUBLISHED con su foto. |
| Fiestas: archivar | ✅ | `DELETE` 204 → ARCHIVED al recargar; ya no está en `GET /public/celebrations`. |
| Personas: crear `[PRUEBA] Persona etapa 2` santa, publicada, con 2 fotos (la 2.ª principal) | ✅ | En pantalla una sola «Principal». `POST /admin/people` 201 id `4120c74a-0a88-4bf9-b5d5-44d892ea7eab`, `images` con un solo `isPrimary` (Foto 2). En el listado; al recargar igual. |
| Personas: verla en `/santos` | ✅ | `GET /public/people/holiness?locale=es` la incluye; `/santos` muestra el nombre. |
| Personas: editar el resumen; quitar una foto | ✅ | Resumen: `PATCH` 200 **sin** `images` (las fotos siguen 2). Quitar la no principal: `PATCH` 200 con `images` ×1 (principal); al recargar 1 foto. |
| Personas: archivar y Deshacer | ✅ | `DELETE` 204 → ARCHIVED, sale de `/public/people/holiness`; Deshacer → `PATCH {"status":"PUBLISHED"}` 200. (Se archivó al final, en la limpieza.) |
| Cronologías: crear A (publicada, 3 hitos, foto en el 1.º) y B (borrador, 1 hito) | ✅ | `POST /admin/timelines` 201: A `41ae4893-3334-4d2e-8d95-0b21b9d664d9` (code `PRUEBA_CRONOLOGIA_A`, orden 26, hitos 0/1/2 con «1 de enero de 2001»…), B `d5156e55-c5b7-4c8e-b6bf-fe2bcdf36794` (orden 27). En el listado. |
| Cronologías: verlas en el sitio | ✅ ℹ️ | `GET /public/timelines` incluye A y no B. `/francisco` **no** la muestra: el sitio solo usa los códigos fijos `FRANCISCO_ARGENTINA` y `FRANCISCO_PAPADO` (`src/utils/timelinesAdapter.js`). Una cronología nueva no tiene dónde verse. |
| Cronologías: archivar B (y A en la limpieza) | ✅ | `DELETE` 204 → ARCHIVED. |
| Videos: crear A (publicado) y B (borrador) | ✅ | `POST /admin/videos` 201: A `173df112-ec0f-47bc-afd4-e760d9271ccf` (`jNQXAC9IVRw`, orden 2), B `e5066e22-c296-4c3c-a1d8-534e0ca0149d` (`aqz-KE-bpKQ`, orden 3). El título se completó solo desde YouTube («Me at the zoo», «Big Buck Bunny…») y se cambió a mano. |
| Videos: A en `/video` | ✅ | `GET /public/videos` incluye A y no B; `/video` muestra «[PRUEBA] Video A». |
| Videos: editar descripción | ✅ | `PATCH` 200 (mismo `displayOrder`); al recargar guardado. |
| Videos: archivar A y B | ✅ | `DELETE` 204 ×2; A ya no está en `GET /public/videos`. |
| Libros: publicar sin tapa ni contratapa | ✅ | Sin POST; avisa «Para publicar el libro hace falta la foto de la tapa» / «…de la contratapa». |
| Libros: crear `[PRUEBA] Libro etapa 2` publicado (ISBN `PRUEBA-0000002`, tapa Foto 3, contratapa Foto 4, personas `[PRUEBA] Persona etapa 2` nº 32767 y `[PRUEBA] Persona bilingüe` nº 1) | ✅ | `POST /admin/books` 201 id `0afaf9c3-8f29-45de-8c53-a7cbf6d00d4c` con `images` COVER + BACK_COVER y `people` [32767, 1]. (El paso del script marcó error al leer la respuesta, que pasa los 4000 caracteres del registro; se corrigió el script. El estado se verificó por `GET /admin/books`: PUBLISHED, COVER `1505813f`, BACK_COVER `04a494b9`, números 32767 y 1.) |
| Libros: verlo en el sitio | ✅ ℹ️ | `GET /public/books` lo incluye. El sitio no tiene página de libros: `/creditos` es fija (`SeccionCreditos.jsx` no pide libros). |
| Libros: archivar | ✅ | `DELETE` 204 → ARCHIVED; fuera de `GET /public/books`. |
| Redes: leer | ✅ | Panel: un `GET /public/social-links` (INSTAGRAM 0, FACEBOOK 1), ningún `/admin/social-links`. |
| Redes: reordenar y volver | ✅ | Ida: `POST /admin/social-links` ×4 (FACEBOOK→10000, INSTAGRAM→10001, FACEBOOK→0, INSTAGRAM→1), mismas url e ids. Vuelta: ×4 (INSTAGRAM→10000, FACEBOOK→10001, INSTAGRAM→0, FACEBOOK→1). Final = original (id, plataforma, url y orden de cada una). |

## B · Lo que faltaba probar en vivo

| Flujo | Resultado | Evidencia |
|---|---|---|
| Traducciones: editar en castellano no borra el inglés (fiesta) | ✅ | `[PRUEBA] Fiesta bilingüe` (`36cb61a8-64c0-46e1-8743-cedda2b1988f`, creada por API con es + en): `PATCH` con `translations` [es, en]; el inglés queda igual. |
| Traducciones (persona) | ✅ | `[PRUEBA] Persona bilingüe`: `PATCH` 200 ×2 con [es, en], inglés intacto; restaurada = original (salvo `updatedAt` e ids de filas). |
| Horarios de una fiesta: editar no borra los otros | 🔧 `de754ab` | **Antes:** editar la ficha de la fiesta bilingüe (2 horarios) mandó `schedules` ×1 y el backend (que reemplaza la lista) borró «8 de septiembre». **Después:** `PATCH` con `schedules` ×2; cambiar el día del 1.º (5→6 de marzo) deja el 2.º igual con su inglés; al recargar igual. ℹ️ El panel edita solo el primer horario: agregar o quitar otros no se puede desde la pantalla. El inglés del 1.º («March 5») no se actualiza al cambiar la fecha en castellano (el panel no edita inglés). |
| Hitos: editar uno, quitar uno, agregar uno | ✅ | `PATCH /admin/timelines/{A}` con `events` ×3 → al recargar `Hito 1 (1 foto)`, `Hito 2 editado`, `Hito 4`; la foto del 1.º sigue. |
| Hitos: reordenar (UNIQUE por cronología) | ✅ | Último arriba: `events` 0:Hito 4, 1:Hito 1, 2:Hito 2 editado; sin repetidos. |
| Fotos de una fiesta: agregar, principal, reordenar, quitar | ✅ | `POST …/images` 201 ×2 (`isPrimary:false`); «Quitar» de la principal deshabilitado en una publicada; «Hacer principal» → `PATCH {isPrimary:true}` 200 y una sola principal (API y pantalla); reorden 3 fotos: `PATCH` 10000/10001/10002 y 0/1/2, sin repetidos; quitar la no principal → `DELETE` 204; al recargar 2 fotos, 1 principal. |
| Foto principal única | ✅ ⛔(menor) | Fiestas: el backend desmarca la anterior (no hay forma de dejar dos). Personas: el front manda una sola; por API, `PATCH /admin/people/{id}` con 2 `isPrimary:true` → **409** `UNIQUE_CONSTRAINT` genérico y la persona queda igual. |
| Reordenar cronologías (UNIQUE global) | ✅ (con `28a7faa`) | A↔B: `PATCH` ×4 solo a A y B (10000, 10001, 26, 27); las 9 reales con su número original, comparadas una por una. |
| Reordenar videos (UNIQUE global) | ✅ (con `28a7faa`) | A↔B: `PATCH` ×4 solo a A y B (10000, 10001, 2, 3); los 2 reales iguales al original. |
| SmallInt: 32767 se acepta | ✅ | Libro `[PRUEBA]` creado con nº 32767; al recargar 32767. |
| SmallInt: 32768 lo frena el front | ✅ | Sin pedidos; «Cada persona necesita su número en el libro (1, 2, 3…, hasta 32767).»; sigue 32767. |
| SmallInt: intercambiar números con provisorios | ✅ | 32767 ↔ 1: `PATCH /admin/books/{id}` 200 + `PATCH …/people/{personId}` 200 ×4 con [32766, 32765, 32767, 1] (todos ≤ 32767); al recargar intercambiados. |
| Límite 4 MB: imagen chica | ✅ | PNG de ~7 KB → `POST /admin/media` 201. |
| Límite 4 MB: imagen de 5,3 MB | ✅ (front) ⛔(menor) | El front avisa antes y no manda nada: «La foto pesa 5,3 MB y el máximo es 4 MB. Achicala o exportala en menor calidad.». Mandada directo: **413** de Vercel en texto plano (`FUNCTION_PAYLOAD_TOO_LARGE`), no el JSON `MEDIA_UPLOAD_TOO_LARGE` del backend. |

## G · Reordenar fiestas con un filtro puesto

| Flujo | Resultado | Evidencia |
|---|---|---|
| Reproducción segura | 🔧 `28a7faa` | Se guardó el `displayOrder` de las 97 fiestas (96 reales + la `[PRUEBA]` de la etapa 1). Se crearon `[PRUEBA] Orden A` (`c692528c…`, orden 97) y `[PRUEBA] Orden B` (`fcd47455…`, orden 98), únicos borradores. Filtro «Borradores» → Reordenar → B arriba. **Antes:** `PATCH {"displayOrder":0}` y `{"displayOrder":1}` → A quedó con 1, igual que «Nuestra Señora de Belén» (`853fda19`): número repetido nuevo. **Después:** `PATCH {"displayOrder":97}` y `{"displayOrder":98}` (se reparten los números que ya tenían), sin repetidos nuevos, ninguna otra fiesta tocada; al recargar B primera. |
| Restaurar | ✅ | Las dos `[PRUEBA]` volvieron a 97/98 por API; las 99 fiestas comparadas una por una con el original guardado: iguales (también al final de la etapa). Ninguna fiesta real se tocó en ningún momento. |
| Con números repetidos entre las filtradas | ℹ️ no probado en vivo | Hay dos fiestas reales con 83 (FALTA-EN-BACKEND › Datos). Si se reordena con un filtro que incluye a las dos, el front numera el listado entero 0, 1, 2… dejando las filtradas en su lugar y manda solo las que cambian. No se probó para no mover fiestas reales. |

## Arreglos (commits)

| Commit | Qué |
|---|---|
| `28a7faa` | Reordenar reusa los números que ya tenían los ítems de la lista y manda solo los que cambian: con un filtro ya no repite números ni pisa a las demás fiestas; en cronologías, videos, fotos y redes los demás conservan su número exacto y volver al orden anterior lo restaura. |
| `de754ab` | Editar una fiesta reenvía sus otros horarios (el PATCH con `schedules` reemplaza la lista). |

Antes de cada commit: `npm run lint` 0/0, `npm run contrato:verificar` exit 0 (inventario y `DIFERENCIAS-CONTRATO.md` solo cambiaron números de línea, commiteados), build con las variables de preview, reinicio del preview y repetición del flujo (G, fiesta bilingüe) y de los relacionados (fotos de fiesta, cronologías, videos, redes).

## Lo que no se pudo probar

- Reordenar con filtro cuando entre las filtradas hay números repetidos (tocaría fiestas reales).
- Agregar o quitar un horario desde el panel: la pantalla tiene un solo horario por fiesta (se probó que los otros se conservan).
- Ver una cronología o un libro nuevos en el sitio: el sitio no tiene dónde mostrarlos (códigos fijos / página fija).
- Subida entre 4 y 4,5 MB (el JSON `MEDIA_UPLOAD_TOO_LARGE` del backend): el front corta en ~3,94 MB y no se forzó.
