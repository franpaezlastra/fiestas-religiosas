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
- [ ] Libros
- [ ] Media
- [ ] Novedades
- [ ] Tienda (producto)
- [x] Redes
- [ ] Conferencias

## Fase 3: listados y navegación

- [ ] Listados: búsqueda, filtro, "Actualizado", "Ver en el sitio"
- [ ] Inicio del panel con accesos directos
- [ ] Modales en mobile
- [ ] Accesibilidad básica

## Fase 4: refactor

- [ ] (solo si 1 a 3 están terminadas)

## Decisiones

- `git am` sin `--keep-cr` (ver fase 0).
- Fase 1 va en un solo commit: los cinco componentes se tocan entre sí (AdminForm.jsx tiene tres de ellos).

- El panel de contenido se probó con un backend falso propio, no contra preview (no hay usuario admin de preview).
- El título de los videos se trae de YouTube con oEmbed público desde el navegador (no hace falta backend ni clave).
- Fotos de Personas y de hitos se guardan con "Guardar" (antes, agregar una foto en Personas guardaba toda la ficha al instante).
- El código interno de una cronología sale de la dirección (así, si la dirección está repetida y se usa "-2", el código también cambia).
- Nuevo `AdminSelectorMedia` (no estaba pedido como tal): reemplaza las listas de nombres de archivo en 5 pantallas.

## Falta en el backend

| Endpoint / cambio | Para qué | Qué pantalla lo espera |
|---|---|---|
| `description` en `CelebrationTranslation` | Texto largo de la fiesta (el panel lo pedía y se perdía) | Fiestas (campo oculto hasta que exista) |
| `GET /admin/books/:id` | Detalle de un libro | Libros (hoy usa el listado) |
| `PUT /admin/{celebrations,timelines,videos,social-links}/reorder` y `.../images/reorder` | Reordenar en un paso (hoy N PATCH en dos pasadas) | Reordenar en cada listado (ya está B16 en PEDIDOS-AL-BACKEND) |
| `GET /admin/social-links` | Listar redes en el panel (hoy usa el público) | Redes (B17) |
| Sesión de admin en la simulación | El login simulado (`admin@prueba.com`) no crea sesión en ningún backend: las pantallas de contenido quedan vacías | Todo el panel de contenido en simulación |
