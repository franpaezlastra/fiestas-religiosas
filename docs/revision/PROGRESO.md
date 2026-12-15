# Progreso de la revisión nocturna

Rama `revision-claude`. Encargo: `TAREA-NOCHE.md`. Este archivo se actualiza al terminar cada tarea.

## Estado general

- **Sin usuario admin de preview** (lo aclaró el usuario). Las pruebas del panel se hacen en simulación. Preview se usa solo para leer endpoints públicos.
- El panel de contenido (fiestas, personas, cronologías, videos, libros, media, redes) **no tiene modo simulación**: siempre llama a `/admin/*` del backend real. Para probarlo se armó un **backend falso local** (`scripts/e2e/backend-falso.mjs`) que valida con los esquemas Zod reales del backend (`../referencia-backend-fase2`). Tienda, Comunidad, Novedades y Conferencias usan sus mocks de siempre.

## Fase 0: preparación

- [x] Rama `revision-claude` creada desde `fase-2` (`3e4349a`). `git status` limpio.
- [x] Parches de etapas 1 y 2 aplicados con `git am` (sin `--keep-cr`: el repo guarda LF y con `--keep-cr` no entraban). El resultado es idéntico, archivo por archivo, a `revision-claude-completo/frontend/src` (sin contar finales de línea).
- [x] `docs/revision/` copiado y commiteado. `../referencia-backend-fase2/` copiado.
- [x] Resultado inicial: `npm install` al día, `npm run lint` 0 errores y 0 warnings, `npm run build` OK.
- [x] Recorrido del panel (leyendo cada formulario y con el backend falso) y lista de cosas confusas.

### Cosas confusas en los formularios (guía para la fase 2)

- "Slug", "Orden", "Código (A-Z, 0-9 y _)", "displayNumber", "mapNumber", "pageReference", "canonizationStage", "isFeatured" a la vista como etiquetas o ayudas.
- Subtítulos técnicos: "Datos desde GET /admin/celebrations", "Swagger PersonInput…", "POST/DELETE /admin/celebrations/{id}/books…".
- Filtros con PUBLISHED / DRAFT / ARCHIVED en inglés.
- Fotos elegidas de una lista de nombres de archivo (IMG_2034.jpg), sin ver la foto.
- Fiestas: "Fecha en texto" obligatoria y a mano aunque ya se cargó día y mes; latitud y longitud en dos campos sin ayuda para conseguirlas.
- Fiestas: al crear como Publicado sin foto se guardaba como borrador con un mensaje que se veía medio segundo.
- Personas: "Nacionalidad (código ISO, 2 letras)"; "Bio corta: No uses legacySantosId…".
- Cronologías: "Código" obligatorio con formato técnico.
- Videos: "ID o URL", "Duración (segundos)".
- Redes: editar daba error siempre.
- Errores del backend en un único cartel arriba ("Revisá los datos: hay algo que no es válido") sin decir qué campo.

## Fase 0.5: flujos contra el backend

Probado **en simulación con el backend falso** (`scripts/e2e/backend-falso.mjs`, valida con los Zod reales) porque no hay usuario admin de preview. Recorrido automático: `scripts/e2e/panel-contenido.mjs` (15/15 OK).

| Flujo | Estado | Nota |
|---|---|---|
| Fiestas: listar | ✅ | |
| Fiestas: crear (nombre, provincia, fecha) | 🔧 | Dirección, orden y texto de fecha automáticos. Se dejó de mandar `description` (no existe en el backend). |
| Fiestas: publicar | 🔧 | Valida antes: fecha, foto principal y ubicación si va al mapa (`MAP_COORDINATES_REQUIRED` no se chequeaba). |
| Fiestas: editar | 🔧 | Ya no borra el inglés (el PATCH reemplaza todas las traducciones). |
| Fiestas: galería agregar/principal/quitar | 🔧 | Agregar después de quitar chocaba con el orden único. |
| Fiestas: galería ordenar | 🔧 | El respaldo PATCH chocaba con `@@unique(celebrationId, displayOrder)`; ahora en dos pasadas. |
| Fiestas: vincular libro | ✅ | |
| Fiestas: archivar / reordenar | ✅ | |
| Fiestas: dirección repetida | 🔧 | 409 marcado en la dirección con botón "Usar …-2". |
| Personas: crear / editar / archivar | 🔧 | Dos fotos principales; inglés borrado; vínculo con el libro borrado y recreado en cada guardado (ahora PATCH). |
| Cronologías: crear con hitos / editar | 🔧 | Código técnico automático; orden de hitos único; dos principales; inglés de hitos. |
| Cronologías: reordenar | 🔧 | `displayOrder @unique`: respaldo en dos pasadas. |
| Videos: crear desde URL / editar / reordenar / archivar | 🔧 | La fecha de YouTube perdía la hora al editar. |
| Redes: crear / editar / borrar / reordenar | 🔧 | Editar fallaba siempre (faltaba `displayOrder`). |
| Libros: crear / editar / archivar | 🔧 | Llamaba a `GET /admin/books/:id` (no existe). Las personas del libro mandadas en el PATCH se perdían (el esquema de update las saca): ahora van por `/books/:id/people`. Se borraban el inglés y los epígrafes de las fotos. Orden de fotos y autores repetido por rol. |
| Libros: personas del libro (agregar / cambiar número / quitar) | 🔧 | Intercambiar dos números chocaba con `@@unique(bookId, displayNumber)`: pasa por un número provisorio. |
| Imágenes: subir / editar / borrar | 🔧 | No se podía borrar un texto; el año inválido viajaba como NaN; el aviso decía 15 MB por foto (son 4 MB por subida). Borrar el año no lo permite el backend (ver abajo). |
| Novedades (simulación): crear / publicar / quitar | 🔧 | Publicar sin texto lo rechaza el backend real (`BOOK_NEWS_BODY_REQUIRED`): ahora se avisa antes. |
| Conferencias (simulación): crear / publicar / quitar | ✅ | Solo mejoras de formulario. |
| Tienda (simulación): stock sumar/restar con motivo | ✅ | `scripts/e2e/panel-simulacion.mjs`. |
| Tienda (simulación): editar producto | ✅ | |
| Tienda (backend real): producto de libro | 🔧 | No se pudo probar en pantalla (sin admin de preview; el backend falso no tiene tienda). Se probó el parser de precios. |
| Pedidos (simulación) | ✅ | Carga; queda vacío hasta que se compra en la tienda simulada. No se cambió el estado de ningún pedido ni se canceló/devolvió nada. |
| Comunidad (simulación): cola → aprobar | ✅ | |
| Comunidad (simulación): denuncias, usuarios, palabras | ✅ | Solo se abrieron. |

Recorridos: `scripts/e2e/panel-contenido.mjs` (22/22) y `scripts/e2e/panel-simulacion.mjs` (5/5), sin errores de consola.

## Fase 1: componentes compartidos

- [x] `AdminSlugField` + `useSlugAutomatico` (+ `admin/utils/slug.js`: normalizar, validar, sugerir `-2`)
- [x] `AdminField` mejorado: `campo`, `error`, `max`/`largo`, aria. Nuevo `AdminResumenErrores` y `MSJ_FALTA`
- [x] `useAdminFormulario` + `erroresDeApi` (issues de Zod → campo, en castellano). Los thunks ahora guardan `code`, `status` y `details` (`payloadDeError`)
- [x] `AdminOpcionesAvanzadas` (se abre sola si adentro hay un error)
- [x] Guardar con Ctrl/Cmd+S en `AdminModal` (no actúa si hay un diálogo encima). Enter en textarea ya hacía salto de línea

## Fase 2: formularios

- [x] Celebraciones
- [x] Personas
- [x] Cronologías
- [x] Videos
- [x] Libros
- [x] Media
- [x] Novedades
- [x] Tienda (producto)
- [x] Redes
- [x] Conferencias

## Fase 3: listados y navegación

- [x] Listados: búsqueda, filtro, "Actualizado", "Ver en el sitio"
- [x] Inicio del panel con accesos directos
- [x] Modales en mobile
- [x] Accesibilidad básica

## Fase 4: refactor

- [x] Piloto: `useAdminCrud` + `ModoOrdenar` en Videos; `ModoOrdenar` en Fiestas y Cronologías
- [ ] `useAdminCrud` en las páginas grandes y `GaleriaDesdeMedia` (pendiente, ver informe)

## Decisiones

- `git am` sin `--keep-cr` (ver fase 0).
- Fase 1 va en un solo commit: los cinco componentes se tocan entre sí (AdminForm.jsx tiene tres de ellos).

- El panel de contenido se probó con un backend falso propio, no contra preview (no hay usuario admin de preview).
- El título de los videos se trae de YouTube con oEmbed público desde el navegador (no hace falta backend ni clave).
- Fotos de Personas y de hitos se guardan con "Guardar" (antes, agregar una foto en Personas guardaba toda la ficha al instante).
- El código interno de una cronología sale de la dirección (así, si la dirección está repetida y se usa "-2", el código también cambia).
- Nuevo `AdminSelectorMedia` (no estaba pedido como tal): reemplaza las listas de nombres de archivo en 5 pantallas.
- Nuevo `AdminSelectBuscable` para elegir personas y fiestas en Libros (pueden ser cientos). En Fiestas/Personas el selector de libro sigue siendo un desplegable común (hay 2 libros).
- Libros: el libro no tiene dirección web (el backend no tiene slug), así que no hay "Ver en el sitio" ni campo de dirección. Publicar sin tapa/contratapa ahora marca los campos; antes ofrecía guardarlo como borrador sin que quede claro.
- Imágenes: si se sube una sola foto, se abre para ponerle título y descripción. El título y la descripción no se piden al subir varias (serían iguales para todas).
- Tienda: el precio se escribe como en Argentina (15.000,50) y se manda como texto decimal ("15000.50"), igual que antes. El código (SKU) se arma con el título del libro: `LIBRO-<TITULO>`.
- Novedades/Conferencias: no se cambió nada del contrato de los mocks; solo cómo se muestran y validan los errores.

## Falta en el backend

| Endpoint / cambio | Para qué | Qué pantalla lo espera |
|---|---|---|
| `description` en `CelebrationTranslation` | Texto largo de la fiesta (el panel lo pedía y se perdía) | Fiestas (campo oculto hasta que exista) |
| `GET /admin/books/:id` | Detalle de un libro | Libros (hoy usa el listado) |
| `PUT /admin/{celebrations,timelines,videos,social-links}/reorder` y `.../images/reorder` | Reordenar en un paso (hoy N PATCH en dos pasadas) | Reordenar en cada listado (ya está B16 en PEDIDOS-AL-BACKEND) |
| `GET /admin/social-links` | Listar redes en el panel (hoy usa el público) | Redes (B17) |
| Poder vaciar `takenYear` en `PATCH /admin/media/:id` (aceptar `null`) | Borrar un año mal cargado | Imágenes (hoy avisa que no se puede) |
| Sesión de admin en la simulación | El login simulado (`admin@prueba.com`) no crea sesión en ningún backend: las pantallas de contenido quedan vacías | Todo el panel de contenido en simulación |

## Fase 5: cierre

- [x] `npm run lint` y `npm run build` OK.
- [x] Recorridos: `panel-contenido.mjs` 22/22 y `panel-simulacion.mjs` 5/5, sin errores de consola. Sitio público en simulación: 11 páginas cargan sin errores.
- [x] `INFORME-NOCHE.md` (pedidos al backend nuevos: B21 a B23).
