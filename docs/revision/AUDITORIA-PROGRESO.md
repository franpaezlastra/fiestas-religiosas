# Auditoría de integración — avance

Si la sesión se corta: leer este archivo y seguir desde el primer casillero sin marcar.

## Reglas vigentes
- Solo se modifica `frontend/` (rama `revision-claude`). `backend-preview/` es solo lectura (push bloqueado: `NO_PUSH`). `backend/` y `referencia-backend-fase2/` no se usan.
- Sin push, merge, rebase ni despliegues. Contra `api-preview` solo GET públicos.
- Un commit por cambio; antes, `npm run lint` (0/0) y `npm run build`.
- Handoff vigente: `frontend/docs/AGENT_HANDOFF.md` (el de `docs/` en la raíz es histórico).

## Fase 0 — preparación (hecha 15/12/2026)
- [x] `backend-preview/` clonado de `teraclitos96/fiestas-religiosas-backend`, rama `preview`, commit **`d08cc28`** ("Trigger preview deployment", commit vacío: mismo código que `b81eb7f`). Push deshabilitado.
- [x] Verificado: `referencia-backend-fase2/` es idéntico a `b81eb7f` salvo `.env.example`. O sea, la revisión nocturna validó contra el código correcto.
- [x] `frontend/`: sin cambios pendientes (no hizo falta el commit "Guardado antes de la auditoría"). Rama `revision-claude` en `9f22834`, 34 commits por delante de `fase-2`. `npm install` OK, `npm run lint` 0 errores / 0 warnings, `npm run build` OK.
- [x] Disco: 14 GB libres en C: (más de 2 GB).
- [x] Base local: **no disponible.** Docker Desktop instalado pero el motor no corre; no hay servidor Postgres (la carpeta `C:\Program Files\PostgreSQL\17` solo tiene `data`). Se intentó Postgres embebido por npm y la instalación fue rechazada por el control de permisos. Decisión: lo que depende de una base real (reemplazo de listas anidadas, órdenes únicos, upsert de redes) se verifica leyendo services/repositories de Prisma y se marca "sin probar en vivo".
- [x] El backend falso (`scripts/e2e/backend-falso.mjs`) ahora toma los esquemas de `../backend-preview` (variable `BACKEND_REF` para cambiarlo).

## Fase 1 — contrato real
- [x] `docs/revision/CONTRATO-API.md`
- [x] `scripts/contrato/generar.mjs` → `docs/revision/contrato-api.json`

## Fase 2 — inventario y verificación
- [x] `scripts/contrato/inventario.mjs`
- [x] `scripts/contrato/verificar.mjs` + `npm run contrato:verificar`
- [x] `docs/revision/DIFERENCIAS-CONTRATO.md`

## Fase 3 — pedidos repetidos
- [x] Medición con Playwright sobre build de producción (antes)
- [x] `docs/revision/PEDIDOS-REPETIDOS.md`

Extra: `docs/revision/VERIFICACION-AFIRMACIONES.md` (afirmaciones de los documentos contra el código), commit `2b7767d`.
Fase 1/2: commits `335a666` y `cb05778`. Estado inicial de `contrato:verificar`: exit 1, 13 diferencias (6 PATH_INEXISTENTE conferencias, 4 PUT reorder con respaldo, 3 campos de respuesta del detalle público de novedades).
Fase 3: commit `8115864`. Problemas P1-P10 en PEDIDOS-REPETIDOS.md. Media 3× y Redes→admin ya estaban arreglados (4f0f6d1).

## Fase 4 — correcciones (hecha 15/12/2026)
- [x] Diferencias de contrato: conferencias detrás de `CONFERENCIAS_CAPS` (`fc8b3f0`), reorder por PATCH directo (`6705c3f`), detalle público de novedades sin `status`/`createdAt`/`updatedAt` ni `?locale` (`bfdf98e`). Avisos LECTURA_CON_RESPALDO de comunidad revisados: no muestran nada engañoso (perfil sin "desde" si falta `createdAt`; denunciar perfil apagado; publicación propia sin likes es correcto).
- [x] Pedidos repetidos: P8 `04019fc`, P2 `614798b`, P1 `8e234ae`, P3 `3aef725`, P5 `34d4b47` (antes, `47726d1`: archivar marca ARCHIVED en vez de sacar del listado), P7 `979f152`, P9 `8b88545`, P10 `f441ae8` y `9276813`. P4 y P6 resueltos por los commits de contrato.
- [x] Sección C (consecuencias): 429 sin JSON (`19d8056`), estados de pedido que nunca se asignan (`9276813`). Sin cambios: historial de stock (ya no muestra `(FR-…)` vacío; `RETURN` sí está en el enum, nunca se asigna) y subida de media (todas las subidas ya filtran o convierten a JPG/PNG/WebP).
- [x] `docs/revision/FALTA-EN-BACKEND.md`
- [x] `contrato:verificar` exit 0 (0 diferencias, 11 detrás de flag) y medición "después" en `docs/revision/pedidos/despues-*.json` (0 repeticiones dentro de un paso, 0 no-GET abortados).

## Fase 5 — revisión de commits anteriores (revisor independiente, hecha 15/12/2026)
- [x] `docs/revision/REVISION-COMMITS.md`: 58 commits → 49 CONSERVAR, 9 CORREGIR, 0 REVERTIR.
- [x] Correcciones: `13b4063` (SmallInt en personas de libros, 144e37a), `94e52d8` (traducciones de otro registro, e6b55ae), `0e63acf` (base provisoria de reordenar + recarga, b9b2215/6705c3f/4f0f6d1), `3bfe901` (deshacer archivar, 725617a), `70b75f6` (margen 4 MB, 642be40), `1c526d5` ("Pago rechazado", 9276813), `8bda7de` (reintegro FAILED, aeda952).
- [x] Después de las correcciones: lint 0/0, build OK, `contrato:verificar` exit 0; e2e `panel-contenido` 22/22 y `panel-simulacion` 5/5 con el backend falso; ingreso único en simulación probado.

## Fase 6 — que no vuelva a pasar
- [x] `.github/workflows/contrato.yml`
- [x] `docs/revision/COMO-ACTUALIZAR-CONTRATO.md`

## Fase 7 — informe
- [x] `docs/revision/INFORME-AUDITORIA.md` + commit "Informe de la auditoría"

## Decisiones
- Los subagentes no hacen commits: dejan los archivos y el coordinador hace lint, build y commit (evita choques en el índice de git trabajando en paralelo).

## Cierre
- Fase 6: `21b1aaf`, `10dba21`. Corrección de documentos (foto principal: sí hay índices `*_one_primary`; pedidos SmallInt): `73caad7`.
- Fase 7: `INFORME-AUDITORIA.md`. Estado final: lint 0/0, build OK, `contrato:verificar` exit 0, árbol limpio, `backend-preview` sin cambios, sin push ni despliegues.
