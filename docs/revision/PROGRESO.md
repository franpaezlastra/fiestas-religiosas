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
- [ ] Recorrido del panel y lista de cosas confusas (abajo).

### Cosas confusas en los formularios (guía para la fase 2)

_(se completa durante el recorrido)_

## Fase 0.5: flujos contra el backend

| Flujo | Estado | Nota |
|---|---|---|

## Fase 1: componentes compartidos

- [x] `AdminSlugField` + `useSlugAutomatico` (+ `admin/utils/slug.js`: normalizar, validar, sugerir `-2`)
- [x] `AdminField` mejorado: `campo`, `error`, `max`/`largo`, aria. Nuevo `AdminResumenErrores` y `MSJ_FALTA`
- [x] `useAdminFormulario` + `erroresDeApi` (issues de Zod → campo, en castellano). Los thunks ahora guardan `code`, `status` y `details` (`payloadDeError`)
- [x] `AdminOpcionesAvanzadas` (se abre sola si adentro hay un error)
- [x] Guardar con Ctrl/Cmd+S en `AdminModal` (no actúa si hay un diálogo encima). Enter en textarea ya hacía salto de línea

## Fase 2: formularios

- [ ] Celebraciones
- [ ] Personas
- [ ] Cronologías
- [ ] Videos
- [ ] Libros
- [ ] Media
- [ ] Novedades
- [ ] Tienda (producto)
- [ ] Redes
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

## Falta en el backend

_(endpoint | para qué | qué pantalla lo espera)_
